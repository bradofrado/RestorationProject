import { redirect } from 'next/navigation';

/** Where the new editor was while it was being tested */
const EditEssaysNextPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[] }>;
}) => {
  const { id } = await searchParams;
  redirect(
    typeof id === 'string'
      ? `/edit/essays?id=${encodeURIComponent(id)}`
      : '/edit/essays'
  );
};

export default EditEssaysNextPage;
