import { redirect } from 'next/navigation';

export default async function PeopleContractDetailRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/dashboard/people/contracts?id=${encodeURIComponent(id)}`);
}
