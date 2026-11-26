'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Eye, ExternalLink } from 'lucide-react';
import type { InvoiceLineDraft } from '@/lib/accounts-invoice-line-draft';
import { invoiceLineDraftsToPayload } from '@/lib/accounts-invoice-line-draft';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';
import { DashboardDrawer } from '@/components/dashboard/DashboardDrawer';
import { accountsPreviewPdfFilename } from '@/lib/accounts-document-filename';

export type AccountsDocumentPreviewKind = 'invoice' | 'credit_note';

type PreviewInput = {
  kind?: AccountsDocumentPreviewKind;
  clientName: string;
  currency: string;
  issueDate: string;
  dueDate?: string;
  vatRateBps: number;
  paymentAccountId: string;
  notes: string;
  lines: InvoiceLineDraft[];
  previewInvoiceNumber?: number;
  originalInvoiceNumber?: number;
};

type Props = {
  draft: PreviewInput | null;
  className?: string;
};

export function InvoiceDraftPdfPreview({ draft, className = '' }: Props) {
  const kind: AccountsDocumentPreviewKind = draft?.kind === 'credit_note' ? 'credit_note' : 'invoice';
  const isCredit = kind === 'credit_note';
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const canPreview = Boolean(
    draft?.clientName?.trim() && invoiceLineDraftsToPayload(draft.lines).length > 0,
  );

  useEffect(() => {
    if (!open) return;

    if (!draft?.clientName?.trim()) {
      setError(null);
      setLoading(false);
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setPdfUrl(null);
      return;
    }

    const payloadLines = invoiceLineDraftsToPayload(draft.lines);
    if (payloadLines.length < 1) {
      setError(null);
      setLoading(false);
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setPdfUrl(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetch('/api/accounts/invoices/preview-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({
          kind,
          clientName: draft.clientName,
          currency: draft.currency,
          issueDate: draft.issueDate,
          dueDate: isCredit ? null : draft.dueDate,
          vatRateBps: draft.vatRateBps,
          paymentAccountId: draft.paymentAccountId,
          notes: draft.notes.trim() || null,
          previewInvoiceNumber: draft.previewInvoiceNumber,
          originalInvoiceNumber: draft.originalInvoiceNumber,
          lines: payloadLines,
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || `Preview failed (${res.status})`);
          }
          return res.blob();
        })
        .then((blob) => {
          if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
          const filename = accountsPreviewPdfFilename(
            kind,
            draft.clientName,
            draft.previewInvoiceNumber,
          );
          const file = new File([blob], filename, { type: 'application/pdf' });
          const url = URL.createObjectURL(file);
          objectUrlRef.current = url;
          setPdfUrl(url);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setError(err instanceof Error ? err.message : 'Preview failed');
          setPdfUrl(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 450);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, draft, isCredit, kind]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const title = isCredit ? 'Credit note preview' : 'Invoice preview';
  const description = isCredit
    ? 'Matches the generated credit note — updates as you edit.'
    : 'Matches the generated invoice — updates as you edit.';
  const downloadName = draft
    ? accountsPreviewPdfFilename(kind, draft.clientName, draft.previewInvoiceNumber)
    : undefined;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`btn-secondary inline-flex items-center gap-2 ${className}`.trim()}
      >
        <Eye className="h-4 w-4" strokeWidth={1.75} />
        Preview PDF
      </button>

      <DashboardDrawer
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        icon={<Eye className="h-5 w-5" strokeWidth={1.75} />}
        width="xl"
        padded={false}
        headerAside={
          pdfUrl ? (
            <span className="inline-flex items-center gap-1">
              {downloadName ? (
                <a
                  href={pdfUrl}
                  download={downloadName}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-primary-800 hover:bg-primary-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              ) : null}
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-primary-800 hover:bg-primary-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in new tab
              </a>
            </span>
          ) : null
        }
      >
        <div className="relative flex min-h-0 flex-1 flex-col bg-[#525659]">
          {loading ? <PlatformContentLoader /> : null}
          {!canPreview && !loading ? (
            <div className="absolute inset-0 flex items-center justify-center bg-white p-6 text-center text-sm text-neutral-500">
              {isCredit
                ? 'Add at least one line with a description and amount to preview the credit note PDF.'
                : 'Select a billing client and add at least one line with a description and amount to preview the PDF.'}
            </div>
          ) : null}
          {error ? (
            <div className="absolute inset-x-4 top-4 z-10 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {error}
            </div>
          ) : null}
          {pdfUrl && canPreview ? (
            <iframe
              src={`${pdfUrl}#navpanes=0&view=FitH`}
              title={isCredit ? 'Credit note draft preview' : 'Invoice draft preview'}
              className="block h-full min-h-0 w-full flex-1 border-0 bg-neutral-800"
            />
          ) : null}
        </div>
      </DashboardDrawer>
    </>
  );
}
