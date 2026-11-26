import type { Metadata } from 'next';
import { FirstRunWizard } from '@/components/setup/FirstRunWizard';

export const metadata: Metadata = {
  title: 'First-run setup | Stride',
  description: 'Entity, leave types, pay calendar, and starter staff for a new organisation.',
};

export default function SetupPage() {
  return <FirstRunWizard />;
}
