import { Suspense } from 'react';
import ClientDetailView from './ClientDetailView';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function OutsourcingClientDetailPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense
      fallback={<PlatformContentLoader />}
    >
      <ClientDetailView clientId={id} />
    </Suspense>
  );
}
