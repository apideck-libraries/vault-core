import '@testing-library/jest-dom/extend-expect';
import 'whatwg-fetch';
import '../src/utils/i18n';
import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@apideck/components';
import { SWRConfig } from 'swr';
import {
  ConnectionsProvider,
  useConnections,
} from '../src/utils/useConnections';
import { SessionProvider } from '../src/utils/useSession';
import ConnectionDetails from '../src/components/ConnectionDetails';
import Modal from '../src/components/Modal';
import { ConnectionViewType } from '../src/types/ConnectionViewType';
import { setupIntersectionObserverMock } from './mock';

const list = 'https://example.test/vault/connections';
const detail = list + '/crm/example';
const config = detail + '/contacts/config';
const mapping = {
  id: 'crm+contacts+extra',
  key: 'extra',
  label: 'Extra',
  consumer_id: 'test',
  value: "$['email']",
};
const mappingUrl =
  'https://example.test/vault/custom-mappings/crm/example/' + mapping.id;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function Panel({ view }: { view: ConnectionViewType }) {
  const { selectedConnection } = useConnections();
  return selectedConnection?.id ? (
    <ConnectionDetails onClose={jest.fn()} settings={{}} initialView={view} />
  ) : null;
}

function setup(
  view = ConnectionViewType.ConfigurableResources,
  overrides: Partial<typeof mapping> & { custom_field?: boolean } = {}
) {
  setupIntersectionObserverMock();
  const connection = {
    id: 'crm+example',
    service_id: 'example',
    unified_api: 'crm',
    name: 'Example',
    state: 'callable',
    enabled: true,
    form_fields: [],
    custom_mappings: [{ ...mapping, ...overrides }],
    configurable_resources:
      view === ConnectionViewType.ConfigurableResources ? ['contacts'] : [],
  };
  const writes = jest.fn();
  const loadConfig = jest.fn((value: string) =>
    json({
      data: {
        configuration: [
          { id: 'notes', type: 'textarea', label: 'Notes', required: false },
          {
            id: 'region',
            type: 'text',
            label: 'Region',
            required: true,
            target: 'resource',
            value,
          },
        ],
      },
    })
  );
  let region = '';
  let removed = false;
  jest.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (input === list + '?api=crm') return json({ data: [connection] });
    if (input === detail)
      return json({
        data: removed ? { ...connection, custom_mappings: [] } : connection,
      });
    if (input === config && init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body));
      const response = writes(input, init.method, body);
      if (response) return response;
      region = body.configuration[0].defaults[0].value;
      return json({ data: connection });
    }
    if (input === config) return loadConfig(region);
    if (input === detail + '/contacts/schema')
      return json({
        data: {
          response_data_path: 'data',
          properties: {
            data: {
              properties: {
                email: {
                  description: "$['email']",
                  type: 'string',
                  example: 'old@example.test',
                },
                address: {
                  type: 'object',
                  properties: {
                    city: {
                      type: 'string',
                      description: "$['data']['address']['city']",
                      example: 'Ghent',
                    },
                  },
                },
                tags: {
                  type: 'array',
                  description: "$['data']['tags']",
                  example: ['red', 'green', 'blue'],
                },
              },
            },
          },
        },
      });
    if (input === detail + '/contacts/example')
      return json({
        data: { example_response: { data: { address: { city: 'Ghent' } } } },
      });
    if (input === detail + '/contacts/custom-fields')
      return json({
        data: [
          { name: 'Department', finder: 'dept', value: 'Sales' },
          { name: 'Manager', finder: 'manager', value: 'Jo' },
        ],
      });
    if (
      input === mappingUrl &&
      (init?.method === 'POST' || init?.method === 'PATCH')
    ) {
      const body = JSON.parse(String(init.body));
      return (
        writes(input, init.method, body) ||
        json({ data: { ...mapping, ...body } })
      );
    }
    if (input === mappingUrl && init?.method === 'DELETE') {
      const response = writes(input, init.method);
      if (response) return response;
      removed = true;
      return new Response(null, { status: 204 });
    }
    throw new Error('Unexpected request: ' + input);
  });
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Modal isOpen onClose={jest.fn()}>
        <ToastProvider>
          <SessionProvider session={{}}>
            <ConnectionsProvider
              token="token"
              appId="app"
              consumerId="consumer"
              isOpen
              onClose={jest.fn()}
              unifyBaseUrl="https://example.test"
              unifiedApi="crm"
              serviceId="example"
            >
              <Panel view={view} />
            </ConnectionsProvider>
          </SessionProvider>
        </ToastProvider>
      </Modal>
    </SWRConfig>
  );
  return { writes, loadConfig };
}

afterEach(() => jest.restoreAllMocks());

it('saves only supplied defaults and reloads the required field before returning to the list', async () => {
  const { writes, loadConfig } = setup();
  fireEvent.click(await screen.findByText('Missing required fields'));
  fireEvent.change(await screen.findByTestId('region'), {
    target: { value: 'EU' },
  });
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(loadConfig).toHaveBeenCalledWith('EU'));
  expect(writes).toHaveBeenCalledWith(config, 'PATCH', {
    configuration: [
      {
        resource: 'contacts',
        defaults: [
          { id: 'region', value: 'EU', target: 'resource', type: 'text' },
        ],
      },
    ],
  });
  expect(loadConfig).toHaveBeenCalledTimes(2);
  fireEvent.click(await screen.findByRole('button', { name: /contacts/i }));
  expect(await screen.findByTestId('region')).toHaveValue('EU');
});

it('preserves the input after a rejected save and allows a retry', async () => {
  const { writes, loadConfig } = setup();
  writes.mockReturnValueOnce(json({ message: 'Invalid region' }, 422));
  fireEvent.click(await screen.findByText('Missing required fields'));
  fireEvent.change(await screen.findByTestId('region'), {
    target: { value: 'bad' },
  });
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText('Invalid region');
  expect(screen.getByTestId('region')).toHaveValue('bad');
  expect(loadConfig).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByTestId('region'), { target: { value: 'US' } });
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(loadConfig).toHaveBeenCalledWith('US'));
  expect(writes).toHaveBeenCalledTimes(2);
});

it('removes a consumer mapping and refreshes the connection after a successful delete', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Remove mapping Extra' })
  );
  await screen.findByText('No mapping fields available.');
  expect(writes).toHaveBeenCalledWith(mappingUrl, 'DELETE');
});

it('does not report removal when deleting a mapping fails', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping);
  writes.mockReturnValueOnce(json({ message: 'Unavailable' }, 503));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Remove mapping Extra' })
  );
  await screen.findByText('Mapping removal failed (HTTP 503)');
  expect(screen.queryByText('Mapping removed.')).toBeNull();
  expect(screen.getByText('Extra')).toBeInTheDocument();
});

it('creates a mapping from a nested response property and shows it in the list', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping, { value: '' });
  fireEvent.click(await screen.findByText('Map field'));
  expect(
    screen.getByText('Save field mapping').closest('button')
  ).toBeDisabled();
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.click(await screen.findByText('address'));
  fireEvent.click(await screen.findByText('city'));
  expect(await screen.findByText('Ghent')).toBeInTheDocument();
  expect(screen.getByText('address.city')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Save field mapping'));
  await screen.findByText('Mapping created.');
  expect(writes).toHaveBeenCalledWith(mappingUrl, 'POST', {
    value: "$['data']['address']['city']",
  });
  expect(screen.getByText('city')).toBeInTheDocument();
});

it('saves a custom field by its finder instead of its displayed value', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping, {
    value: '',
    custom_field: true,
  });
  fireEvent.click(await screen.findByText('Map field'));
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.click(await screen.findByText('Department'));
  await screen.findByText('Sales');
  fireEvent.click(screen.getByText('Save field mapping'));
  await screen.findByText('Mapping created.');
  expect(writes).toHaveBeenCalledWith(mappingUrl, 'POST', { value: 'dept' });
});

it('edits a saved mapping manually and preserves the entered path', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Edit mapping Extra' })
  );
  await screen.findByText('old@example.test');
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.click(await screen.findByText('Advanced'));
  const field = await screen.findByDisplayValue(mapping.value);
  const path = "$['data']['name']";
  fireEvent.change(field, { target: { value: path } });
  fireEvent.click(screen.getByText('Confirm'));
  fireEvent.click(screen.getByText('Save field mapping'));
  await screen.findByText('Mapping updated');
  expect(writes).toHaveBeenCalledWith(mappingUrl, 'PATCH', { value: path });
});

it('keeps edits open when saving a mapping fails', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping);
  writes.mockRejectedValueOnce(new Error('Mapping unavailable'));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Edit mapping Extra' })
  );
  await screen.findByText('old@example.test');
  fireEvent.click(screen.getByText('Save field mapping'));
  await screen.findByText('Mapping unavailable');
  expect(
    screen.getByText('Save field mapping').closest('button')
  ).toBeEnabled();
  expect(screen.queryByText('Mapping updated')).toBeNull();
});

jest.mock('@apideck/wayfinder', () => ({
  WayFinder: ({
    onSelect,
    defaultInput,
    onClose,
  }: {
    onSelect: (path: string) => void;
    defaultInput: string;
    onClose: () => void;
  }) => (
    <div>
      <button onClick={() => onSelect("$['data']['address']['city']")}>
        {JSON.parse(defaultInput).data.address.city}
      </button>
      <button onClick={onClose}>Cancel selection</button>
    </div>
  ),
}));

it('previews the resource example and saves the path returned by WayFinder', async () => {
  const { writes } = setup(ConnectionViewType.CustomMapping, { value: '' });
  fireEvent.click(await screen.findByText('Map field'));
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.click(await screen.findByText('Advanced'));
  const open = await screen.findByRole('button', { name: 'Open WayFinder' });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  fireEvent.click(await screen.findByText('Cancel selection'));
  expect(writes).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText('Edit'));
  fireEvent.click(await screen.findByText('Advanced'));
  fireEvent.click(await screen.findByText('Open WayFinder'));
  fireEvent.click(await screen.findByRole('button', { name: 'Ghent' }));
  await screen.findByText('address.city');
  fireEvent.click(screen.getByText('Save field mapping'));
  await screen.findByText('Mapping created.');
  expect(writes).toHaveBeenCalledWith(mappingUrl, 'POST', {
    value: "$['data']['address']['city']",
  });
});

it('loads a saved custom field by its finder and previews its value', async () => {
  setup(ConnectionViewType.CustomMapping, {
    value: 'dept',
    custom_field: true,
  });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Edit mapping Extra' })
  );
  await screen.findByText('Sales');
  expect(screen.getByText('Custom field')).toBeInTheDocument();
});

function MappingRequest({ onResult }: { onResult: (data: unknown) => void }) {
  const { selectedConnection, fetchCustomMapping } = useConnections();
  return selectedConnection?.id ? (
    <button
      onClick={() => {
        void fetchCustomMapping('contacts').then(onResult);
      }}
    >
      Load mapping
    </button>
  ) : null;
}
it.each(['success', 'message', 'error', 'offline'])(
  'handles custom mapping lookup (%s)',
  async (scenario) => {
    const onResult = jest.fn();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const connection = {
      id: 'crm+example',
      service_id: 'example',
      unified_api: 'crm',
      enabled: true,
    };
    const configuration = [{ id: 'city', value: 'Ghent' }];
    const error = scenario === 'message' ? { message: 'Denied' } : 'Denied';
    const request = jest
      .spyOn(window, 'fetch')
      .mockImplementation(async (input) => {
        if (input === list + '?api=crm') return json({ data: [connection] });
        if (input === detail) return json({ data: connection });
        if (input === detail + '/contacts/custom-mapping') {
          if (scenario === 'offline') throw new Error('Offline');
          return scenario === 'success'
            ? json({ data: { configuration } })
            : json({ error }, 403);
        }
        throw new Error('Unexpected request');
      });
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ToastProvider>
          <ConnectionsProvider
            token="token"
            appId="app"
            consumerId="consumer"
            isOpen
            onClose={jest.fn()}
            unifyBaseUrl="https://example.test"
            unifiedApi="crm"
            serviceId="example"
          >
            <MappingRequest onResult={onResult} />
          </ConnectionsProvider>
        </ToastProvider>
      </SWRConfig>
    );
    fireEvent.click(await screen.findByText('Load mapping'));
    await waitFor(() =>
      expect(onResult).toHaveBeenCalledWith(
        scenario === 'success'
          ? { resource: 'contacts', defaults: configuration }
          : scenario === 'offline'
            ? undefined
            : { error }
      )
    );
    expect(request).toHaveBeenCalledWith(
      detail + '/contacts/custom-mapping',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer token' }),
      })
    );
    expect(log).toHaveBeenCalledTimes(scenario === 'offline' ? 1 : 0);
    if (scenario !== 'success')
      await screen.findByText(scenario === 'offline' ? 'Offline' : 'Denied');
  }
);

it('shows configuration errors returned by the resource endpoint', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const { loadConfig } = setup();
  const failure = {
    error: 'invalid',
    message: 'Configuration unavailable.',
    detail: { error: [{ message: 'Check permissions.' }] },
  };
  loadConfig.mockReturnValueOnce(json(failure, 403));
  await screen.findByText('Configuration unavailable. Check permissions.');
  expect(log).toHaveBeenCalledWith('Failed to fetch resource config', failure);
  expect(loadConfig).toHaveBeenCalledTimes(1);
});
