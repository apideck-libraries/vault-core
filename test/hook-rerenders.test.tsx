import '../src/utils/i18n';
import '@testing-library/jest-dom/extend-expect';
import 'whatwg-fetch';
import * as React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import {
  ConnectionsProvider,
  useConnections,
} from '../src/utils/useConnections';
import { SessionProvider } from '../src/utils/useSession';
import FieldMappingForm from '../src/components/FieldMappingForm';
import SearchSelect from '../src/components/SearchSelect';

const base = 'https://example.test/vault/connections';

const Details = () => {
  const { selectedConnection, resources, isUpdating } = useConnections();
  return (
    <div>
      {selectedConnection?.id}:{resources[0]?.resource}:
      {isUpdating ? 'busy' : 'idle'}
    </div>
  );
};

const provider = (
  serviceId: string,
  unifiedApi = 'crm',
  children = <Details />,
  onChange = jest.fn(),
  cache = new Map()
) => (
  <SWRConfig value={{ provider: () => cache }}>
    <ConnectionsProvider
      token="token"
      appId="app"
      consumerId="consumer"
      isOpen
      onClose={jest.fn()}
      onConnectionChange={onChange}
      unifyBaseUrl="https://example.test"
      serviceId={serviceId}
      unifiedApi={unifiedApi}
    >
      {children}
    </ConnectionsProvider>
  </SWRConfig>
);

afterEach(() => jest.restoreAllMocks());

it('loads config once per selection and follows changes to either single-connection identifier', async () => {
  const requests: string[] = [];
  jest.spyOn(window, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    requests.push(url);
    const [api, service, resource] = url.slice(base.length + 1).split('/');
    const data = !service
      ? []
      : resource
        ? { configuration: [] }
        : {
            id: api + '+' + service,
            service_id: service,
            unified_api: api,
            state: 'callable',
            enabled: true,
            configurable_resources: [api + '-' + service],
          };
    return new Response(JSON.stringify({ data }));
  });
  const view = render(provider('one'));
  await view.findByText('crm+one:crm-one:idle');
  view.rerender(provider('one'));
  view.rerender(provider('two'));
  await view.findByText('crm+two:crm-two:idle');
  view.rerender(provider('two', 'hris'));
  await view.findByText('hris+two:hris-two:idle');
  expect(requests.filter((url) => url.endsWith('/config'))).toEqual([
    base + '/crm/one/crm-one/config',
    base + '/crm/two/crm-two/config',
    base + '/hris/two/hris-two/config',
  ]);
});

it('auto-enables a disabled connection once even when the response is still disabled', async () => {
  const patches: string[] = [];
  jest.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (init?.method === 'PATCH') patches.push(String(input));
    const data = String(input).includes('?')
      ? []
      : {
          id: 'crm+one',
          service_id: 'one',
          unified_api: 'crm',
          enabled: false,
        };
    return new Response(JSON.stringify({ data }));
  });
  const view = render(provider('one'));
  await waitFor(() => expect(patches).toHaveLength(1));
  await view.findByText('crm+one::idle');
  view.rerender(provider('one'));
  expect(patches).toEqual([base + '/crm/one']);
});

it('keeps custom values and resolves new labels when multi-select options arrive', () => {
  const field = (options: { label: string; value: string }[]) => (
    <SessionProvider session={{}}>
      <SearchSelect
        field="tags"
        placeholder="Tags"
        value={['one', 'two']}
        options={options}
        handleChange={jest.fn()}
        isCreatable
        isMulti
      />
    </SessionProvider>
  );
  const view = render(field([]));
  expect(view.getByText('one')).toBeInTheDocument();
  view.rerender(field([{ value: 'one', label: 'First' }]));
  expect(view.getByText('First')).toBeInTheDocument();
  expect(view.getByText('two')).toBeInTheDocument();
});

it('reports a late auto-enable without reselecting the previous service', async () => {
  let finish: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const patch = jest.fn();
  jest.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const service = String(input).split('/').pop();
    if (init?.method === 'PATCH') {
      patch();
      await pending;
    }
    const data = String(input).includes('?')
      ? []
      : {
          id: 'crm+' + service,
          service_id: service,
          unified_api: 'crm',
          enabled: service === 'two' || init?.method === 'PATCH',
        };
    return new Response(JSON.stringify({ data }));
  });
  const cache = new Map();
  const onChange = jest.fn();
  const renderService = (service: string) =>
    provider(service, 'crm', <Details />, onChange, cache);
  const view = render(renderService('one'));
  await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
  view.rerender(renderService('two'));
  await view.findByText('crm+two::idle');
  await act(async () => {
    finish();
  });
  await view.findByText('crm+two::idle');
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'crm+one', enabled: true })
  );
  expect(cache.get(base + '/crm/one').data.enabled).toBe(true);
});

it('restores a saved mapping when the custom fields arrive after mount', async () => {
  const mapping = {
    id: 'crm+contacts',
    custom_field: true,
    value: 'saved',
    key: 'key',
  };
  jest.spyOn(window, 'fetch').mockImplementation(async (input) => {
    const data = String(input).endsWith('/custom-fields')
      ? [
          {
            finder: 'saved',
            description: 'Saved field',
            value: 'Example value',
          },
        ]
      : String(input).includes('?')
        ? []
        : { id: 'crm+one', enabled: true };
    return new Response(JSON.stringify({ data }));
  });
  const view = render(
    provider(
      'one',
      'crm',
      <SessionProvider session={{}}>
        <FieldMappingForm
          selectedCustomMapping={mapping}
          setSelectedCustomMapping={jest.fn()}
          showConsumer={false}
          showLanguageSwitch={false}
        />
      </SessionProvider>
    )
  );
  expect(await view.findByText('Example value')).toBeInTheDocument();
  expect(view.getByText('Save field mapping').closest('button')).toBeEnabled();
});

it('loads the new settings before a slow previous request completes and ignores its result', async () => {
  let finish: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  jest.spyOn(window, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/one/config')) await pending;
    const service = url.split('/').pop();
    const data = url.includes('?')
      ? []
      : url.endsWith('/config')
        ? { configuration: [] }
        : {
            id: 'crm+' + service,
            service_id: service,
            unified_api: 'crm',
            state: 'authorized',
            enabled: true,
            configurable_resources: [service],
          };
    return new Response(JSON.stringify({ data }));
  });
  const view = render(provider('one'));
  await view.findByText('crm+one::busy');
  view.rerender(provider('two'));
  await view.findByText('crm+two:two:idle');
  await act(async () => {
    finish();
  });
  expect(view.getByText('crm+two:two:idle')).toBeInTheDocument();
});

it('does not retry a failed config request on loading changes or parent renders', async () => {
  const failure = new Error('Config unavailable');
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const config = jest
    .fn()
    .mockRejectedValueOnce(failure)
    .mockResolvedValue(
      new Response(JSON.stringify({ data: { configuration: [] } }))
    );
  jest.spyOn(window, 'fetch').mockImplementation(async (input) => {
    if (String(input).endsWith('/config')) return config();
    const data = String(input).includes('?')
      ? []
      : {
          id: 'crm+one',
          service_id: 'one',
          unified_api: 'crm',
          state: 'authorized',
          enabled: true,
          configurable_resources: ['contacts'],
        };
    return new Response(JSON.stringify({ data }));
  });
  const view = render(provider('one'));
  await waitFor(() => expect(log).toHaveBeenCalledWith(failure));
  view.rerender(provider('one'));
  expect(view.getByText('crm+one::idle')).toBeInTheDocument();
  expect(config).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledTimes(1);
});
