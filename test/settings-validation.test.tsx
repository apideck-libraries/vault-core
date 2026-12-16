import '@testing-library/jest-dom/extend-expect';
import '../src/utils/i18n';
import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@apideck/components';
import { SessionProvider } from '../src/utils/useSession';
import { useConnections } from '../src/utils/useConnections';
import ConnectionForm from '../src/components/ConnectionForm';
import ResourceForm from '../src/components/ResourceForm';
import { Connection } from '../src/types/Connection';
import { FormField } from '../src/types/FormField';
import { hasMissingRequiredFields } from '../src/utils/hasMissingRequiredFields';

jest.mock('../src/utils/useConnections', () => ({ useConnections: jest.fn() }));
const field = (
  id: string,
  type: string,
  options: Partial<FormField> = {}
): FormField => ({
  id,
  label: id,
  placeholder: id,
  type,
  required: false,
  disabled: false,
  mask: false,
  hidden: false,
  custom_field: false,
  options: [],
  value: '',
  ...options,
});
const connection = {
  service_id: 'example',
  unified_api: 'crm',
  name: 'Example',
  enabled: true,
  validation_support: true,
  has_guide: true,
} as Connection;

function settings(fields: FormField[], hide = false) {
  const update = jest.fn(),
    change = jest.fn();
  (useConnections as jest.Mock).mockReturnValue({ updateConnection: update });
  render(
    <ToastProvider>
      <SessionProvider session={{ theme: { primary_color: '#234567' } }}>
        <ConnectionForm
          connection={{ ...connection, form_fields: fields }}
          setCurrentView={change}
          settings={{ hide_guides: hide }}
        />
      </SessionProvider>
    </ToastProvider>
  );
  return { update, change };
}

it('strips a pasted prefix and closes settings only after successful validation', async () => {
  const { update, change } = settings([
    field('URL', 'text', { prefix: 'https://' }),
    field('Notes', 'textarea'),
  ]);
  let resolve!: (value: Connection) => void;
  update.mockReturnValueOnce(
    new Promise<Connection>((done) => {
      resolve = done;
    })
  );
  fireEvent.change(screen.getByPlaceholderText('URL'), {
    target: { value: 'https://example.test' },
  });
  fireEvent.change(screen.getByPlaceholderText('Notes'), {
    target: { value: 'new' },
  });
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText('Trying to connect...');
  expect(change).not.toHaveBeenCalled();
  expect(update).toHaveBeenCalledWith({
    serviceId: 'example',
    unifiedApi: 'crm',
    quiet: true,
    values: { settings: { URL: 'example.test', Notes: 'new' } },
  });
  resolve({ ...connection, state: 'callable' });
  await screen.findByText('Successfully connected to Example');
  expect(change).toHaveBeenCalledWith(undefined);
});

it.each([true, false])(
  'keeps invalid credentials editable with hide_guides %s',
  async (hide) => {
    const { update, change } = settings(
      [field('Key', 'password', { value: 'bad' })],
      hide
    );
    update.mockResolvedValueOnce(hide ? null : { state: 'invalid' });
    fireEvent.click(screen.getByText('Save'));
    await screen.findByText(/Could not connect to Example/);
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('bad')).toBeEnabled();
    if (hide) expect(screen.queryByText('Connection Guide')).toBeNull();
    else
      expect(screen.getByText('Connection Guide')).toHaveAttribute(
        'href',
        'https://developers.apideck.com/connectors/example/docs/consumer+connection'
      );
  }
);

it('prevents saving until authorization unlocks the only select', () => {
  settings([field('Plan', 'select', { disabled: true })]);
  expect(screen.getByText('Available after authorization')).toBeInTheDocument();
  expect(screen.getByText('Save').closest('button')).toBeDisabled();
});
it('does not render a form for hidden fields alone', () => {
  settings([field('secret', 'hidden', { hidden: true })]);
  expect(screen.queryByText('Save')).toBeNull();
});
it('checks required defaults across resources', () => {
  const defaults = [
    field('City', 'text'),
    field('Country', 'text', { required: true, value: 'BE' }),
  ];
  expect(hasMissingRequiredFields([{ resource: 'contacts', defaults }])).toBe(
    false
  );
  expect(
    hasMissingRequiredFields([
      { resource: 'contacts', defaults },
      {
        resource: 'leads',
        defaults: [field('Name', 'text', { required: true })],
      },
    ])
  ).toBe(true);
});

function resource(
  selectedConnection: Connection | null,
  defaults?: FormField[]
) {
  const update = jest.fn().mockResolvedValue(connection),
    close = jest.fn();
  (useConnections as jest.Mock).mockReturnValue({
    selectedConnection,
    resources: [{ resource: 'contacts', defaults }],
    updateConnection: update,
  });
  render(
    <SessionProvider session={{ theme: { primary_color: '#443399' } }}>
      <ResourceForm resource="contacts" closeForm={close} />
    </SessionProvider>
  );
  return { update, close };
}
it('explains why a disabled connection cannot load defaults', () => {
  resource({ ...connection, enabled: false });
  expect(
    screen.getByText('Connection is currently disabled')
  ).toBeInTheDocument();
});
it('hides the resource form while no connection is selected', () => {
  resource(null);
  expect(screen.queryByText(/Save/)).toBeNull();
});
it('saves a resource checkbox with its type and target', async () => {
  const { update, close } = resource(connection, [
    field('Notify', 'checkbox', {
      value: true,
      description: 'Send alerts',
      target: 'resource',
    }),
    field('Date', 'date'),
    field('Plan', 'select'),
    field('City', 'filtered-select'),
  ]);
  expect(screen.getByText('Send alerts')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText(/Save/));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(update.mock.calls[0][0].values.configuration).toEqual([
    {
      resource: 'contacts',
      defaults: [
        { id: 'Notify', type: 'checkbox', target: 'resource', value: false },
      ],
    },
  ]);
});
