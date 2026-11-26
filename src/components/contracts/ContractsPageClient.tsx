'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileSignature,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { DashboardAsyncState } from '@/components/dashboard/DashboardAsyncState';
import {
  DashboardTable,
  DashboardTableCard,
  DashboardTableEmpty,
  DashboardTableSearchInput,
  DashboardTableToolbar,
  DashboardTableViewport,
} from '@/components/dashboard/DashboardDataTable';
import { DashboardModal } from '@/components/dashboard/DashboardModal';
import { DashboardDrawer } from '@/components/dashboard/DashboardDrawer';
import { DashboardPagination } from '@/components/dashboard/DashboardPagination';
import { ExportButton } from '@/components/dashboard/ExportButton';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardStatCard, DashboardStatGrid } from '@/components/dashboard/DashboardStatGrid';
import { StrideSelect } from '@/components/ui/stride-select';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/toast';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

type ContractStatus = 'active' | 'expiring' | 'expired';
type ContractType = 'employee' | 'consultant';
type SortKey = 'expiry' | 'party' | 'status';
type SortDir = 'asc' | 'desc';

type ContractRecord = {
  id: string;
  title: string | null;
  reference: string | null;
  contractType: ContractType;
  startDate: string | null;
  endDate: string;
  status: ContractStatus;
  remindersDisabled: boolean;
  managers: Array<{ id: string; name: string; email: string }>;
};

type AttachmentItem = {
  name: string;
  originalName: string;
  size: number;
  uploadedAt: string;
  url: string;
};

type StaffUser = { id: string; name: string; email: string };

type ListResponse = {
  contracts: ContractRecord[];
  total: number;
  page: number;
  pageSize: number;
};

const PAGE_SIZE = 25;

const STATUSES: { value: ContractStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'expiring', label: 'Expiring soon' },
  { value: 'expired', label: 'Expired' },
];

const TYPES: { value: ContractType; label: string }[] = [
  { value: 'employee', label: 'Employee' },
  { value: 'consultant', label: 'Consultant' },
];

const emptyForm = {
  contractType: 'employee' as ContractType,
  partyName: '',
  reference: '',
  startDate: '',
  endDate: '',
  remindersDisabled: false,
  managerIds: [] as string[],
};

type FormState = typeof emptyForm;

const API_SORT: Record<SortKey, 'endDate' | 'title' | 'type'> = {
  expiry: 'endDate',
  party: 'title',
  status: 'endDate',
};

function addMonths(isoDate: string, months: number) {
  const d = new Date(`${isoDate}T12:00:00`);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d.toISOString().slice(0, 10);
}

function stripPrefix(reference: string | null) {
  if (!reference) return '';
  return reference.replace(/^(EMP|CONS)-/i, '');
}

function badgeStyle(status: string) {
  if (status === 'expired') return 'bg-red-100 text-red-700 border-red-200';
  if (status === 'expiring') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-emerald-100 text-emerald-700 border-emerald-200';
}

function StatusBadge({ status }: { status: ContractStatus }) {
  const label = STATUSES.find((s) => s.value === status)?.label ?? status;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${badgeStyle(status)}`}>
      {status === 'expired' ? (
        <ShieldAlert className="h-3 w-3" />
      ) : status === 'expiring' ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <FileSignature className="h-3 w-3" />
      )}
      {label}
    </span>
  );
}

export default function ContractsPageClient() {
  return (
    <Suspense fallback={<PlatformContentLoader />}>
      <ContractsPageContent />
    </Suspense>
  );
}

function ContractsPageContent() {
  const searchParams = useSearchParams();
  const idFromUrl = searchParams.get('id') || '';
  const statusFromUrl = searchParams.get('status') || '';

  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [managers, setManagers] = useState<StaffUser[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, expiring: 0, expired: 0 });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(statusFromUrl);
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'expiry', dir: 'asc' });

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<ContractRecord | null>(null);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<ContractRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [renewTarget, setRenewTarget] = useState<ContractRecord | null>(null);
  const [renewEndDate, setRenewEndDate] = useState('');
  const [renewing, setRenewing] = useState(false);

  useEffect(() => {
    if (statusFromUrl) setStatusFilter(statusFromUrl);
  }, [statusFromUrl]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, typeFilter, sort.key, sort.dir]);

  const listUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    params.set('sort', API_SORT[sort.key]);
    params.set('dir', sort.dir);
    if (search) params.set('q', search);
    if (statusFilter) params.set('status', statusFilter);
    if (typeFilter) params.set('type', typeFilter);
    return `/api/people/contracts?${params.toString()}`;
  }, [page, sort.key, sort.dir, search, statusFilter, typeFilter]);

  const exportBase = useMemo(() => {
    const params = new URLSearchParams();
    params.set('sort', API_SORT[sort.key]);
    params.set('dir', sort.dir);
    if (search) params.set('q', search);
    if (statusFilter) params.set('status', statusFilter);
    if (typeFilter) params.set('type', typeFilter);
    return params.toString();
  }, [sort.key, sort.dir, search, statusFilter, typeFilter]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(listUrl, { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as Partial<ListResponse> & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to load contracts');
      setContracts(Array.isArray(data.contracts) ? data.contracts : []);
      setTotal(typeof data.total === 'number' ? data.total : 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load contracts');
    } finally {
      setLoading(false);
    }
  }, [listUrl]);

  const loadMeta = useCallback(async () => {
    const countUrl = (status?: string) =>
      `/api/people/contracts?pageSize=1&page=1${status ? `&status=${status}` : ''}`;
    try {
      const [managersRes, totalRes, activeRes, expiringRes, expiredRes] = await Promise.all([
        fetch('/api/users?contractManagerPicker=1', { cache: 'no-store' }),
        fetch(countUrl(), { cache: 'no-store' }),
        fetch(countUrl('active'), { cache: 'no-store' }),
        fetch(countUrl('expiring'), { cache: 'no-store' }),
        fetch(countUrl('expired'), { cache: 'no-store' }),
      ]);
      const managersData = await managersRes.json().catch(() => []);
      if (managersRes.ok) {
        setManagers(
          Array.isArray(managersData)
            ? managersData.map((u: StaffUser) => ({ id: u.id, name: u.name, email: u.email }))
            : [],
        );
      }
      const readTotal = async (r: Response) => {
        const d = (await r.json().catch(() => ({}))) as { total?: number };
        return typeof d.total === 'number' ? d.total : 0;
      };
      setStats({
        total: await readTotal(totalRes),
        active: await readTotal(activeRes),
        expiring: await readTotal(expiringRes),
        expired: await readTotal(expiredRes),
      });
    } catch {
      // Stats/managers are supplementary.
    }
  }, []);

  const loadAttachments = useCallback(async (contractId: string) => {
    const res = await fetch(`/api/people/contracts/${contractId}/attachments`, { cache: 'no-store' });
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data.error || 'Failed to load attachments');
    setAttachments(Array.isArray(data) ? data : []);
  }, []);

  const openDetail = useCallback(
    async (record: ContractRecord) => {
      setDetail(record);
      try {
        await loadAttachments(record.id);
      } catch {
        setAttachments([]);
      }
    },
    [loadAttachments],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (!idFromUrl) return;
    const match = contracts.find((c) => c.id === idFromUrl);
    if (match) void openDetail(match);
  }, [idFromUrl, contracts, openDetail]);

  const listStatus = useMemo(() => {
    if (loading && contracts.length === 0) return 'loading' as const;
    if (error && contracts.length === 0) return 'error' as const;
    if (contracts.length === 0) return 'empty' as const;
    return 'success' as const;
  }, [contracts.length, error, loading]);

  const toggleSort = (key: SortKey) => {
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (record: ContractRecord) => {
    setEditingId(record.id);
    setForm({
      contractType: record.contractType,
      partyName: record.title ?? '',
      reference: stripPrefix(record.reference),
      startDate: record.startDate ?? '',
      endDate: record.endDate,
      remindersDisabled: record.remindersDisabled,
      managerIds: record.managers.map((m) => m.id),
    });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.partyName.trim() || !form.endDate) {
      toast.error('Party name and end date are required.');
      return;
    }
    const payload = {
      contractType: form.contractType,
      partyName: form.partyName.trim(),
      title: form.partyName.trim(),
      reference: form.reference.trim(),
      startDate: form.startDate || null,
      endDate: form.endDate,
      remindersDisabled: form.remindersDisabled,
      managerIds: form.managerIds,
    };
    setSaving(true);
    try {
      const res = await fetch(editingId ? `/api/people/contracts/${editingId}` : '/api/people/contracts', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save contract');
      toast.success(editingId ? 'Contract updated' : 'Contract added');
      setFormOpen(false);
      if (editingId) {
        const refreshed = await fetch(`/api/people/contracts/${editingId}`, { cache: 'no-store' });
        const next = (await refreshed.json().catch(() => null)) as ContractRecord | null;
        if (refreshed.ok && next?.id) setDetail(next);
      }
      await Promise.all([loadList(), loadMeta()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save contract');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/people/contracts/${deleteTarget.id}`, { method: 'DELETE', cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete contract');
      toast.success('Contract deleted');
      if (detail?.id === deleteTarget.id) setDetail(null);
      setDeleteTarget(null);
      await Promise.all([loadList(), loadMeta()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete contract');
    } finally {
      setDeleting(false);
    }
  };

  const handleRenew = async () => {
    if (!renewTarget || !renewEndDate) return;
    setRenewing(true);
    try {
      const start = new Date(`${renewTarget.endDate}T12:00:00`);
      start.setDate(start.getDate() + 1);
      const res = await fetch(`/api/people/contracts/${renewTarget.id}/renew`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newStartDate: start.toISOString().slice(0, 10),
          newEndDate: renewEndDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to renew contract');
      toast.success('Contract renewed');
      setRenewTarget(null);
      await Promise.all([loadList(), loadMeta()]);
      if (data.id) {
        const refreshed = await fetch(`/api/people/contracts/${data.id}`, { cache: 'no-store' });
        const next = (await refreshed.json().catch(() => null)) as ContractRecord | null;
        if (refreshed.ok && next?.id) await openDetail(next);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to renew contract');
    } finally {
      setRenewing(false);
    }
  };

  const uploadDocument = async (record: ContractRecord, file: File) => {
    if (file.type !== 'application/pdf') {
      toast.error('Only PDF files are allowed.');
      return;
    }
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/people/contracts/${record.id}/attachments`, {
        method: 'POST',
        body: fd,
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to upload document');
      toast.success('Document uploaded');
      await loadAttachments(record.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to upload document');
    } finally {
      setUploadingDoc(false);
    }
  };

  const removeDocument = async (record: ContractRecord, attachment: AttachmentItem) => {
    setUploadingDoc(true);
    try {
      const res = await fetch(
        `/api/people/contracts/${record.id}/attachments?name=${encodeURIComponent(attachment.name)}`,
        { method: 'DELETE', cache: 'no-store' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to remove document');
      toast.success('Document removed');
      await loadAttachments(record.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to remove document');
    } finally {
      setUploadingDoc(false);
    }
  };

  return (
    <DashboardPage>
      <DashboardPageHeader
        title="Contracts"
        icon={FileSignature}
        description="Track employee and consultant contracts, renewals, and expiry reminders."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportButton
              options={[
                { format: 'csv', label: 'Export CSV', href: `/api/people/contracts/export?format=csv&${exportBase}` },
                { format: 'xlsx', label: 'Export Excel', href: `/api/people/contracts/export?format=xlsx&${exportBase}` },
                { format: 'pdf', label: 'Export PDF', href: `/api/people/contracts/export?format=pdf&${exportBase}` },
              ]}
            />
            <button type="button" onClick={openCreate} className="btn-primary inline-flex shrink-0 items-center gap-2">
              <Plus className="h-4 w-4" />
              Add contract
            </button>
          </div>
        }
      />

      <DashboardStatGrid>
        <DashboardStatCard label="Total" value={stats.total} tone="primary" />
        <DashboardStatCard label="Active" value={stats.active} tone="success" />
        <DashboardStatCard
          label="Expiring soon"
          value={stats.expiring}
          tone="warning"
          warn={stats.expiring > 0}
        />
        <DashboardStatCard label="Expired" value={stats.expired} tone="violet" warn={stats.expired > 0} />
      </DashboardStatGrid>

      <DashboardTableCard>
        <DashboardTableToolbar label={null}>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <DashboardTableSearchInput
                value={searchInput}
                onChange={setSearchInput}
                placeholder="Search party, reference or manager…"
              />
            </div>
            <StrideSelect
              value={typeFilter}
              onChange={setTypeFilter}
              options={[{ value: '', label: 'All types' }, ...TYPES.map((opt) => ({ value: opt.value, label: opt.label }))]}
              ariaLabel="Filter by type"
            />
            <StrideSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: '', label: 'All statuses' },
                ...STATUSES.map((opt) => ({ value: opt.value, label: opt.label })),
              ]}
              ariaLabel="Filter by status"
            />
          </div>
        </DashboardTableToolbar>

        <DashboardAsyncState
          status={listStatus}
          error={contracts.length === 0 ? error : null}
          onRetry={() => void loadList()}
          empty={
            <DashboardTableEmpty
              icon={<FileSignature className="h-8 w-8 text-neutral-300" aria-hidden />}
              title="No contracts found"
              description="No contracts match the current filters."
            />
          }
        >
          <DashboardTableViewport minWidth={980}>
            <DashboardTable>
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500">
                  <SortHeader label="Party" sortKey="party" sort={sort} onSort={toggleSort} />
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2">Managers</th>
                  <th className="px-3 py-2 col-center">Start</th>
                  <SortHeader label="Expiry" sortKey="expiry" sort={sort} onSort={toggleSort} className="col-center" />
                  <SortHeader label="Status" sortKey="status" sort={sort} onSort={toggleSort} className="col-center" />
                  <th className="px-3 py-2 col-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {contracts.map((item) => (
                  <tr
                    key={item.id}
                    className="cursor-pointer hover:bg-neutral-50/60"
                    onClick={() => void openDetail(item)}
                  >
                    <td className="px-3 py-2">
                      <div className="font-medium text-neutral-800">{item.title || '—'}</div>
                      <div className="text-xs text-neutral-500">
                        {item.contractType === 'consultant' ? 'Consultant' : 'Employee'}
                        {item.remindersDisabled ? ' · reminders off' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5 font-medium text-neutral-800">
                        {item.reference || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-neutral-600">
                      {item.managers.length ? item.managers.map((m) => m.name).join(', ') : '—'}
                    </td>
                    <td className="px-3 py-2 col-center tabular-nums">{item.startDate ?? '—'}</td>
                    <td className="px-3 py-2 col-center tabular-nums">{item.endDate}</td>
                    <td className="px-3 py-2 col-center">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-3 py-2 col-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => openEdit(item)}
                        className="mr-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DashboardTable>
          </DashboardTableViewport>
        </DashboardAsyncState>

        {total > 0 ? (
          <DashboardPagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={setPage}
            itemLabel="contracts"
          />
        ) : null}
      </DashboardTableCard>

      <DashboardModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit contract' : 'Add contract'}
        icon={<FileSignature className="h-5 w-5" />}
        size="lg"
        dismissible={!saving}
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submitForm()}
              disabled={saving}
              className="btn-primary inline-flex items-center gap-2"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editingId ? 'Save changes' : 'Add contract'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-neutral-600">Type</span>
            <StrideSelect
              value={form.contractType}
              onChange={(value) => setForm((f) => ({ ...f, contractType: value as ContractType }))}
              options={TYPES.map((opt) => ({
                value: opt.value,
                label: opt.value === 'consultant' ? 'Consultant contract' : 'Employee contract',
              }))}
              ariaLabel="Contract type"
              className="mt-1 w-full"
            />
          </label>
          <TextField
            label="Party name *"
            value={form.partyName}
            onChange={(v) => setForm((f) => ({ ...f, partyName: v }))}
          />
          <TextField
            label="Reference"
            value={form.reference}
            onChange={(v) => setForm((f) => ({ ...f, reference: v }))}
          />
          <TextField
            label="Start date"
            type="date"
            value={form.startDate}
            onChange={(v) => setForm((f) => ({ ...f, startDate: v }))}
          />
          <TextField
            label="End date *"
            type="date"
            value={form.endDate}
            onChange={(v) => setForm((f) => ({ ...f, endDate: v }))}
          />
          {managers.length ? (
            <div className="sm:col-span-2">
              <p className="text-xs font-medium text-neutral-600">Contract managers</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {managers.map((m) => {
                  const checked = form.managerIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs text-neutral-700"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            managerIds: e.target.checked
                              ? [...f.managerIds, m.id]
                              : f.managerIds.filter((id) => id !== m.id),
                          }))
                        }
                      />
                      {m.name}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
          <label className="inline-flex items-center gap-2 text-sm text-neutral-700 sm:col-span-2">
            <input
              type="checkbox"
              checked={form.remindersDisabled}
              onChange={(e) => setForm((f) => ({ ...f, remindersDisabled: e.target.checked }))}
            />
            Disable expiry reminders
          </label>
        </div>
      </DashboardModal>

      <DashboardDrawer
        open={detail !== null}
        onClose={() => setDetail(null)}
        eyebrow={detail ? (detail.contractType === 'consultant' ? 'Consultant' : 'Employee') : undefined}
        title={detail?.title ?? 'Contract'}
        icon={<FileSignature className="h-5 w-5" />}
        headerAside={detail ? <StatusBadge status={detail.status} /> : undefined}
        width="lg"
        footer={
          detail ? (
            <>
              <button
                type="button"
                onClick={() => setDeleteTarget(detail)}
                className="btn-secondary inline-flex items-center gap-2 text-red-700"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
              <button type="button" onClick={() => openEdit(detail)} className="btn-primary inline-flex items-center gap-2">
                <Pencil className="h-4 w-4" />
                Edit
              </button>
            </>
          ) : undefined
        }
      >
        {detail ? (
          <div className="space-y-5">
            <section className="rounded-lg border border-neutral-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-800">
                  <RefreshCw className="h-4 w-4 text-neutral-400" />
                  Renewal
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRenewTarget(detail);
                    setRenewEndDate(addMonths(detail.endDate, 12));
                  }}
                  className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Renew
                </button>
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                Creates a new contract starting the day after {detail.endDate}, carrying over managers.
              </p>
            </section>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <DetailRow label="Party" value={detail.title ?? '—'} />
              <DetailRow label="Type" value={detail.contractType === 'consultant' ? 'Consultant' : 'Employee'} />
              <DetailRow label="Reference" value={detail.reference ?? '—'} />
              <DetailRow label="Reminders" value={detail.remindersDisabled ? 'Disabled' : 'Enabled'} />
              <DetailRow label="Start date" value={detail.startDate ?? '—'} />
              <DetailRow label="Expiry date" value={detail.endDate} />
              <DetailRow
                className="col-span-2"
                label="Managers"
                value={detail.managers.length ? detail.managers.map((m) => m.name).join(', ') : '—'}
              />
            </dl>

            <section className="rounded-lg border border-neutral-200 p-3">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-neutral-800">
                <FileText className="h-4 w-4" />
                Supporting document
              </div>
              {attachments.length > 0 ? (
                <div className="space-y-2">
                  {attachments.map((file) => (
                    <div key={file.name} className="flex flex-wrap items-center gap-2">
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary inline-flex items-center gap-2 text-sm"
                      >
                        <Download className="h-4 w-4" />
                        {file.originalName}
                      </a>
                      <button
                        type="button"
                        disabled={uploadingDoc}
                        onClick={() => void removeDocument(detail, file)}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        <Trash2 className="h-4 w-4" />
                        Remove
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={uploadingDoc}
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary inline-flex items-center gap-2 text-sm"
                  >
                    {uploadingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Upload another PDF
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingDoc}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-secondary inline-flex items-center gap-2 text-sm"
                >
                  {uploadingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Upload PDF
                </button>
              )}
              <p className="mt-2 text-xs text-neutral-500">PDF only, up to 10MB.</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && detail) void uploadDocument(detail, file);
                  e.target.value = '';
                }}
              />
            </section>
          </div>
        ) : null}
      </DashboardDrawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this contract?"
        description={
          deleteTarget
            ? `${deleteTarget.title || 'This contract'} will be permanently removed.`
            : undefined
        }
        tone="danger"
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={renewTarget !== null}
        title="Renew contract"
        tone="default"
        confirmLabel="Renew"
        loading={renewing}
        onCancel={() => (renewing ? undefined : setRenewTarget(null))}
        onConfirm={handleRenew}
        description={
          <div className="space-y-3">
            <p>
              Creates a new contract for{' '}
              <span className="font-medium text-neutral-800">{renewTarget?.title || 'this party'}</span> starting
              the day after the current one ends.
            </p>
            <label className="block">
              <span className="text-xs font-medium text-neutral-600">New end date</span>
              <input
                type="date"
                value={renewEndDate}
                onChange={(e) => setRenewEndDate(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm"
              />
            </label>
          </div>
        }
      />
    </DashboardPage>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  return (
    <th className={`px-3 py-2 ${className ?? ''}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-neutral-800"
      >
        {label}
        {active ? (
          sort.dir === 'asc' ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </th>
  );
}

function DetailRow({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500">{label}</dt>
      <dd className="mt-0.5 text-neutral-800">{value}</dd>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  type = 'text',
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  className?: string;
}) {
  return (
    <label className={`block ${className ?? ''}`}>
      <span className="text-xs font-medium text-neutral-600">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm"
      />
    </label>
  );
}
