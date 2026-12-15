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

function setup(view = ConnectionViewType.ConfigurableResources) {
  setupIntersectionObserverMock();
  const connection = {
    id: 'crm+example',
    service_id: 'example',
    unified_api: 'crm',
    name: 'Example',
    state: 'callable',
    enabled: true,
    form_fields: [],
    custom_mappings: [mapping],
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
