import Modal from '../src/components/Modal';
import '@testing-library/jest-dom/extend-expect';
import '../src/utils/i18n';
import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@apideck/components';
import { SessionProvider } from '../src/utils/useSession';
import { useConnections } from '../src/utils/useConnections';
import ButtonLayoutMenu from '../src/components/ButtonLayoutMenu';
import TopBar from '../src/components/TopBar';
import { ConnectionViewType as View } from '../src/types/ConnectionViewType';
import { Connection } from '../src/types/Connection';
import { SessionSettings } from '../src/types/Session';
import { setupIntersectionObserverMock } from './mock';

jest.mock('../src/utils/useConnections', () => ({ useConnections: jest.fn() }));

function menu(
  buttons: boolean,
  enabled = true,
  settings: SessionSettings = {}
) {
  setupIntersectionObserverMock();
  const connection = {
    id: 'crm+example',
    service_id: 'example',
    unified_api: 'crm',
    name: 'Example',
    state: 'callable',
    enabled,
    form_fields: [{ id: 'key', hidden: false }],
    configurable_resources: ['contacts'],
    custom_mappings: [{ id: 'extra' }],
    consent_state: buttons ? 'granted' : 'implicit',
  } as Connection;
  const change = jest.fn();
  const update = jest.fn().mockResolvedValue(connection);
  const remove = jest.fn();
  (useConnections as jest.Mock).mockReturnValue({
    selectedConnection: connection,
    updateConnection: update,
    deleteConnection: remove,
  });
  render(
    <Modal isOpen onClose={jest.fn()}>
      <ToastProvider>
        <SessionProvider session={{ data_scopes: { enabled: true } }}>
          {buttons ? (
            <ButtonLayoutMenu
              connection={connection}
              settings={settings}
              setCurrentView={change}
              isUpdating={false}
              shouldShowAuthorizeButton={false}
              showButtonLayout
            />
          ) : (
            <TopBar
              settings={settings}
              hideBackButton
              onClose={jest.fn()}
              setCurrentView={change}
            />
          )}
        </SessionProvider>
      </ToastProvider>
    </Modal>
  );
  if (!buttons)
    fireEvent.click(screen.getByRole('button', { expanded: false }));
  return { change, update, remove, connection };
}

describe.each([true, false])(
  'connection actions with button layout %s',
  (buttons) => {
    it.each([
      ['Settings', View.Settings],
      [
        buttons ? 'Resources' : 'Configurable Resources',
        View.ConfigurableResources,
      ],
      ['Consent History', View.ConsentHistory],
      ['Field Mapping', View.CustomMapping],
    ])('opens %s', async (label, view) => {
      const { change } = menu(buttons);
      fireEvent.click(await screen.findByText(String(label)));
      expect(change).toHaveBeenCalledWith(view);
    });
    it('disables the connection and closes the active view', async () => {
      const { update, change } = menu(buttons);
      fireEvent.click(await screen.findByText('Disable'));
      expect(update).toHaveBeenCalledWith({
        serviceId: 'example',
        unifiedApi: 'crm',
        values: { enabled: false },
      });
      expect(change).toHaveBeenCalledWith(
        buttons ? View.ButtonMenu : undefined
      );
    });
    it('opens settings after enabling a connection that needs setup', async () => {
      const { update, change, connection } = menu(buttons, false);
      update.mockResolvedValueOnce({ ...connection, state: 'added' });
      fireEvent.click(await screen.findByText('Enable'));
      await waitFor(() => expect(change).toHaveBeenCalledWith(View.Settings));
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ values: { enabled: true } })
      );
    });
    it('requires confirmation before deletion', async () => {
      const { remove, connection } = menu(buttons);
      fireEvent.click(await screen.findByText('Delete'));
      await screen.findByText('Cancel');
      expect(remove).not.toHaveBeenCalled();
      const actions = screen.getAllByText('Delete');
      fireEvent.click(actions[actions.length - 1]);
      await waitFor(() => expect(screen.queryByText('Cancel')).toBeNull());
      expect(remove).toHaveBeenCalledWith(connection);
    });
    it('hides actions excluded by the session', async () => {
      menu(buttons, true, { allow_actions: [] });
      await screen.findByText('Settings');
      expect(screen.queryByText('Delete')).toBeNull();
      expect(screen.queryByText('Disable')).toBeNull();
    });
  }
);
it('returns to the button menu after enabling a callable connection', async () => {
  const { change } = menu(true, false);
  fireEvent.click(screen.getByText('Enable'));
  await waitFor(() => expect(change).toHaveBeenCalledWith(View.ButtonMenu));
});
