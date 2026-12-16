import '@testing-library/jest-dom/extend-expect';
import 'whatwg-fetch';
import '../src/utils/i18n';
import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '@apideck/components';
import { SWRConfig } from 'swr';
import {
  ConnectionsProvider,
  useConnections,
} from '../src/utils/useConnections';
import { SessionProvider } from '../src/utils/useSession';
import Modal from '../src/components/Modal';
import ConnectionDetails from '../src/components/ConnectionDetails';
import ConsentHistory from '../src/components/ConsentHistory';
import { ConnectionViewType } from '../src/types/ConnectionViewType';
import { setupIntersectionObserverMock } from './mock';

const list = 'https://example.test/vault/connections';
const detail = list + '/crm/example';
const read = { read: true, write: false };
const write = { read: false, write: true };
const contacts = { 'crm.contacts': { email: read, phone: write } };
const resources = { ...contacts, 'hris.employees': { name: read } };
const granted = {
  id: 'grant',
  created_at: '2025-01-02T00:00:00Z',
  granted: true,
  resources: contacts,
};
const denied = {
  id: 'deny',
  created_at: '2025-01-01T00:00:00Z',
  granted: false,
  resources: '*',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function Panel({
  history,
  navigate,
}: {
  history: boolean;
  navigate: jest.Mock;
}) {
  const { connections, selectedConnection, isUpdating } = useConnections();
  const connection = connections?.find((c) => c.service_id === 'example');
  if (!connection) return null;
  return (
    <>
      <output>
        {connection.consent_state}:{selectedConnection ? 'selected' : 'closed'}:
        {isUpdating ? 'busy' : 'idle'}
      </output>
      {selectedConnection?.id &&
        (history ? (
          <ConsentHistory
            connection={selectedConnection}
            setCurrentView={navigate}
          />
        ) : (
          <ConnectionDetails onClose={jest.fn()} settings={{}} />
        ))}
    </>
  );
}

function setup({
  history = false,
  state = history ? 'granted' : 'pending',
  scopes = resources as unknown,
  enabled = true,
  load = async () => json({ data: [denied, granted] }),
  patch = async () => json({ data: {} }),
} = {}) {
  setupIntersectionObserverMock();
  const connection = {
    id: 'crm+example',
    service_id: 'example',
    unified_api: 'crm',
    name: 'Example',
    state: 'added',
    enabled: true,
    consent_state: state,
    application_data_scopes: { enabled: true, resources: scopes },
    latest_consent: {
      ...granted,
      resources: { 'crm.contacts': { email: read } },
    },
    form_fields: [],
    configurable_resources: [],
  };
  const writes = jest.fn((_body: unknown) => patch());
  const navigate = jest.fn();
  jest.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (input === detail + '/consent') {
      if (init?.method === 'PATCH')
        return writes(JSON.parse(String(init.body)));
      return load();
    }
    if (input === detail) return json({ data: connection });
    if (input === list + '?api=crm') return json({ data: [connection] });
    throw new Error('Unexpected request: ' + input);
  });
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Modal isOpen onClose={jest.fn()}>
        <ToastProvider>
          <SessionProvider session={{ data_scopes: { enabled } }}>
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
              <Panel history={history} navigate={navigate} />
            </ConnectionsProvider>
          </SessionProvider>
        </ToastProvider>
      </Modal>
    </SWRConfig>
  );
  return { writes, navigate };
}

afterEach(() => jest.restoreAllMocks());

it('shows only permitted fields and marks additions for reconsent', async () => {
  setup({
    state: 'requires_reconsent',
    scopes: {
      'crm.contacts': {
        ...contacts['crm.contacts'],
        hidden: { read: false, write: false },
      },
    },
  });
  await screen.findByText('Updated Permissions Requested');
  fireEvent.click(screen.getByText('contacts'));
  expect(screen.getByText('phone').parentElement).toHaveTextContent('Write');
  expect(screen.getByText('phone')).toHaveTextContent('New');
  expect(screen.getByText('email').parentElement).toHaveTextContent('Read');
  expect(screen.queryByText('hidden')).toBeNull();
});

it('grants the requested scopes and keeps the connection selected', async () => {
  const { writes } = setup();
  fireEvent.click(await screen.findByText('Accept'));
  await screen.findByText('granted:selected:idle');
  expect(writes).toHaveBeenCalledWith({ granted: true, resources });
  expect(writes).toHaveBeenCalledTimes(1);
});

it('explains full access for wildcard scopes', async () => {
  setup({ scopes: '*' });
  expect(await screen.findByText('Full Data Access')).toBeInTheDocument();
});

it('only denies access after confirmation', async () => {
  const { writes } = setup();
  fireEvent.click(await screen.findByText('Deny'));
  fireEvent.click(await screen.findByText('Cancel'));
  expect(writes).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Deny'));
  fireEvent.click(await screen.findByText('Yes, deny access'));
  await screen.findByText('denied:closed:idle');
  expect(writes).toHaveBeenCalledWith({ granted: false, resources });
  expect(writes).toHaveBeenCalledTimes(1);
});

it('orders consent history newest first and expands the field permissions', async () => {
  setup({ history: true });
  await screen.findByText('All data access');
  const rows = screen.getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Access Granted');
  expect(rows[1]).toHaveTextContent('Access Denied');
  fireEvent.click(
    screen.getByRole('button', { name: '1 resources, 2 fields' })
  );
  expect(await screen.findByText('email')).toBeInTheDocument();
  expect(screen.getByText('Read')).toBeInTheDocument();
  expect(screen.getByText('Write')).toBeInTheDocument();
});

it('revokes only this API’s scopes after confirmation', async () => {
  const { writes } = setup({
    history: true,
    patch: async () => new Response(null, { status: 204 }),
  });
  fireEvent.click(await screen.findByText('Revoke access'));
  expect(writes).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText('Yes, revoke access'));
  await screen.findByText('revoked:closed:idle');
  expect(writes).toHaveBeenCalledWith({ granted: false, resources: contacts });
});

it('lets implicit consent open the grant screen when history is empty', async () => {
  const { navigate } = setup({
    history: true,
    state: 'implicit',
    load: async () => json({ data: [] }),
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Grant Access' }));
  expect(navigate).toHaveBeenCalledWith(ConnectionViewType.ConsentScreen);
});

it('shows empty history without offering revocation after denial', async () => {
  setup({
    history: true,
    state: 'denied',
    load: async () => json({ data: [] }),
  });
  await screen.findByText(/No consent history available/);
  expect(screen.queryByText('Revoke access')).toBeNull();
});

it('distinguishes an unavailable history from an empty one', async () => {
  setup({
    history: true,
    load: async () => {
      throw new Error('offline');
    },
  });
  await screen.findByText('Unable to load consent history');
});

it('explains when data scopes are disabled', async () => {
  setup({ history: true, enabled: false });
  await screen.findByText('Data scopes not enabled');
});

it.each([
  ['Accept', 'pending', ''],
  ['Deny', 'pending', 'Yes, deny access'],
  ['Revoke access', 'granted', 'Yes, revoke access'],
])(
  'keeps the previous state and permits retry when %s fails',
  async (action, state, confirm) => {
    const { writes } = setup({
      state,
      history: state === 'granted',
      patch: async () => json({ message: 'Please retry' }, 503),
    });
    fireEvent.click(await screen.findByText(action));
    if (confirm) fireEvent.click(await screen.findByText(confirm));
    await screen.findByText('Please retry');
    expect(screen.getByText(state + ':selected:idle')).toBeInTheDocument();
    expect(screen.getByText(action).closest('button')).toBeEnabled();
    expect(writes).toHaveBeenCalledTimes(1);
  }
);

it('reports a server failure when loading history', async () => {
  setup({
    history: true,
    load: async () => json({ message: 'Unavailable' }, 503),
  });
  await screen.findByText('Unable to load consent history');
});

it.each([
  ['Accept', 'pending', ''],
  ['Deny', 'pending', 'Yes, deny access'],
  ['Revoke access', 'granted', 'Yes, revoke access'],
])(
  'allows retry after a network error during %s',
  async (action, state, confirm) => {
    const { writes } = setup({
      state,
      history: state === 'granted',
      patch: async () => {
        throw new Error('Offline');
      },
    });
    fireEvent.click(await screen.findByText(action));
    if (confirm) fireEvent.click(await screen.findByText(confirm));
    await screen.findByText('Offline');
    expect(screen.getByText(state + ':selected:idle')).toBeInTheDocument();
    expect(writes).toHaveBeenCalledTimes(1);
  }
);
