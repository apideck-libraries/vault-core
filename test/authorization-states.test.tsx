import '@testing-library/jest-dom/extend-expect';
import 'whatwg-fetch';
import '../src/utils/i18n';
import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@apideck/components';
import { SessionProvider } from '../src/utils/useSession';
import { useConnections } from '../src/utils/useConnections';
import AuthorizeButton from '../src/components/AuthorizeButton';
import { Connection } from '../src/types/Connection';
import { dispatchMessage } from './mock';
import { getPopupFeatures } from '../src/utils/getPopupFeatures';

jest.mock('../src/utils/useConnections', () => ({ useConnections: jest.fn() }));
const connectionsUrl = 'https://unify.apideck.com/vault/connections';
function authorization(overrides: Partial<Connection> = {}) {
  const child = { closed: false, close: jest.fn() };
  const open = jest
    .spyOn(window, 'open')
    .mockReturnValue(child as unknown as Window);
  const request = jest.spyOn(window, 'fetch');
  (useConnections as jest.Mock).mockReturnValue({
    connectionsUrl,
    headers: {},
  });
  const connection = {
    name: 'Example',
    service_id: 'example',
    unified_api: 'crm',
    authorize_url: connectionsUrl + '/authorize/example',
    ...overrides,
  } as Connection;
  render(
    <ToastProvider>
      <SessionProvider session={{ theme: { primary_color: '#445566' } }}>
        <AuthorizeButton connection={connection} />
      </SessionProvider>
    </ToastProvider>
  );
  return {
    request,
    open,
    sender: { source: child, origin: 'https://vault.apideck.com' },
  };
}
afterEach(() => jest.restoreAllMocks());

it.each([
  ['google-drive', 'Sign in with Google'],
  ['quickbooks', 'Connect to QuickBooks'],
])(
  'prevents duplicate %s authorization and allows retry after denial',
  async (service_id, name) => {
    const { open, sender } = authorization({ service_id });
    const button = screen.getByRole('button', { name });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(open).toHaveBeenCalledTimes(1);
    await dispatchMessage({ type: 'unrelated' }, sender);
    expect(button).toBeDisabled();
    await dispatchMessage(
      { type: 'oauth_error', serviceId: service_id, error: 'access_denied' },
      sender
    );
    await screen.findByText('access_denied');
    expect(button).toBeEnabled();
  }
);

it('resets the button if no authorization URL is available', () => {
  const { open } = authorization({ authorize_url: '' });
  fireEvent.click(screen.getByText('Authorize'));
  expect(open).not.toHaveBeenCalled();
  expect(screen.getByRole('button')).toBeEnabled();
});

it.each([true, false])(
  'allows retry for token errors (offline %s)',
  async (offline) => {
    const { request, open } = authorization({
      oauth_grant_type: 'client_credentials',
    });
    if (offline) request.mockRejectedValueOnce(new Error('Offline'));
    else
      request.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: 'invalid', message: 'Bad credentials' })
        )
      );
    fireEvent.click(screen.getByText('Authorize'));
    await screen.findByText(
      offline ? /integration could not be authorized/ : 'Bad credentials'
    );
    expect(screen.getByText('Authorize').closest('button')).toBeEnabled();
    expect(open).not.toHaveBeenCalled();
  }
);

it('shows confirmation failure and stops listening for further messages', async () => {
  const { request, sender } = authorization();
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  request.mockRejectedValueOnce(new Error('Confirmation unavailable'));
  fireEvent.click(screen.getByText('Authorize'));
  const complete = {
    type: 'oauth_complete',
    serviceId: 'example',
    confirmToken: 'once',
  };
  await dispatchMessage(complete, sender);
  await screen.findByText('Confirmation unavailable');
  expect(warn).toHaveBeenCalledWith(
    '[oauthCsrf] confirm failed',
    expect.any(Error)
  );
  await dispatchMessage(complete, sender);
  expect(request).toHaveBeenCalledTimes(1);
  await waitFor(() =>
    expect(screen.getByText('Authorize').closest('button')).toBeEnabled()
  );
});
it('keeps popups inside the available display if window dimensions are unknown', () => {
  const opener = {
    screen: {
      availWidth: 1600,
      availHeight: 1000,
      availLeft: -1600,
      availTop: 0,
    },
    screenX: -1600,
    screenY: 0,
  } as unknown as Window;
  expect(getPopupFeatures(opener)).toContain(
    'width=800,height=800,left=-1200,top=100'
  );
  expect(getPopupFeatures()).toContain('popup=yes');
});
