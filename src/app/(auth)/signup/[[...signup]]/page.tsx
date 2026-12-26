import { SignUp } from '@clerk/nextjs';
import { type NextPage } from 'next';
import { AuthPage } from '~/utils/components/auth/auth-page';

const SignupPage: NextPage = () => (
  <AuthPage>
    <SignUp path="/signup" />
  </AuthPage>
);

export default SignupPage;
