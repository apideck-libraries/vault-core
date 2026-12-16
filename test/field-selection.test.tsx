import '@testing-library/jest-dom/extend-expect';
import * as React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import i18n from '../src/utils/i18n';
import FieldSelector from '../src/components/FieldSelector';
import SearchSelect from '../src/components/SearchSelect';
import FilteredSelect from '../src/components/FilteredSelect';
import ConsumerSection from '../src/components/ConsumerSection';
import { SessionProvider } from '../src/utils/useSession';
import { FormField } from '../src/types/FormField';
import { extractLastAttribute } from '../src/utils/extractLastAttribute';

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
});
function openFields(fields: Record<string, unknown>, options = {}) {
  const onSelect = jest.fn();
  render(
    <FieldSelector
      onSelect={onSelect}
      isLoading={false}
      customFields={[]}
      properties={Object.entries(fields)}
      {...options}
    />
  );
  fireEvent.click(screen.getByText('Select field'));
  return onSelect;
}

it('filters schema properties by name, recovers from no matches and returns the selected field', async () => {
  const onSelect = openFields({
    city: { type: 'string', description: 'city' },
    phone: { type: 'string', description: 'phone' },
  });
  const search = await screen.findByPlaceholderText('Search properties');
  fireEvent.change(search, { target: { value: 'zzzzzz' } });
  await screen.findByText('No fields found for mapping.');
  fireEvent.change(search, { target: { value: 'phone' } });
  fireEvent.click(await screen.findByText('phone'));
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({ description: 'phone', title: 'phone' })
  );
});

it('navigates through nested arrays and back before choosing an enum option', async () => {
  const onSelect = openFields({
    addresses: {
      type: 'array',
      items: { properties: { city: { type: 'string' } } },
    },
    roles: {
      type: 'array',
      finder: 'roles',
      options: [{ label: 'Owner', value: 'owner' }, { value: 'viewer' }],
    },
  });
  fireEvent.click(await screen.findByText('addresses'));
  await screen.findByText('city');
  fireEvent.click(screen.getByText('addresses'));
  await screen.findByText('viewer');
  fireEvent.click(screen.getByText('Owner'));
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'roles: Owner',
      example: 'owner',
      finder: 'roles',
    })
  );
});

it('uses the parent path when switching to an advanced mapping from a nested object', async () => {
  const onSelect = openFields({
    address: {
      type: 'object',
      properties: { city: { description: "$['address']['city']" } },
    },
  });
  fireEvent.click(await screen.findByText('address'));
  fireEvent.click(await screen.findByText('Advanced'));
  await screen.findByDisplayValue("$['address']");
  fireEvent.click(screen.getByText('Confirm'));
  expect(onSelect).toHaveBeenCalledWith({
    title: 'address',
    description: "$['address']",
    mode: 'manual',
  });
});

it('displays a schema error instead of telling the user that no fields exist', async () => {
  openFields({}, { error: 'Cannot read fields' });
  await screen.findByText('Cannot read fields');
  expect(screen.queryByText('No fields found for mapping.')).toBeNull();
});

it('previews typed examples without dumping the entire response', async () => {
  const onSelect = openFields({
    a: { example: true },
    b: { example: [] },
    c: { example: ['text', 'number'] },
    d: { example: [{ missing: null, name: 'Ada', extra: 'hidden' }] },
    e: { example: [{ missing: null }] },
    f: { example: [1, 2, 3] },
    g: { example: null },
  });
  await screen.findByText(/Example: true/);
  expect(screen.getByText(/Example: \[\]/)).toBeInTheDocument();
  expect(screen.getByText(/Example: \[text, number\]/)).toBeInTheDocument();
  expect(screen.getByText(/1, 2\.\.\./)).toBeInTheDocument();
  expect(screen.getByText(/Ada/)).toBeInTheDocument();
  expect(screen.queryByText(/hidden/)).toBeNull();
  fireEvent.click(screen.getByText('e'));
  expect(onSelect.mock.calls[0][0].example).toContain('"missing": null');
});

it('extracts custom field names and preserves unrecognized paths', () => {
  expect(extractLastAttribute("$[?(@['id']==='phone')]", true)).toBe(
    'id: phone'
  );
  expect(extractLastAttribute('external', true)).toBe('external');
  expect(extractLastAttribute('')).toBe('');
});

const options = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
];
it.each([true, false])(
  'selects by keyboard and stops Escape propagation (multi %s)',
  async (multi) => {
    const change = jest.fn();
    const outer = jest.fn();
    render(
      <div onKeyDown={outer}>
        <SessionProvider session={{}}>
          <SearchSelect
            field="tags"
            options={options}
            value={multi ? ['a'] : 'a'}
            isMulti={multi}
            placeholder="Tags"
            handleChange={change}
          />
        </SessionProvider>
      </div>
    );
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Bet' } });
    fireEvent.click(await screen.findByText('Beta'));
    expect(change).toHaveBeenCalledWith({
      currentTarget: { name: 'tags', value: multi ? ['a', 'b'] : 'b' },
    });
    fireEvent.keyDown(input, { key: 'Escape', keyCode: 27 });
    expect(outer).not.toHaveBeenCalled();
  }
);

it('resolves options from the selected parent and handles missing groups', async () => {
  const change = jest.fn();
  const field = {
    id: 'city',
    type: 'filtered-select',
    options: [{ id: 'be', options }],
  } as FormField;
  const select = (country: string, filter?: Record<string, string>) => (
    <SessionProvider session={{ theme: { primary_color: '#443399' } }}>
      <FilteredSelect
        className="cities"
        field={{ ...field, filter }}
        formikProps={{ values: { country }, handleChange: change }}
      />
    </SessionProvider>
  );
  const view = render(select(''));
  expect(screen.queryByRole('combobox')).toBeNull();
  for (const country of ['', 'de']) {
    view.rerender(select(country, { value: 'country' }));
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    await screen.findByText('No options');
  }
  view.rerender(select('be', { value: 'country' }));
  fireEvent.click(await screen.findByText('Beta'));
  expect(change).toHaveBeenCalledWith({
    currentTarget: { name: 'city', value: 'b' },
  });
});

it('renders consumer details and switches the active language', async () => {
  const view = render(<ConsumerSection consumer={null} />);
  expect(screen.getByAltText('user')).toBeInTheDocument();
  expect(screen.getByText('Signed in')).toBeInTheDocument();
  view.rerender(
    <ConsumerSection
      consumer={{ user_name: 'Ada', account_name: 'Team', image: '/ada.png' }}
      showLanguageSwitch
    />
  );
  expect(screen.getByAltText('Ada')).toHaveAttribute('src', '/ada.png');
  expect(screen.getByText('Team')).toBeInTheDocument();
  fireEvent.click(screen.getByText('English'));
  fireEvent.click(await screen.findByText('Deutsch'));
  await waitFor(() => expect(i18n.language).toBe('de'));
});

it('handles arrays with nullable values and alternative item types', async () => {
  const select = openFields({
    items: {
      type: 'array',
      items: {
        anyOf: [
          { type: 'string', example: 'one' },
          { type: 'number', example: 2 },
        ],
      },
    },
    nullable: { example: [null, 'two'] },
  });
  await screen.findByText(/Example: \[, two\]/);
  fireEvent.click(screen.getByText('items'));
  fireEvent.click(await screen.findByText('items: type 2'));
  expect(select).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'number', example: 2 })
  );
});
