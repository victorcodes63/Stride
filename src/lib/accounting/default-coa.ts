import type { AccountCategory } from '@prisma/client';
import { DEFAULT_GL_ACCOUNTS } from '@/lib/payroll-gl';

export type DefaultAccountSeed = {
  code: string;
  name: string;
  category: AccountCategory;
  isSystem: boolean;
};

const EXTRA: DefaultAccountSeed[] = [
  { code: '1100', name: 'Accounts Receivable', category: 'asset', isSystem: true },
  { code: '1150', name: 'VAT Input', category: 'asset', isSystem: true },
  { code: '2000', name: 'Accounts Payable', category: 'liability', isSystem: true },
  { code: '2150', name: 'VAT Output', category: 'liability', isSystem: true },
  { code: '4000', name: 'Revenue', category: 'revenue', isSystem: true },
  { code: '6100', name: 'Operating expenses', category: 'expense', isSystem: true },
];

function categoryForPayrollCode(code: string): AccountCategory {
  if (code.startsWith('1')) return 'asset';
  if (code.startsWith('2')) return 'liability';
  if (code.startsWith('4')) return 'revenue';
  return 'expense';
}

export const DEFAULT_CHART_OF_ACCOUNTS: DefaultAccountSeed[] = [
  ...Object.values(DEFAULT_GL_ACCOUNTS).map((account) => ({
    code: account.code,
    name: account.name,
    category: categoryForPayrollCode(account.code),
    isSystem: true,
  })),
  ...EXTRA,
];

export const GL_ACCOUNT_CODES = {
  accountsReceivable: '1100',
  vatInput: '1150',
  bankClearing: DEFAULT_GL_ACCOUNTS.netPayClearing.code,
  accountsPayable: '2000',
  vatOutput: '2150',
  revenue: '4000',
  operatingExpense: '6100',
} as const;
