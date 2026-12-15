import '@testing-library/jest-dom/extend-expect';
import 'jest-location-mock';
import 'whatwg-fetch';

import * as React from 'react';

import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import { SWRConfig } from 'swr';

import { Vault } from '../src/components/Vault';
import { Connection } from '../src/types/Connection';
import {
  canStartAuthorization,
  usesTokenEndpoint,
} from '../src/utils/canStartAuthorization';
import { setupIntersectionObserverMock, tokenWithClaims } from './mock';
import { CONFIG } from './responses/config';

const UNIFIED_API = 'accounting';
const BASE_URL = 'https://unify.apideck.com';
const CONNECTIONS_URL = `${BASE_URL}/vault/connections`;
const AUTHORIZE_URL = `${BASE_URL}/vault/authorize/datev/abc`;
const REVOKE_URL = `${BASE_URL}/vault/revoke/datev/abc?state=s`;
const SETTINGS_REQUIRED_TEXT = 'to be set before authorizing';

const clientIdField = (value: string) => ({
  id: 'client_id_datev',
  label: 'DATEV Client (Mandant)',
  value,
  placeholder: '455148-1',
  mask: false,
  type: 'text',
  required: true,
  disabled: false,
  options: [],
  custom_field: false,
  hidden: false,
  sensitive: false,
});

// Every fixture states `authorize_url` explicitly, as a URL or null.
const makeConnection = (
  serviceId: string,
  overrides: Record<string, any> = {}
) => ({
  id: `${UNIFIED_API}+${serviceId}`,
  name: 'Datev Test',
  tag_line: 'Test connector for can-start-authorization tests',
  icon: 'https://example.com/icon.png',
  website: 'https://example.com',
  unified_api: UNIFIED_API,
  service_id: serviceId,
  auth_type: 'oauth2',
  oauth_grant_type: 'authorization_code',
  enabled: true,
  state: 'added',
  form_fields: [],
  configurable_resources: [],
  resource_schema_support: [],
  resource_settings_support: [],
  settings_required_for_authorization: [],
  authorize_url: null,
  revoke_url: null,
  ...overrides,
});

// A required setting that holds a value that Unify rejects as a setting for
// authorization: the connection has `authorize_url: null`.
const filledRequiredSetting = {
  form_fields: [clientIdField('Mandant 455148-1')],
  settings_required_for_authorization: ['client_id_datev'],
};

const emptyRequiredSetting = {
  form_fields: [clientIdField('')],
  settings_required_for_authorization: ['client_id_datev'],
};

type Call = { url: string; init?: any };

// Serves the list, the detail, the settings PATCH and the token endpoint of one
// connection. A PATCH merges `patchResult` into the stored connection, as
// Unify returns the connection after a save.
const setupFetchMock = (
  serviceId: string,
  overrides: Record<string, any> = {},
  patchResult: Record<string, any> = {}
) => {
  let connection: Record<string, any> = makeConnection(serviceId, overrides);
  const detailUrl = `${CONNECTIONS_URL}/${UNIFIED_API}/${serviceId}`;
  const calls: Call[] = [];
  const json = (body: any) => ({
    ok: true,
    status: 200,
    json: async () => body,
  });

  (window.fetch as any).mockImplementation((url: string, init?: any) => {
    calls.push({ url, init });
    if (url === `${detailUrl}/token` && init?.method === 'POST') {
      return json({ status_code: 200, data: {} });
    }
    if (url === detailUrl && init?.method === 'PATCH') {
      connection = { ...connection, ...patchResult };
      return json({ status_code: 200, data: connection });
    }
    if (url === detailUrl) {
      return json({ status_code: 200, data: connection });
    }
    if (url.includes('/config')) return json(CONFIG);
    return json({ status_code: 200, data: [connection] });
  });

  return {
    calls,
    tokenCalls: () => calls.filter((c) => c.url.endsWith('/token')),
  };
};

describe('authorization rule', () => {
  describe('usesTokenEndpoint', () => {
    it('is true for client_credentials and password', () => {
      expect(usesTokenEndpoint('client_credentials')).toBe(true);
      expect(usesTokenEndpoint('password')).toBe(true);
      expect(
        usesTokenEndpoint({ oauth_grant_type: 'client_credentials' })
      ).toBe(true);
    });

    it('is false for authorization_code and a missing grant', () => {
      expect(usesTokenEndpoint('authorization_code')).toBe(false);
      expect(usesTokenEndpoint(undefined)).toBe(false);
      expect(usesTokenEndpoint({})).toBe(false);
      expect(
        usesTokenEndpoint({ oauth_grant_type: 'authorization_code' })
      ).toBe(false);
    });
  });

  describe('canStartAuthorization', () => {
    const connection = (overrides: Record<string, any>) =>
      makeConnection('rule', overrides) as unknown as Connection;

    it('is true for a token grant with a null URL', () => {
      expect(
        canStartAuthorization(
          connection({ oauth_grant_type: 'client_credentials' })
        )
      ).toBe(true);
      expect(
        canStartAuthorization(connection({ oauth_grant_type: 'password' }))
      ).toBe(true);
    });

    it('is true for a popup grant with a URL', () => {
      expect(
        canStartAuthorization(connection({ authorize_url: AUTHORIZE_URL }))
      ).toBe(true);
    });

    it('is false for a popup grant with a null, empty or missing URL', () => {
      expect(canStartAuthorization(connection({ authorize_url: null }))).toBe(
        false
      );
      expect(canStartAuthorization(connection({ authorize_url: '' }))).toBe(
        false
      );
      expect(
        canStartAuthorization(connection({ authorize_url: undefined }))
      ).toBe(false);
      expect(
        canStartAuthorization(
          connection({ authorize_url: undefined, oauth_grant_type: undefined })
        )
      ).toBe(false);
    });

    it('is false without a connection', () => {
      expect(canStartAuthorization(null)).toBe(false);
      expect(canStartAuthorization(undefined)).toBe(false);
    });
  });
});

describe('Authorize and Re-authorize visibility', () => {
  let fakeChild: { closed: boolean; close: jest.Mock };
  let openSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(window, 'fetch');
    setupIntersectionObserverMock();
    fakeChild = { closed: false, close: jest.fn() };
    openSpy = jest
      .spyOn(window, 'open')
      .mockImplementation(() => fakeChild as unknown as Window);
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  // Each render has its own SWR cache, so fixtures never leak between tests.
  const renderVault = async (
    serviceId: string,
    props: Record<string, unknown> = {}
  ) => {
    let screen: any;
    await act(async () => {
      screen = render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <Vault
            token={tokenWithClaims({})}
            open
            unifiedApi={UNIFIED_API}
            serviceId={serviceId}
            {...props}
          />
        </SWRConfig>
      );
    });
    return screen;
  };

  const waitForConnection = (screen: any) =>
    waitFor(() => {
      expect(screen.getByText('Datev Test')).toBeInTheDocument();
    });

  const waitForSettingsForm = (screen: any) =>
    waitFor(() => {
      expect(screen.getByTestId('connection-form')).toBeInTheDocument();
    });

  const expectSavePrimary = (screen: any) => {
    const submit = screen.getByText('Save').closest('button');
    expect(submit).toHaveClass('bg-primary-600');
    expect(submit).not.toHaveClass('border-gray-300');
  };

  const openTopBarMenu = async (screen: any) => {
    await waitFor(() => {
      expect(screen.getByTestId('dropdown')).toBeInTheDocument();
    });
    const menuButton = screen
      .getByTestId('dropdown')
      .querySelector('button') as HTMLElement;
    await act(async () => {
      fireEvent.click(menuButton);
    });
  };

  const clickSave = async (screen: any) => {
    await act(async () => {
      fireEvent.click(screen.getByText('Save').closest('button'));
    });
  };

  const flush = async () => {
    await act(async () => {
      await Promise.resolve();
    });
  };

  describe('default layout', () => {
    it('hides Authorize and opens the settings form with a primary Save for a filled required setting and no authorize_url', async () => {
      setupFetchMock('filled-default', filledRequiredSetting);
      const screen = await renderVault('filled-default');

      await waitForSettingsForm(screen);
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();
      expectSavePrimary(screen);
      expect(screen.queryByText(SETTINGS_REQUIRED_TEXT, { exact: false })).toBe(
        null
      );
    });

    it('behaves as before for an empty required setting', async () => {
      setupFetchMock('empty-default', emptyRequiredSetting);
      const screen = await renderVault('empty-default');

      await waitForSettingsForm(screen);
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();
      expectSavePrimary(screen);
      expect(
        screen.getByText(SETTINGS_REQUIRED_TEXT, { exact: false })
      ).toBeInTheDocument();
    });
  });

  describe('button layout', () => {
    // List mode, because the back button of the top bar is only there then.
    const renderButtonLayout = async () => {
      let screen: any;
      await act(async () => {
        screen = render(
          <SWRConfig value={{ provider: () => new Map() }}>
            <Vault
              token={tokenWithClaims({})}
              open
              unifiedApi={UNIFIED_API}
              showButtonLayout
            />
          </SWRConfig>
        );
      });
      await waitForConnection(screen);
      await act(async () => {
        fireEvent.click(screen.getByText('Datev Test'));
      });
      return screen;
    };

    const goBackToButtonMenu = async (screen: any) => {
      await waitForSettingsForm(screen);
      const backButton = document.querySelector(
        '#react-vault-top-bar button'
      ) as HTMLElement;
      await act(async () => {
        fireEvent.click(backButton);
      });
      await waitFor(() => {
        expect(screen.getByText('Settings')).toBeInTheDocument();
      });
    };

    it('opens the settings form and the button menu has Settings and no Authorize for an empty required setting', async () => {
      setupFetchMock('empty-buttons', emptyRequiredSetting);
      const screen = await renderButtonLayout();

      await waitForSettingsForm(screen);
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();

      await goBackToButtonMenu(screen);
      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();
    });

    it('does the same for a filled required setting and no authorize_url', async () => {
      setupFetchMock('filled-buttons', filledRequiredSetting);
      const screen = await renderButtonLayout();

      await waitForSettingsForm(screen);
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();
      expectSavePrimary(screen);

      await goBackToButtonMenu(screen);
      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();
    });
  });

  describe('autoStartAuthorization', () => {
    it('starts nothing while Authorize is hidden, then starts after a save that gives an authorize_url', async () => {
      const { tokenCalls } = setupFetchMock(
        'auto-start',
        filledRequiredSetting,
        { authorize_url: AUTHORIZE_URL }
      );
      const screen = await renderVault('auto-start', {
        autoStartAuthorization: true,
      });

      await waitForSettingsForm(screen);
      await flush();
      expect(screen.queryByText('Authorize')).not.toBeInTheDocument();
      expect(openSpy).not.toHaveBeenCalled();
      expect(tokenCalls()).toHaveLength(0);

      await clickSave(screen);

      await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1));
      expect(new URL(openSpy.mock.calls[0][0] as string).pathname).toBe(
        '/vault/authorize/datev/abc'
      );
      expect(tokenCalls()).toHaveLength(0);
    });
  });

  describe('token grants', () => {
    it.each(['client_credentials', 'password'])(
      'shows Authorize for %s with a null authorize_url and a click posts to the token endpoint',
      async (grant) => {
        const serviceId = `token-${grant}`;
        const { calls } = setupFetchMock(serviceId, {
          oauth_grant_type: grant,
          authorize_url: null,
        });
        const screen = await renderVault(serviceId);

        await waitFor(() => {
          expect(screen.getByText('Authorize')).toBeInTheDocument();
        });
        await act(async () => {
          fireEvent.click(screen.getByText('Authorize'));
        });

        await waitFor(() => {
          const tokenCall = calls.find((c) =>
            c.url.endsWith(`/${UNIFIED_API}/${serviceId}/token`)
          );
          expect(tokenCall?.init?.method).toBe('POST');
        });
        expect(openSpy).not.toHaveBeenCalled();
      }
    );

    it('shows Authorize for a token grant in the button layout', async () => {
      setupFetchMock('token-buttons', {
        oauth_grant_type: 'client_credentials',
        authorize_url: null,
      });
      const screen = await renderVault('token-buttons', {
        showButtonLayout: true,
      });

      await waitFor(() => {
        expect(screen.getByText('Authorize')).toBeInTheDocument();
      });
    });
  });

  describe('popup grant with an authorize_url', () => {
    it('shows Authorize and a click opens the popup', async () => {
      setupFetchMock('popup-url', { authorize_url: AUTHORIZE_URL });
      const screen = await renderVault('popup-url');

      await waitFor(() => {
        expect(screen.getByText('Authorize')).toBeInTheDocument();
      });
      await act(async () => {
        fireEvent.click(screen.getByText('Authorize'));
      });

      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(new URL(openSpy.mock.calls[0][0] as string).pathname).toBe(
        '/vault/authorize/datev/abc'
      );
    });
  });

  describe('Re-authorize', () => {
    // Unify does not return these states without an authorize_url today.
    it.each(['authorized', 'callable'])(
      'is hidden in the top bar menu and the button layout for a popup grant in state %s without an authorize_url',
      async (state) => {
        setupFetchMock(`reauth-hidden-${state}`, {
          state,
          authorize_url: null,
        });
        const topBarScreen = await renderVault(`reauth-hidden-${state}`);
        await waitForConnection(topBarScreen);
        await openTopBarMenu(topBarScreen);
        expect(
          topBarScreen.queryByText('Re-authorize')
        ).not.toBeInTheDocument();
        cleanup();

        setupFetchMock(`reauth-hidden-buttons-${state}`, {
          state,
          authorize_url: null,
        });
        const buttonScreen = await renderVault(
          `reauth-hidden-buttons-${state}`,
          { showButtonLayout: true }
        );
        await waitForConnection(buttonScreen);
        await waitFor(() => {
          expect(buttonScreen.getByText('Disable')).toBeInTheDocument();
        });
        expect(
          buttonScreen.queryByText('Re-authorize')
        ).not.toBeInTheDocument();
      }
    );

    it.each(['authorized', 'callable'])(
      'is shown in the top bar menu and the button layout with an authorize_url in state %s',
      async (state) => {
        setupFetchMock(`reauth-shown-${state}`, {
          state,
          authorize_url: AUTHORIZE_URL,
        });
        const topBarScreen = await renderVault(`reauth-shown-${state}`);
        await waitForConnection(topBarScreen);
        await openTopBarMenu(topBarScreen);
        expect(topBarScreen.getByText('Re-authorize')).toBeInTheDocument();
        cleanup();

        setupFetchMock(`reauth-shown-buttons-${state}`, {
          state,
          authorize_url: AUTHORIZE_URL,
        });
        const buttonScreen = await renderVault(
          `reauth-shown-buttons-${state}`,
          {
            showButtonLayout: true,
          }
        );
        await waitFor(() => {
          expect(buttonScreen.getByText('Re-authorize')).toBeInTheDocument();
        });
      }
    );
  });

  describe('Disconnect', () => {
    const connectionOverrides = {
      state: 'callable',
      authorize_url: null,
      revoke_url: REVOKE_URL,
    };

    it('still shows in the top bar menu and opens the revoke URL', async () => {
      setupFetchMock('disconnect-top', connectionOverrides);
      const screen = await renderVault('disconnect-top');
      await waitForConnection(screen);
      await openTopBarMenu(screen);

      await act(async () => {
        fireEvent.click(screen.getByText('Disconnect'));
      });

      expect(openSpy).toHaveBeenCalledTimes(1);
      expect((openSpy.mock.calls[0][0] as string).startsWith(REVOKE_URL)).toBe(
        true
      );
    });

    it('still shows in the button layout and opens the revoke URL', async () => {
      setupFetchMock('disconnect-buttons', connectionOverrides);
      const screen = await renderVault('disconnect-buttons', {
        showButtonLayout: true,
      });

      await waitFor(() => {
        expect(screen.getByText('Disconnect')).toBeInTheDocument();
      });
      await act(async () => {
        fireEvent.click(screen.getByText('Disconnect'));
      });

      expect(openSpy).toHaveBeenCalledTimes(1);
      expect((openSpy.mock.calls[0][0] as string).startsWith(REVOKE_URL)).toBe(
        true
      );
    });
  });
});
