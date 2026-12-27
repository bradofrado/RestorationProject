import { type Metadata } from 'next';
import { LogoutButton } from '~/utils/components/auth/logout-button';
import Button from '~/utils/components/base/buttons/button';
import Header from '~/utils/components/base/header';
import { Hyperlink } from '~/utils/components/base/hyperlink';
import Panel from '~/utils/components/base/panel';
import { ProfileIcon } from '~/utils/components/icons/icons';
import { requireAuth } from '~/utils/components/page/protected-routes-hoc';
import { SUGGEST_URL, SUGGESTIONS_URL } from '~/utils/types/suggestions';
import { isNotRole } from '~/utils/utils';

export const metadata: Metadata = { title: 'Profile' };

const Profile_page = requireAuth(({ viewer }) => {
  const isNotEdit = isNotRole('edit');

  return (
    <>
      <div className="flex min-h-full flex-col justify-center px-6 py-12 lg:px-8">
        <Panel className="mx-auto w-full max-w-md">
          <div className="flex flex-col items-center space-y-2 py-10">
            <ProfileIcon className="h-10 w-10" />
            <Header className="pt-5">{viewer.name}</Header>
            <p>{viewer.email}</p>
            {!isNotEdit(viewer.role) && (
              <Button as={Hyperlink} href="/edit">
                Edit Pages
              </Button>
            )}
            <Button as={Hyperlink} href={SUGGEST_URL} mode="secondary">
              Suggest an event
            </Button>
            <Button as={Hyperlink} href={SUGGESTIONS_URL} mode="secondary">
              My suggestions
            </Button>
            <LogoutButton />
          </div>
        </Panel>
      </div>
    </>
  );
});

export default Profile_page;
