import { Suspense } from 'react';
import { getLoginWelcomeCopy } from '@/lib/get-login-welcome-copy';
import { EssLoginForm } from './EssLoginPageClient';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

function LoginFallback() {
  return <PlatformContentLoader />;
}

export default async function EssLoginPage() {
  const welcomeCopy = await getLoginWelcomeCopy();

  return (
    <Suspense fallback={<LoginFallback />}>
      <EssLoginForm welcomeCopy={welcomeCopy.ess} />
    </Suspense>
  );
}
