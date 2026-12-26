import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DateRangePicker } from '~/utils/components/base/calendar/date-picker';
import { formatEventDate, toEventDate, toStoredDate } from '~/utils/event-date';

const Picker = () => {
  const [day, setDay] = useState('1829-06-20');
  // What gets saved and then read again
  const saved = toEventDate(toStoredDate(day));
  return (
    <>
      <DateRangePicker start={day} end={day} onChange={setDay} />
      <output>{formatEventDate(saved)}</output>
    </>
  );
};

export const pickJune5 = (timeZone: string) =>
  it(`shows June 5 after picking it in ${timeZone}`, async () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
    const user = userEvent.setup();
    render(<Picker />);
    await user.click(screen.getByRole('button'));
    // The first click starts the range, and the second one ends it
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByRole('button', { name: /June 5, 1829/ }));
    }
    expect(screen.getByText('June 5, 1829')).toBeInTheDocument();
  });
