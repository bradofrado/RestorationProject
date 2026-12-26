import { TRPCClientError } from '@trpc/client';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditTimelineItems } from '~/utils/components/edit/edit-timeline-items';
import { createCategory, createItem } from './fixtures';

const mockUpdate = jest.fn();
const mockCategories = [
  createCategory({
    id: 1,
    name: 'Plates',
    items: [
      createItem({
        id: 5,
        version: 3,
        date: '1830-04',
        text: 'Old text',
        links: [{ link: 'old link' }],
      }),
    ],
  }),
];

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams('id=1'),
}));
jest.mock('src/utils/services/EventPageService', () => ({
  useGetPages: () => ({ data: [], isLoading: false, isError: false }),
}));
jest.mock('src/utils/services/TimelineService', () => ({
  useGetCategories: () => ({
    data: mockCategories,
    isLoading: false,
    isError: false,
  }),
  useCategoryMutations: () => ({ create: {}, update: {}, deletem: {} }),
  useTimelineMutations: () => ({
    create: {},
    update: { mutateAsync: mockUpdate },
    deletem: {},
  }),
}));

const editText = async () => {
  const user = userEvent.setup();
  render(<EditTimelineItems />);
  const event = within(await screen.findByTestId('dirty-component-5'));
  await user.type(event.getByDisplayValue('Old text'), '!');
  await user.click(event.getByText('Save'));
  return event;
};

beforeEach(() => mockUpdate.mockReset());

it('only sends what changed, and the version it is based on', async () => {
  mockUpdate.mockResolvedValue(createItem({ id: 5, version: 4 }));
  const event = await editText();
  expect(mockUpdate.mock.calls).toEqual([
    [{ id: 5, version: 3, text: 'Old text!' }],
  ]);
  await waitFor(() => expect(event.queryByText('Save')).toBeNull());
});

it('explains a refusal and keeps what was typed', async () => {
  const error = new TRPCClientError('Someone else changed this event');
  Object.assign(error, { data: { code: 'CONFLICT' } });
  mockUpdate.mockRejectedValue(error);
  const event = await editText();
  expect(await event.findByRole('alert')).toHaveTextContent(
    'Not saved. Someone else changed this event.'
  );
  expect(event.getByDisplayValue('Old text!')).toBeInTheDocument();
  expect(event.getByText('Save')).toBeInTheDocument();
});
