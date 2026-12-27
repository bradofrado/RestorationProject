'use client';

import { useRouter } from 'next/navigation';
import { api } from '~/utils/api';
import Button from '../base/buttons/button';
import { getErrorCode } from './describe-error';

export const AcceptInvite = ({
  token,
  email,
}: {
  token: string;
  email: string;
}) => {
  const router = useRouter();
  const accept = api.essayPeople.acceptInvite.useMutation({
    onSuccess: ({ pageId }) =>
      router.replace(`/edit/essays?id=${encodeURIComponent(pageId)}`),
  });

  return (
    <>
      <p className="my-4">You are signed in as {email}.</p>
      {accept.error && (
        <p role="alert" className="mb-4 text-red">
          {getErrorCode(accept.error)
            ? accept.error.message
            : 'Check your connection, then try again'}
          .
        </p>
      )}
      <Button
        disabled={accept.isLoading || accept.isSuccess}
        onClick={() => accept.mutate(token)}
      >
        Open the essay
      </Button>
    </>
  );
};
