import { SignIn } from '@clerk/nextjs';
import { type NextPage } from 'next';
import { AuthPage } from '~/utils/components/auth/auth-page';

const LoginPage: NextPage = () => (
  <AuthPage>
    <SignIn path="/login" />
  </AuthPage>
);

export default LoginPage;
