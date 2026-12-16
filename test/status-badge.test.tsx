import '@testing-library/jest-dom/extend-expect';

import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';

import StatusBadge from '../src/components/StatusBadge';
import { Connection, ConsentState } from '../src/types/Connection';
import i18n from '../src/utils/i18n';

const baseConnection = (overrides: Partial<Connection>): Connection =>
  ({
    id: 'ecommerce+shopify',
    service_id: 'shopify',
    unified_api: 'ecommerce',
    name: 'Shopify',
    icon: 'https://example.com/icon.png',
    enabled: true,
    state: 'callable',
    ...overrides,
  }) as Connection;

describe('StatusBadge', () => {
  afterEach(cleanup);

  describe('pending_confirmation health', () => {
    it('renders "Pending confirmation" when health is pending_confirmation', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({
            state: 'authorized',
            health: 'pending_confirmation',
          })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge).toHaveTextContent('Pending confirmation');
    });

    it('uses the yellow palette (bg-yellow-100 text-yellow-800)', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({
            state: 'authorized',
            health: 'pending_confirmation',
          })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge.className).toContain('bg-yellow-100');
      expect(badge.className).toContain('text-yellow-800');
    });

    it('takes precedence over the state switch', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({
            state: 'authorized',
            health: 'pending_confirmation',
          })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge).toHaveTextContent('Pending confirmation');
      expect(badge).not.toHaveTextContent('Input required');
      expect(badge).not.toHaveTextContent('Needs configuration');
    });
  });

  describe('existing behaviour (no health field)', () => {
    it('renders "Connected" for state=callable', () => {
      const { getByTestId } = render(
        <StatusBadge connection={baseConnection({ state: 'callable' })} />
      );

      expect(getByTestId('status-badge')).toHaveTextContent('Connected');
    });

    it('renders "Input required" for state=authorized small size', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({ state: 'authorized' })}
          size="small"
        />
      );

      expect(getByTestId('status-badge')).toHaveTextContent('Input required');
    });
  });

  describe('added state', () => {
    const exactText = (badge: HTMLElement, text: string) =>
      expect(badge.textContent).toBe(text);

    it.each(['small', 'large'] as const)(
      'renders "Not connected" in yellow for size %s (API token, no credentials)',
      (size) => {
        const { getByTestId } = render(
          <StatusBadge
            size={size}
            connection={baseConnection({
              state: 'added',
              health: 'missing_settings',
            })}
          />
        );

        const badge = getByTestId('status-badge');
        exactText(badge, 'Not connected');
        expect(badge.textContent).not.toBe('Unauthorized');
        expect(badge.className).toContain('bg-yellow-100');
        expect(badge.className).toContain('text-yellow-800');
      }
    );

    it.each([['revoked'], ['needs_auth']] as const)(
      'renders "Not connected" in yellow for health %s',
      (health) => {
        const { getByTestId } = render(
          <StatusBadge
            connection={baseConnection({ state: 'added', health })}
          />
        );

        const badge = getByTestId('status-badge');
        exactText(badge, 'Not connected');
        expect(badge.className).toContain('bg-yellow-100');
        expect(badge.className).toContain('text-yellow-800');
      }
    );

    it('renders "Disabled" in gray when the connection is disabled', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({ state: 'added', enabled: false })}
        />
      );

      const badge = getByTestId('status-badge');
      exactText(badge, 'Disabled');
      expect(badge.className).toContain('bg-gray-100');
    });

    describe('in Dutch', () => {
      beforeEach(async () => {
        await act(async () => {
          await i18n.changeLanguage('nl');
        });
      });

      afterEach(async () => {
        await act(async () => {
          await i18n.changeLanguage('en');
        });
      });

      it.each(['small', 'large'] as const)(
        'renders "Niet verbonden" for size %s',
        (size) => {
          const { getByTestId } = render(
            <StatusBadge
              size={size}
              connection={baseConnection({
                state: 'added',
                health: 'missing_settings',
              })}
            />
          );

          exactText(getByTestId('status-badge'), 'Niet verbonden');
        }
      );
    });
  });

  describe('unchanged states', () => {
    const scopedConnection = (overrides: Partial<Connection>) =>
      baseConnection({
        state: 'added',
        application_data_scopes: {
          enabled: true,
          resources: { contacts: { name: { read: true, write: false } } },
        },
        ...overrides,
      } as Partial<Connection>);

    it('renders "Not connected" in gray for available + disabled', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({ state: 'available', enabled: false })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge.textContent).toBe('Not connected');
      expect(badge.className).toContain('bg-gray-100');
    });

    it('renders "Input required" (small) and "Needs configuration" (large) in yellow for authorized', () => {
      const small = render(
        <StatusBadge
          size="small"
          connection={baseConnection({ state: 'authorized' })}
        />
      );
      expect(small.getByTestId('status-badge').textContent).toBe(
        'Input required'
      );
      expect(small.getByTestId('status-badge').className).toContain(
        'bg-yellow-100'
      );
      small.unmount();

      const large = render(
        <StatusBadge
          size="large"
          connection={baseConnection({ state: 'authorized' })}
        />
      );
      expect(large.getByTestId('status-badge').textContent).toBe(
        'Needs configuration'
      );
      expect(large.getByTestId('status-badge').className).toContain(
        'bg-yellow-100'
      );
    });

    it('renders "Invalid configuration" in yellow for invalid', () => {
      const { getByTestId } = render(
        <StatusBadge connection={baseConnection({ state: 'invalid' })} />
      );

      const badge = getByTestId('status-badge');
      expect(badge.textContent).toBe('Invalid configuration');
      expect(badge.className).toContain('bg-yellow-100');
    });

    it('renders "Connected" in green for callable', () => {
      const { getByTestId } = render(
        <StatusBadge connection={baseConnection({ state: 'callable' })} />
      );

      const badge = getByTestId('status-badge');
      expect(badge.textContent).toBe('Connected');
      expect(badge.className).toContain('bg-green-100');
    });

    it('renders "Disabled" in gray for disabled callable', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({ state: 'callable', enabled: false })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge.textContent).toBe('Disabled');
      expect(badge.className).toContain('bg-gray-100');
    });

    it('renders "Permission required" in yellow for pending consent on an added connection', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={scopedConnection({ consent_state: ConsentState.Pending })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge.textContent).toBe('Permission required');
      expect(badge.className).toContain('bg-yellow-100');
    });

    it('renders "Permission denied" in red for denied consent on an added connection', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={scopedConnection({ consent_state: ConsentState.Denied })}
        />
      );

      const badge = getByTestId('status-badge');
      expect(badge.textContent).toBe('Permission denied');
      expect(badge.className).toContain('bg-red-100');
    });

    it('renders "Pending confirmation" for health pending_confirmation on an added connection', () => {
      const { getByTestId } = render(
        <StatusBadge
          connection={baseConnection({
            state: 'added',
            health: 'pending_confirmation',
          })}
        />
      );

      expect(getByTestId('status-badge').textContent).toBe(
        'Pending confirmation'
      );
    });
  });
});

it.each([
  ['revoked', 'Permission revoked'],
  ['requires_reconsent', 'New permissions required'],
])('shows %s consent before connection status', (state, label) => {
  const connection = baseConnection({
    consent_state: state as ConsentState,
    application_data_scopes: {
      enabled: true,
      updatedAt: '2026-01-01',
      resources: { contacts: { name: { read: false, write: true } } },
    },
  } as Partial<Connection>);
  const { getByTestId } = render(<StatusBadge connection={connection} />);
  expect(getByTestId('status-badge')).toHaveTextContent(label);
  expect(getByTestId('status-badge')).toHaveClass('bg-red-100');
});
it('indicates an available integration that still needs setup', () => {
  const connection = baseConnection({
    state: 'available',
    integration_state: 'needs_configuration',
  });
  const { getByTestId } = render(<StatusBadge connection={connection} />);
  expect(getByTestId('status-badge')).toHaveTextContent('Needs configuration');
  expect(getByTestId('status-badge')).toHaveClass('bg-red-100');
});
