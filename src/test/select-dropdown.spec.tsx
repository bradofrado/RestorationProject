import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SelectDropdown } from '~/utils/components/base/select-dropdown';

const items = [
  { id: '', name: 'All' },
  { id: 'event', name: 'Events' },
];

it('shows an empty value, and picks another without sending the form', async () => {
  const user = userEvent.setup();
  const onChange = jest.fn();
  const onSubmit = jest.fn();
  render(
    <form onSubmit={onSubmit}>
      <SelectDropdown label="Type" value="" items={items} onChange={onChange} />
    </form>
  );

  await user.click(screen.getByRole('button', { name: 'Type: All' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Events' }));
  expect(onChange).toHaveBeenCalledWith('event');
  expect(onSubmit).not.toHaveBeenCalled();
});

it('does nothing when the same value is picked', async () => {
  const user = userEvent.setup();
  const onChange = jest.fn();
  render(
    <SelectDropdown
      label="Type"
      value="event"
      items={items}
      onChange={onChange}
    />
  );

  await user.click(screen.getByRole('button', { name: 'Type: Events' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Events' }));
  expect(onChange).not.toHaveBeenCalled();
});

it('does not open when disabled', () => {
  render(
    <SelectDropdown
      label="Type"
      value=""
      items={items}
      onChange={jest.fn()}
      disabled
    />
  );
  expect(screen.getByRole('button', { name: 'Type: All' })).toBeDisabled();
});
