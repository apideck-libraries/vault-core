import '@testing-library/jest-dom/extend-expect';
import 'whatwg-fetch';
import '../src/utils/i18n';
import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@apideck/components';
import { SessionProvider } from '../src/utils/useSession';
import { useConnections } from '../src/utils/useConnections';
import Modal from '../src/components/Modal';
import { ModalContent } from '../src/components/ModalContent';
import { setupIntersectionObserverMock } from './mock';
import { ConnectionViewType as View } from '../src/types/ConnectionViewType';
import { SWRConfig } from 'swr';

jest.mock('../src/utils/useConnections', () => ({ useConnections: jest.fn() }));

const connection = {
  id: 'crm+example',
  service_id: 'example',
  unified_api: 'crm',
  name: 'Example',
  state: 'callable',
  enabled: true,
  form_fields: [],
  configurable_resources: [],
  custom_mappings: [],
};
function panel(context = {}, props = {}, hide = false) {
  setupIntersectionObserverMock();
  const select = jest.fn(),
    update = jest.fn(),
    close = jest.fn();
  (useConnections as jest.Mock).mockReturnValue({
    connections: [],
    setSelectedConnection: select,
    updateConnection: update,
    resources: [],
    ...context,
  });
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Modal isOpen onClose={close}>
        <ToastProvider>
          <SessionProvider
            session={{
              theme: { primary_color: '#445566', vault_name: 'Accounts' },
              settings: { hide_consumer_card: hide },
              data_scopes: { enabled: true },
            }}
          >
            <ModalContent onClose={close} {...props} />
          </SessionProvider>
        </ToastProvider>
      </Modal>
    </SWRConfig>
  );
  return { select, update, close };
}
afterEach(() => jest.restoreAllMocks());

it.each([true, false])(
  'selects an available connection only after a successful update (success %s)',
  async (success) => {
    const { select, update } = panel(
      { connections: [{ ...connection, state: 'available' }] },
      { consumer: { user_name: 'Ada' } }
    );
    expect(screen.getByText('Ada')).toBeInTheDocument();
    update.mockResolvedValueOnce(success ? connection : null);
    fireEvent.click(screen.getByTestId(connection.id));
    expect(screen.getByTestId('loading-svg')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('loading-svg')).toBeNull());
    expect(update).toHaveBeenCalledWith({
      serviceId: 'example',
      unifiedApi: 'crm',
      values: { enabled: true },
      quiet: true,
    });
    if (success) expect(select).toHaveBeenCalledWith(connection);
    else expect(select).not.toHaveBeenCalled();
  }
);
it.each([true, false])(
  'offers language selection without exposing hidden consumer details (selected %s)',
  (selected) => {
    panel(
      { selectedConnection: selected ? connection : null },
      { consumer: { user_name: 'Hidden name' }, showLanguageSwitch: true },
      true
    );
    expect(screen.queryByText('Hidden name')).toBeNull();
    expect(screen.getByText('English')).toBeInTheDocument();
  }
);
it('shows consumer information for a selected connection and navigates to the list', () => {
  const { select } = panel(
    { selectedConnection: connection },
    { consumer: { user_name: 'Ada' } }
  );
  expect(screen.getByText('Ada')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(select).toHaveBeenCalledWith(null);
});
it('shows a detail error without exposing stale settings', () => {
  panel({
    token: 'test',
    selectedConnection: connection,
    detailsError: 'Details unavailable',
  });
  expect(screen.getByTestId('error-message')).toHaveTextContent(
    'Details unavailable'
  );
});
it('explains an invalid session without a token', () => {
  panel({ error: 'internal' });
  expect(screen.getByTestId('error-message')).toHaveTextContent(
    'No valid session.'
  );
  expect(screen.queryByText('internal')).toBeNull();
});
it('opens a required field mapping and backs out of the editor without saving', async () => {
  const selectedConnection = {
    ...connection,
    custom_mappings: [
      { id: 'crm+contacts+extra', key: 'extra', required: true },
    ],
  };
  const { update } = panel(
    {
      selectedConnection,
      fetchResourceSchema: jest.fn().mockResolvedValue({ data: {} }),
    },
    { showLanguageSwitch: true }
  );
  await screen.findByText('Missing required field mappings.');
  fireEvent.click(screen.getByText('Field Mapping'));
  fireEvent.click(await screen.findByText('Map field'));
  await screen.findByText('Save field mapping');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByText('Map field');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByText('Missing required field mappings.');
  expect(update).not.toHaveBeenCalled();
});
it('shows required resources before the menu and lets users return from the resource form', async () => {
  const selectedConnection = {
    ...connection,
    configurable_resources: ['contacts'],
  };
  panel(
    {
      selectedConnection,
      resources: [
        {
          resource: 'contacts',
          defaults: [
            { id: 'region', type: 'text', required: true, label: 'Region' },
          ],
        },
      ],
    },
    { showButtonLayout: true, showLanguageSwitch: true }
  );
  fireEvent.click(await screen.findByText('Missing required fields'));
  await screen.findByText(/Region/);
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByText('Missing required fields');
});
it.each([true, false])(
  'returns from consent history in button mode %s',
  async (buttons) => {
    jest
      .spyOn(window, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    const selectedConnection = {
      ...connection,
      consent_state: 'granted',
      application_data_scopes: { enabled: true, resources: '*' },
    };
    panel(
      {
        singleConnectionMode: true,
        selectedConnection,
        unifyBaseUrl: 'https://example.test',
      },
      { initialView: View.ConsentHistory, showButtonLayout: buttons }
    );
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    if (buttons) await screen.findByText('Consent History');
    else expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  }
);
