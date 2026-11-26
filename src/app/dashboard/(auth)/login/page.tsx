import { Suspense } from 'react';
import { getLoginWelcomeCopy } from '@/lib/get-login-welcome-copy';
import { StaffLoginWithSearchParams } from './StaffLoginPageClient';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

function LoginFallback() {
 return <PlatformContentLoader />;
}

export default async function StaffLoginPage() {
 const welcomeCopy = await getLoginWelcomeCopy();

 return (
 <Suspense fallback={<LoginFallback />}>
 <StaffLoginWithSearchParams welcomeCopy={welcomeCopy.staff} />
 </Suspense>
 );
}
