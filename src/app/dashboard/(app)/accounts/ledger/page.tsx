import type { Metadata } from 'next';
import { LedgerWorkspace } from '@/components/accounts/LedgerWorkspace';

export const metadata: Metadata = {
  title: 'Ledger | Stride',
  description: 'Chart of accounts, journals, and trial balance.',
};

export default function LedgerPage() {
  return <LedgerWorkspace />;
}
