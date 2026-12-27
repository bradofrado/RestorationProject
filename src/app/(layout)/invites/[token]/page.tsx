import { type Metadata, type NextPage } from 'next';
import { getAccount } from '~/server/auth';
import { AcceptInvite } from '~/utils/components/essay-editor/accept-invite';
import Button from '~/utils/components/base/buttons/button';
import { getInviteUrl } from '~/utils/essay-access';

export const metadata: Metadata = {
  title: 'Invite to an essay',
  robots: { index: false },
  // The address holds the token
  referrer: 'no-referrer',
};

interface InvitePageProps {
  params: Promise<{ token: string }>;
}

/** Opening the link does nothing yet, since email apps open links too */
const InvitePage: NextPage<InvitePageProps> = async ({ params }) => {
  const { token } = await params;
  const { user, refusal } = await getAccount();
  const redirect = encodeURIComponent(getInviteUrl(token));

  return (
    <div className="mx-auto w-full max-w-md px-gutter py-14">
      <h1 className="font-serif text-3xl">You are invited to an essay</h1>
      {user ? (
        <AcceptInvite token={token} email={user.email} />
      ) : refusal ? (
        <p role="alert" className="mt-4">
          {refusal}
        </p>
      ) : (
        <>
          <p className="my-4">
            Sign in with the email that was invited. You can make an account
            with it if you have none.
          </p>
          <div className="flex gap-2">
            <Button as="a" href={`/login?redirect_url=${redirect}`}>
              Sign in
            </Button>
            <Button
              as="a"
              mode="secondary"
              href={`/signup?redirect_url=${redirect}`}
            >
              Create an account
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

export default InvitePage;
