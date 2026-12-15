import '@testing-library/jest-dom/extend-expect';
import 'whatwg-fetch';
import * as React from 'react';
import { ToastProvider } from '@apideck/components';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import {
  ConnectionsProvider,
  useConnections,
} from '../src/utils/useConnections';
import '../src/utils/i18n';

const connection = {
  id: 'ecommerce+shopify',
  unified_api: 'ecommerce',
  service_id: 'shopify',
  name: 'Shopify',
  enabled: true,
  state: 'callable',
};

function DeleteButton() {
  const { selectedConnection, connections, deleteConnection } =
    useConnections();
  const current = selectedConnection || connections?.[0];
  return (
    <button onClick={() => current && deleteConnection?.(current)}>
      {current?.state}
    </button>
  );
}

afterEach(() => {
  jest.restoreAllMocks();
});

it.each([true, false])(
  'keeps a failed delete retryable (single mode %s)',
  async (single) => {
    const onClose = jest.fn();
    const onConnectionDelete = jest.fn();
    const denied = new Response('Unavailable', { status: 503 });
    const success = new Response(null, { status: 204 });
    const remove = jest
      .fn()
      .mockResolvedValueOnce(denied)
      .mockResolvedValueOnce(success);
    jest.spyOn(window, 'fetch').mockImplementation(async (url, init) => {
      if (init?.method === 'DELETE') return remove(String(url));
      const data = String(url).endsWith('/shopify') ? connection : [connection];
      return new Response(JSON.stringify({ data }));
    });
    const view = render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ToastProvider>
          <ConnectionsProvider
            token="token"
            appId="app"
            consumerId="consumer"
            isOpen
            unifiedApi="ecommerce"
            serviceId={single ? 'shopify' : undefined}
            unifyBaseUrl="https://unify.apideck.com"
            onConnectionDelete={onConnectionDelete}
            onClose={onClose}
          >
            <DeleteButton />
          </ConnectionsProvider>
        </ToastProvider>
      </SWRConfig>
    );
    fireEvent.click(await view.findByText('callable'));
    await view.findByText('Deleting Shopify connection failed');
    expect(denied.bodyUsed).toBe(true);
    expect(onConnectionDelete).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(view.getByText('callable'));
    await waitFor(() => expect(onConnectionDelete).toHaveBeenCalledTimes(1));
    expect(success.bodyUsed).toBe(true);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith(
      'https://unify.apideck.com/vault/connections/ecommerce/shopify'
    );
    expect(onConnectionDelete).toHaveBeenCalledWith({
      ...connection,
      enabled: false,
      state: 'available',
    });
    expect(onClose).toHaveBeenCalledTimes(single ? 1 : 0);
    if (!single) await view.findByText('available');
  }
);
