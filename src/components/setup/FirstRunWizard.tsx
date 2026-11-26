'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Wand2 } from 'lucide-react';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import type { FirstRunProgress } from '@/lib/org-setup/first-run';

type FirstRunStatus = {
  complete: boolean;
  progress: FirstRunProgress;
  counts: { employees: number; leaveTypes: number; staffLeaveTypes: number };
  entity: { legalName: string; kraPin: string };
  payCalendar: { payrollCutoffDay: number };
};

const STEPS: Array<{ id: keyof FirstRunProgress; title: string; hint: string }> = [
  { id: 'entity', title: 'Legal entity', hint: 'Name and KRA PIN' },
  { id: 'leaveTypes', title: 'Leave types', hint: 'Kenya defaults including Unpaid' },
  { id: 'payCalendar', title: 'Pay calendar', hint: 'Payroll cutoff day' },
  { id: 'staff', title: 'Sample staff', hint: 'Five payroll-ready employees' },
];

export function FirstRunWizard() {
  const [status, setStatus] = useState<FirstRunStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [legalName, setLegalName] = useState('');
  const [kraPin, setKraPin] = useState('');
  const [cutoff, setCutoff] = useState(25);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch('/api/setup/first-run', { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to load setup.');
        return data as FirstRunStatus;
      })
      .then((data) => {
        setStatus(data);
        setLegalName(data.entity.legalName);
        setKraPin(data.entity.kraPin);
        setCutoff(data.payCalendar.payrollCutoffDay);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load setup.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function post(step: string, extra: Record<string, unknown> = {}) {
    setSaving(step);
    setError(null);
    try {
      const res = await fetch('/api/setup/first-run', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save this step.');
      setStatus(data as FirstRunStatus);
      if ((data as FirstRunStatus).entity) {
        setLegalName((data as FirstRunStatus).entity.legalName);
        setKraPin((data as FirstRunStatus).entity.kraPin);
      }
      if ((data as FirstRunStatus).payCalendar) {
        setCutoff((data as FirstRunStatus).payCalendar.payrollCutoffDay);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this step.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <DashboardPage>
      <DashboardPageHeader
        title="First-run setup"
        icon={Wand2}
        eyebrow="Organisation"
        description="Give this organisation an entity, Kenya leave types, a pay cutoff, and a starter workforce so HR and payroll can run."
      />

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading setup…
        </p>
      ) : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      {status ? (
        <div className="space-y-4">
          <ol className="grid gap-3 sm:grid-cols-4">
            {STEPS.map((step) => {
              const done = status.progress[step.id];
              return (
                <li
                  key={step.id}
                  className={`rounded-xl border px-3 py-3 text-sm ${
                    done ? 'border-emerald-200 bg-emerald-50' : 'border-neutral-200 bg-white'
                  }`}
                >
                  <p className="font-medium text-neutral-900">{step.title}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">{step.hint}</p>
                  {done ? (
                    <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Done
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-amber-800">Needed</p>
                  )}
                </li>
              );
            })}
          </ol>

          <section className="dashboard-surface rounded-xl border p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-neutral-900">1. Legal entity</h2>
            <p className="mt-1 text-sm text-neutral-600">Used on statutory files and the employee directory.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-neutral-700">Legal name</span>
                <input
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-neutral-700">KRA PIN</span>
                <input
                  value={kraPin}
                  onChange={(e) => setKraPin(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm uppercase"
                  placeholder="P000000000X"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void post('entity', { legalName, kraPin })}
              className="mt-3 inline-flex items-center rounded-lg bg-primary-900 px-4 py-2 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50"
            >
              {saving === 'entity' ? 'Saving…' : 'Save entity'}
            </button>
          </section>

          <section className="dashboard-surface rounded-xl border p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-neutral-900">2. Kenya leave types</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Seeds Annual, Sick, Maternity, Paternity, Compassionate, and Unpaid for staff and employees.
              Currently {status.counts.leaveTypes} employee type(s) and {status.counts.staffLeaveTypes} staff type(s).
            </p>
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void post('leaveTypes')}
              className="mt-3 inline-flex items-center rounded-lg bg-primary-900 px-4 py-2 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50"
            >
              {saving === 'leaveTypes' ? 'Seeding…' : 'Seed leave types'}
            </button>
          </section>

          <section className="dashboard-surface rounded-xl border p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-neutral-900">3. Pay calendar</h2>
            <p className="mt-1 text-sm text-neutral-600">Day of the month payroll should close.</p>
            <label className="mt-3 block max-w-xs text-sm">
              <span className="mb-1 block text-neutral-700">Cutoff day</span>
              <input
                type="number"
                min={1}
                max={31}
                value={cutoff}
                onChange={(e) => setCutoff(Number(e.target.value))}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void post('payCalendar', { payrollCutoffDay: cutoff })}
              className="mt-3 inline-flex items-center rounded-lg bg-primary-900 px-4 py-2 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50"
            >
              {saving === 'payCalendar' ? 'Saving…' : 'Save pay calendar'}
            </button>
          </section>

          <section className="dashboard-surface rounded-xl border p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-neutral-900">4. Import five staff</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Adds five Kenyan payroll-ready sample employees (PIN, NSSF, bank, salary). Directory currently has{' '}
              {status.counts.employees} employee(s).
            </p>
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void post('staff')}
              className="mt-3 inline-flex items-center rounded-lg bg-primary-900 px-4 py-2 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50"
            >
              {saving === 'staff' ? 'Importing…' : 'Import sample staff'}
            </button>
          </section>

          {status.complete ? (
            <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <CheckCircle2 className="h-4 w-4" />
              First-run is complete.{' '}
              <Link href="/dashboard/employees" className="font-medium underline">
                Open employees
              </Link>
              {' · '}
              <Link href="/dashboard/payroll" className="font-medium underline">
                Open payroll
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
    </DashboardPage>
  );
}
