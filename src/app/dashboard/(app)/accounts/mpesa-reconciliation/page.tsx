'use client';

import { useCallback, useEffect, useState } from 'react';
import { Smartphone, Loader2, AlertTriangle, RefreshCw, CheckCircle2, Link2, Wallet } from 'lucide-react';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardMetricCard, DashboardStatGrid } from '@/components/dashboard/DashboardStatGrid';
import {
  DashboardTable,
  DashboardTableCard,
  DashboardTableCell,
  DashboardTableEmpty,
  DashboardTableHead,
  DashboardTableMeta,
  DashboardTableViewport,
} from '@/components/dashboard/DashboardDataTable';
import { StrideSelect } from '@/components/ui/stride-select';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

type ReconData = {
  period: { month: number; year: number };
  canManagePayments?: boolean;
  summary: {
    disbursementCount: number;
    receiptCount: number;
    matchedPairs: number;
    unreconciledDisbursements: number;
  };
  disbursements: Array<{
    lineId: string;
    employeeName: string;
    amount: number;
    providerRef: string | null;
    status: string;
    reconciled: boolean;
  }>;
  receipts: Array<{
    paymentId: string;
    clientId?: string;
    clientName: string;
    receivedAt: string;
    amount: number;
    reference: string | null;
    unmatchedBalance: number;
    matchedDisbursementLineId: string | null;
  }>;
  openInvoices?: Array<{
    invoiceId: string;
    invoiceNumber: number;
    clientId: string;
    clientName: string;
    balanceDue: number;
  }>;
};

function fmt(n: number) {
  return n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function MpesaReconciliationPage() {
  const now = new Date();
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [year, setYear] = useState(now.getUTCFullYear());
  const [data, setData] = useState<ReconData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [invoiceByPayment, setInvoiceByPayment] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/accounts/mpesa-reconciliation?month=${month}&year=${year}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to load reconciliation');
      setData(json as ReconData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const periodLabel = `${MONTHS[month - 1]} ${year}`;
  const canManage = Boolean(data?.canManagePayments);

  async function postAction(payload: Record<string, unknown>, key: string) {
    setActingId(key);
    setError(null);
    try {
      const res = await fetch('/api/accounts/mpesa-reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Update failed');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setActingId(null);
    }
  }

  return (
    <DashboardPage>
      <DashboardPageHeader
        icon={Smartphone}
        title="M-Pesa reconciliation"
        description="Match payroll B2C outflows and allocate unmatched M-Pesa receipts to invoices."
        actions={
          <div className="flex flex-shrink-0 flex-wrap items-center gap-2">
            <StrideSelect
              value={String(month)}
              onChange={(value) => setMonth(parseInt(value, 10))}
              ariaLabel="Month"
              options={MONTHS.map((label, i) => ({ value: String(i + 1), label }))}
            />
            <input
              type="number"
              min={2020}
              max={2100}
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value, 10) || year)}
              className="dash-auth-input w-28 rounded-lg px-3 py-2 text-sm"
              aria-label="Year"
            />
            <button type="button" onClick={() => void load()} disabled={loading} className="btn-secondary inline-flex items-center gap-2">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Refresh
            </button>
          </div>
        }
      />

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-[var(--dash-danger-border)] bg-[var(--dash-danger-bg)] p-3 text-sm text-[var(--dash-danger-fg)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="dashboard-panel flex items-center gap-2 p-8 text-sm text-[var(--dash-text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Loading reconciliation for {periodLabel}…
        </div>
      ) : data ? (
        <>
          <DashboardStatGrid columns={4} className="mb-6 gap-3 sm:gap-4">
            <DashboardMetricCard
              label="Disbursements"
              value={data.summary.disbursementCount}
              hint="Payroll M-Pesa lines"
              icon={Wallet}
              tone="primary"
            />
            <DashboardMetricCard
              label="M-Pesa receipts"
              value={data.summary.receiptCount}
              hint="Client payments"
              icon={Smartphone}
              tone="violet"
            />
            <DashboardMetricCard
              label="Matched refs"
              value={data.summary.matchedPairs}
              hint="Reference pairs linked"
              icon={CheckCircle2}
              tone="emerald"
            />
            <DashboardMetricCard
              label="Unreconciled"
              value={data.summary.unreconciledDisbursements}
              hint="Outflows without receipt match"
              icon={Link2}
              tone={data.summary.unreconciledDisbursements > 0 ? 'amber' : 'primary'}
            />
          </DashboardStatGrid>

          <div className="grid gap-6 lg:grid-cols-2">
            <DashboardTableCard>
              <DashboardTableMeta
                title="Payroll disbursements"
                description={`${data.disbursements.length} line${data.disbursements.length === 1 ? '' : 's'} in ${periodLabel}`}
              />
              {data.disbursements.length === 0 ? (
                <DashboardTableEmpty title="No disbursements" description="No M-Pesa payroll lines for this period." />
              ) : (
                <DashboardTableViewport minWidth={520}>
                  <DashboardTable>
                    <thead>
                      <tr>
                        <DashboardTableHead>Employee</DashboardTableHead>
                        <DashboardTableHead>Ref</DashboardTableHead>
                        <DashboardTableHead className="text-right">Amount</DashboardTableHead>
                        <DashboardTableHead>Match</DashboardTableHead>
                        {canManage ? <DashboardTableHead>Action</DashboardTableHead> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {data.disbursements.map((d) => (
                        <tr key={d.lineId}>
                          <DashboardTableCell>{d.employeeName}</DashboardTableCell>
                          <DashboardTableCell>
                            <span className="font-mono text-xs">{d.providerRef ?? '—'}</span>
                          </DashboardTableCell>
                          <DashboardTableCell numeric className="text-right">
                            {fmt(d.amount)}
                          </DashboardTableCell>
                          <DashboardTableCell>
                            {d.reconciled ? (
                              <span className="text-[var(--dash-success-fg)]">Reconciled</span>
                            ) : (
                              <span className="text-[var(--dash-text-muted)]">Open</span>
                            )}
                          </DashboardTableCell>
                          {canManage ? (
                            <DashboardTableCell>
                              <button
                                type="button"
                                disabled={actingId === d.lineId}
                                onClick={() =>
                                  void postAction(
                                    {
                                      action: 'mark-disbursement',
                                      lineId: d.lineId,
                                      reconciled: !d.reconciled,
                                    },
                                    d.lineId,
                                  )
                                }
                                className="btn-secondary text-xs"
                              >
                                {d.reconciled ? 'Unmark' : 'Mark reconciled'}
                              </button>
                            </DashboardTableCell>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </DashboardTable>
                </DashboardTableViewport>
              )}
            </DashboardTableCard>

            <DashboardTableCard>
              <DashboardTableMeta
                title="Client receipts"
                description={`${data.receipts.length} M-Pesa receipt${data.receipts.length === 1 ? '' : 's'}`}
              />
              {data.receipts.length === 0 ? (
                <DashboardTableEmpty title="No receipts" description="No client M-Pesa payments recorded this period." />
              ) : (
                <DashboardTableViewport minWidth={520}>
                  <DashboardTable>
                    <thead>
                      <tr>
                        <DashboardTableHead>Client</DashboardTableHead>
                        <DashboardTableHead>Ref</DashboardTableHead>
                        <DashboardTableHead className="text-right">Amount</DashboardTableHead>
                        <DashboardTableHead className="text-right">Unalloc.</DashboardTableHead>
                        {canManage ? <DashboardTableHead>Allocate</DashboardTableHead> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {data.receipts.map((r) => (
                        <tr key={r.paymentId}>
                          <DashboardTableCell>{r.clientName}</DashboardTableCell>
                          <DashboardTableCell>
                            <span className="font-mono text-xs">{r.reference ?? '—'}</span>
                          </DashboardTableCell>
                          <DashboardTableCell numeric className="text-right">
                            {fmt(r.amount)}
                          </DashboardTableCell>
                          <DashboardTableCell numeric className="text-right">
                            {fmt(r.unmatchedBalance)}
                          </DashboardTableCell>
                          {canManage ? (
                            <DashboardTableCell>
                              {r.unmatchedBalance > 0 ? (
                                <div className="flex min-w-[220px] items-center gap-2">
                                  <StrideSelect
                                    value={invoiceByPayment[r.paymentId] ?? ''}
                                    onChange={(value) =>
                                      setInvoiceByPayment((prev) => ({ ...prev, [r.paymentId]: value }))
                                    }
                                    ariaLabel="Invoice"
                                    options={[
                                      { value: '', label: 'Invoice…' },
                                      ...(data.openInvoices ?? [])
                                        .filter((inv) => !r.clientId || inv.clientId === r.clientId)
                                        .map((inv) => ({
                                          value: inv.invoiceId,
                                          label: `#${inv.invoiceNumber} · ${fmt(inv.balanceDue)}`,
                                        })),
                                    ]}
                                  />
                                  <button
                                    type="button"
                                    disabled={!invoiceByPayment[r.paymentId] || actingId === r.paymentId}
                                    onClick={() =>
                                      void postAction(
                                        {
                                          action: 'allocate',
                                          paymentId: r.paymentId,
                                          invoiceId: invoiceByPayment[r.paymentId],
                                        },
                                        r.paymentId,
                                      )
                                    }
                                    className="btn-primary text-xs"
                                  >
                                    Allocate
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[var(--dash-text-muted)]">Allocated</span>
                              )}
                            </DashboardTableCell>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </DashboardTable>
                </DashboardTableViewport>
              )}
            </DashboardTableCard>
          </div>
        </>
      ) : null}
    </DashboardPage>
  );
}
