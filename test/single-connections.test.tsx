import '@testing-library/jest-dom/extend-expect';
import 'jest-location-mock';
import 'whatwg-fetch';

import * as React from 'react';

import { fetchMock, setupIntersectionObserverMock } from './mock';
import { render, waitFor } from '@testing-library/react';

import { Vault } from '../src/components/Vault';
import { act } from 'react-dom/test-utils';

describe('Vault - Single connection', () => {
  beforeEach(() => jest.spyOn(window, 'fetch'));
  beforeEach(() => setupIntersectionObserverMock());
  beforeEach(() => fetchMock());

  it('should not show the list of connectors, search input and the tabs', async () => {
    let screen: any;
    await act(async () => {
      screen = render(
        <Vault
          token="token123"
          open
          unifiedApi="crm"
          serviceId="activecampaign"
          showAttribution={false}
        />
      );
    });

    expect(
      screen.queryByText('Manage your integrations')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Close')).not.toBeInTheDocument();
    expect(screen.queryByText('Search integrations')).not.toBeInTheDocument();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
    expect(screen.queryByText('Available')).not.toBeInTheDocument();
  });

  it('should show the connector details', async () => {
    let screen: any;
    await act(async () => {
      screen = render(
        <Vault
          token="token123"
          open
          unifiedApi="crm"
          serviceId="activecampaign"
          showAttribution={false}
        />
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'ActiveCampaign' })
      ).toBeInTheDocument();
    });
  });

  it('should show the status of the connection', async () => {
    let screen: any;
    await act(async () => {
      screen = render(
        <Vault
          token="token123"
          open
          unifiedApi="crm"
          serviceId="activecampaign"
          showAttribution={false}
        />
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('status-badge')).toHaveTextContent(
        'Needs configuration'
      );
    });
  });
});
