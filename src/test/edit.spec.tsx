import {
  getByTestId as getByTestIdGlobal,
  render,
  pages,
  categories,
  getByText,
  getAllByTestId,
  queryByText,
  queryByTestId,
  waitFor,
} from '~/test/util';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import {
  type EventFields,
  type RestorationTimelineItem,
  type TimelineCategory,
} from '~/utils/types/timeline';
import { EditTimelineItems } from '~/utils/components/edit/edit-timeline-items';

const getCategories = () => categories;
const getPages = () => pages;

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
  }),
  useSearchParams: () => ({
    get: jest.fn(),
  }),
}));

jest.mock('src/utils/services/EventPageService', () => ({
  useGetPages: () => ({
    data: getPages(),
    isLoading: false,
    isError: false,
  }),
}));

jest.mock('src/utils/services/TimelineService', () => ({
  useGetCategories: () => ({
    isLoading: false,
    isError: false,
    data: getCategories(),
  }),
  useGetCategory: (categoryId: number) => {
    const category = getCategories().find((x) => x.id === categoryId);
    if (category)
      return {
        data: category,
        isLoading: false,
        isError: false,
      };

    return { isLoading: false, isError: true };
  },
  useCategoryMutations: () => ({
    create: {
      mutate: () => {
        return undefined;
      },
      data: null,
    },
    update: {
      mutate: () => {
        return undefined;
      },
      data: null,
    },
    deletem: {
      mutate: () => {
        return undefined;
      },
      data: null,
    },
  }),
  useTimelineMutations: () => ({
    create: {
      mutate: () => undefined,
      mutateAsync: ({ topicIds: _, ...event }: EventFields) =>
        Promise.resolve({
          ...event,
          id: 1000,
          version: 0,
          sortTime: null,
          categories: [],
        }),
      data: null,
    },
    update: {
      mutate: () => undefined,
      mutateAsync: (item: RestorationTimelineItem) =>
        Promise.resolve({ ...item, id: Math.abs(item.id) }),
      data: null,
    },
    deletem: {
      mutateAsync: () => Promise.resolve(),
    },
  }),
}));

const renderTimelineItems = () => {
  return {
    user: userEvent.setup(),
    ...render(<EditTimelineItems />),
  };
};

const renderAndSelectTimelineCategory = async (category: TimelineCategory) => {
  const props = renderTimelineItems();
  const { user, getByText, queryByText, getAllByText, getAllByRole } = props;

  const dropdown = getByText('select');
  expect(dropdown).toBeInTheDocument();

  expect(queryByText(category.name)).toBeFalsy();
  await user.click(dropdown);

  const dropdownItem = getByText(category.name);

  expect(dropdownItem).toBeInTheDocument();

  await user.click(dropdownItem);

  const pages = getPages();
  const page = pages.find((x) => category.pageId == x.id);

  // In the dropdown, and as a topic of its items
  expect(getAllByText(category.name).length).toBeGreaterThan(0);
  if (page) {
    expect(getByText(page.url)).toBeInTheDocument();
  } else {
    expect(getByText('No page')).toBeInTheDocument();
  }
  expect(getAllByRole('editable-timeline-item').length).toBe(
    category.items.length
  );

  return props;
};

interface SelectionDropdownItemProps {
  type: string;
  user: UserEvent;
  container: HTMLElement;
}
const selectDropdownItem = async ({
  type,
  user,
  container,
}: SelectionDropdownItemProps) => {
  expect(container).toBeInTheDocument();
  // The menu is rendered in a portal, outside of the container
  const dropdownItem = getByTestIdGlobal(
    document.body,
    `dropdown-item-${type}`
  );
  expect(dropdownItem).toBeInTheDocument();
  await user.click(dropdownItem);
  // A click on the button does not open the menu again while it is closing
  await waitFor(() => expect(dropdownItem).not.toBeInTheDocument());
};

describe('Edit page', () => {
  describe('EditTimelineItems', () => {
    it('should be able to select timeline category', async () => {
      await renderAndSelectTimelineCategory(categories[0] as TimelineCategory);
    });

    it('should be able to select page', async () => {
      const category = categories[0] as TimelineCategory;
      const { getByText, user, container } =
        await renderAndSelectTimelineCategory(category);

      const page = getPages().find((x) => x.id == category.pageId);
      if (!page) {
        fail('Could not find page');
      }

      const dropdown = getByText(page.url);
      expect(dropdown).toBeInTheDocument();
      await user.click(dropdown);
      await selectDropdownItem({ user, type: page.id, container });

      expect(dropdown.innerHTML).toContain(page.url);
    });

    it('should be able to delete timeline item', async () => {
      const category = categories[0] as TimelineCategory;
      const {
        getByTestId,
        user,
        queryByTestId: queryByTestIdLocal,
      } = await renderAndSelectTimelineCategory(category);
      const timelineItem = category.items[0] as RestorationTimelineItem;

      //Get the first timeline item and its editable buttons
      const timelineItemElement = getByTestId(
        `dirty-component-${timelineItem.id}`
      );
      const editableButtons = getAllByTestId(
        timelineItemElement,
        'editable-edit-icon'
      );
      //expect(editableButtons.length).toBe(2 * timelineItem.links.length + 1);

      //We should not have a delete state initially
      expect(
        queryByTestId(timelineItemElement, 'dirty-state-delete')
      ).not.toBeInTheDocument();
      expect(
        queryByText(timelineItemElement, 'Cancel')
      ).not.toBeInTheDocument();
      expect(queryByText(timelineItemElement, 'Save')).not.toBeInTheDocument();

      //Get the delete button and click it. We should now have the delete state
      const deleteButton = editableButtons[
        editableButtons.length - 1
      ] as HTMLElement;
      await user.click(deleteButton);
      expect(
        queryByTestId(timelineItemElement, 'dirty-state-delete')
      ).toBeInTheDocument();
      expect(queryByText(timelineItemElement, 'Cancel')).toBeInTheDocument();
      expect(queryByText(timelineItemElement, 'Save')).toBeInTheDocument();

      //Cancel this deletion. The delete state should be gone
      const cancelButton = getByText(timelineItemElement, 'Cancel');
      await user.click(cancelButton);
      expect(
        queryByTestId(timelineItemElement, 'dirty-state-delete')
      ).not.toBeInTheDocument();
      expect(
        queryByText(timelineItemElement, 'Cancel')
      ).not.toBeInTheDocument();
      expect(queryByText(timelineItemElement, 'Save')).not.toBeInTheDocument();

      //Delete again
      await user.click(deleteButton);
      expect(
        queryByTestId(timelineItemElement, 'dirty-state-delete')
      ).toBeInTheDocument();
      expect(queryByText(timelineItemElement, 'Cancel')).toBeInTheDocument();
      expect(queryByText(timelineItemElement, 'Save')).toBeInTheDocument();

      //Save this
      const saveButton = getByText(timelineItemElement, 'Save');
      await user.click(saveButton);
      expect(
        queryByTestIdLocal(`dirty-component-${timelineItem.id}`)
      ).not.toBeInTheDocument();
    });

    it('should be able to add timeline item', async () => {
      const category = categories[0] as TimelineCategory;
      const {
        getAllByRole,
        user,
        getAllByText,
        getByTestId,
        queryByTestId: queryByTestIdLocal,
      } = await renderAndSelectTimelineCategory(category);

      const dirtyComponentId = `dirty-component--${
        (category.items[category.items.length - 1]?.id ?? 0) + 1
      }`;
      const addTimelineItem = async ({
        addButton,
      }: {
        addButton: HTMLElement;
      }) => {
        await user.click(addButton);

        expect(getAllByRole('editable-timeline-item').length).toBe(
          category.items.length + 1
        );

        const newTimelineItemElement = getByTestId(dirtyComponentId);
        expect(
          queryByText(newTimelineItemElement, 'Cancel')
        ).not.toBeInTheDocument();
        expect(queryByText(newTimelineItemElement, 'Save')).toBeInTheDocument();

        return newTimelineItemElement;
      };

      //Each timeline item has + buttons of its own, so the last one is what we want
      const addButtons = getAllByText('+');
      const addButton = addButtons[addButtons.length - 1] as HTMLElement;

      let newTimelineItemElement = await addTimelineItem({ addButton });

      //Get the delete button on this new item
      const editableButtons = getAllByTestId(
        newTimelineItemElement,
        'editable-edit-icon'
      );
      expect(
        queryByTestId(newTimelineItemElement, 'dirty-state-delete')
      ).not.toBeInTheDocument();

      //After clicking delete, the component should be gone
      const deleteButton = editableButtons[
        editableButtons.length - 1
      ] as HTMLElement;
      await user.click(deleteButton);
      expect(queryByTestIdLocal(dirtyComponentId)).not.toBeInTheDocument();

      //Add another item and delete then save it.
      newTimelineItemElement = await addTimelineItem({ addButton });
      const saveButton = getByText(newTimelineItemElement, 'Save');
      await user.click(saveButton);
      expect(
        queryByText(newTimelineItemElement, 'Cancel')
      ).not.toBeInTheDocument();
      expect(
        queryByText(newTimelineItemElement, 'Save')
      ).not.toBeInTheDocument();
    });
  });
});
