import userEvent from '@testing-library/user-event';
import { EssaySection } from '~/utils/components/essay-editor/essay-section';
import { render, screen } from './util';

describe('<EssaySection/>', () => {
  it('opens and closes, and keeps what was typed', async () => {
    const user = userEvent.setup();
    render(
      <EssaySection title="Details">
        <input aria-label="Title" />
      </EssaySection>
    );
    const trigger = screen.getByRole('button', { name: 'Details' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await user.type(screen.getByLabelText('Title'), 'Not saved yet');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(screen.getByLabelText('Title')).toHaveValue('Not saved yet');
  });
});
