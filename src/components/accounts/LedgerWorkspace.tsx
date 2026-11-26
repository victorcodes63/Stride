'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Loader2, Plus } from 'lucide-react';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { StrideSelect } from '@/components/ui/stride-select';

type Tab = 'accounts' | 'journals' | 'trial-balance';

type AccountRow = {
  id: string;
  code: string;
  name: string;
  category: string;
  isActive: boolean;
  isSystem: boolean;
};

type JournalLine = {
  id: string;
  transactionId: string;
  date: string;
  accountCode: string;
  accountName: string;
  description: string;
  debit: number;
  credit: number;
  sourceType: string | null;
};

type TrialRow = {
  code: string;
  name: string;
  category: string;
  debit: number;
  credit: number;
  balance: number;
};

function money(n: number) {
  return n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function LedgerWorkspace() {
  const [tab, setTab] = useState<Tab>('accounts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [journals, setJournals] = useState<JournalLine[]>([]);
  const [trial, setTrial] = useState<{ rows: TrialRow[]; totalDebit: number; totalCredit: number; difference: number } | null>(
    null,
  );
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ code: '', name: '', category: 'expense' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/accounts/ledger?tab=${tab}`, { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to load ledger.');
        return data;
      })
      .then((data) => {
        if (tab === 'accounts') setAccounts(data.accounts ?? []);
        if (tab === 'journals') setJournals(data.lines ?? []);
        if (tab === 'trial-balance') setTrial(data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load ledger.'))
      .finally(() => setLoading(false));
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  async function createAccount() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/accounts/ledger', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      setShowNew(false);
      setForm({ code: '', name: '', category: 'expense' });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(account: AccountRow) {
    await fetch('/api/accounts/ledger', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: account.id, isActive: !account.isActive }),
    });
    load();
  }

  return (
    <DashboardPage>
      <DashboardPageHeader
        title="General ledger"
        icon={BookOpen}
        eyebrow="Finance"
        description="Chart of accounts unique to this organisation, journals posted from payroll, invoices and vendor bills, and a trial balance."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(
          [
            ['accounts', 'Chart of accounts'],
            ['journals', 'Journals'],
            ['trial-balance', 'Trial balance'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === id ? 'bg-primary-900 text-white' : 'border border-neutral-300 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {label}
          </button>
        ))}
        {tab === 'accounts' ? (
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50"
          >
            <Plus className="h-4 w-4" /> Add account
          </button>
        ) : null}
      </div>

      {error ? <p className="mb-3 text-sm text-red-700">{error}</p> : null}
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading ledger…
        </p>
      ) : null}

      {showNew && tab === 'accounts' ? (
        <div className="mb-4 grid gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:grid-cols-4">
          <input
            value={form.code}
            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
            placeholder="Code"
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Name"
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm sm:col-span-2"
          />
          <StrideSelect
            value={form.category}
            onChange={(value) => setForm((f) => ({ ...f, category: value }))}
            options={[
              { value: 'asset', label: 'Asset' },
              { value: 'liability', label: 'Liability' },
              { value: 'equity', label: 'Equity' },
              { value: 'revenue', label: 'Revenue' },
              { value: 'expense', label: 'Expense' },
            ]}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void createAccount()}
            className="rounded-lg bg-primary-900 px-3 py-2 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50 sm:col-span-4"
          >
            {saving ? 'Saving…' : 'Create account'}
          </button>
        </div>
      ) : null}

      {!loading && tab === 'accounts' ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id} className="border-t border-neutral-100">
                  <td className="px-3 py-2 font-mono">{account.code}</td>
                  <td className="px-3 py-2">
                    {account.name}
                    {account.isSystem ? <span className="ml-2 text-xs text-neutral-400">system</span> : null}
                  </td>
                  <td className="px-3 py-2 capitalize">{account.category}</td>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => void toggleActive(account)} className="text-xs text-primary-800 hover:underline">
                      {account.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && tab === 'journals' ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
              </tr>
            </thead>
            <tbody>
              {journals.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                    No journals yet. Approve payroll or raise an invoice / vendor bill to post.
                  </td>
                </tr>
              ) : (
                journals.map((line) => (
                  <tr key={line.id} className="border-t border-neutral-100">
                    <td className="px-3 py-2 whitespace-nowrap">{line.date}</td>
                    <td className="px-3 py-2">
                      <span className="font-mono">{line.accountCode}</span> {line.accountName}
                    </td>
                    <td className="px-3 py-2">{line.description}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{line.debit ? money(line.debit) : ''}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{line.credit ? money(line.credit) : ''}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && trial && tab === 'trial-balance' ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
              </tr>
            </thead>
            <tbody>
              {trial.rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-neutral-500">
                    Trial balance is empty until journals post.
                  </td>
                </tr>
              ) : (
                trial.rows.map((row) => (
                  <tr key={row.code} className="border-t border-neutral-100">
                    <td className="px-3 py-2 font-mono">{row.code}</td>
                    <td className="px-3 py-2">{row.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(row.debit)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(row.credit)}</td>
                  </tr>
                ))
              )}
              <tr className="border-t border-neutral-200 font-medium">
                <td className="px-3 py-2" colSpan={2}>
                  Total{trial.difference !== 0 ? ` (out by ${money(trial.difference)})` : ''}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{money(trial.totalDebit)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(trial.totalCredit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
    </DashboardPage>
  );
}
