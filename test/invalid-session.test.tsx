import '@testing-library/jest-dom/extend-expect';
import 'jest-location-mock';
import 'whatwg-fetch';

import * as React from 'react';

import { fetchMock, setupIntersectionObserverMock } from './mock';

import { INVALID_SESSION_RESPONSE } from './responses/invalid-session';
import { Vault } from '../src';
import { act } from 'react-dom/test-utils';
import { fireEvent, render, screen } from '@testing-library/react';

describe('Vault - Invalid session', () => {
  beforeEach(() => jest.spyOn(window, 'fetch'));
  beforeEach(() => fetchMock(INVALID_SESSION_RESPONSE));
  beforeEach(() => setupIntersectionObserverMock());

  it('should show the Manage your integrations message', async () => {
    let screen: any;
    await act(async () => {
      screen = render(<Vault token="invalid" open />);
    });

    expect(screen.getByTestId('error-message')).toBeInTheDocument();
  });
});

it('reports a missing token without opening the modal', () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<Vault token="" open />);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('No token provided')
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  } finally {
    error.mockRestore();
  }
});

it('opens Vault from a supplied trigger and shows the consumer from the session', async () => {
  setupIntersectionObserverMock();
  jest.spyOn(window, 'fetch');
  fetchMock();
  const payload = btoa(
    JSON.stringify({
      consumer_metadata: { user_name: 'Ada' },
      application_id: 'example',
      consumer_id: 'abc',
    })
  );
  const token = 'header.' + payload + '.signature';
  const view = render(
    <Vault
      unifyBaseUrl="https://session.test"
      token={token}
      showConsumer
      trigger={<button>Integrations</button>}
    />
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByText('Integrations'));
  await screen.findByText('Ada');
  view.rerender(
    <Vault
      unifyBaseUrl="https://session.test"
      token={token}
      showConsumer
      showLanguageSwitch
      locale="de"
      trigger={<button>Integrations</button>}
    />
  );
  expect(await screen.findByText('Deutsch')).toBeInTheDocument();
});
