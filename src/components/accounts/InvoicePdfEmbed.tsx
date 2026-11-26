'use client';

import { useMemo, useState } from 'react';
import { Download, Eye, ExternalLink } from 'lucide-react';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';
import { DashboardDrawer } from '@/components/dashboard/DashboardDrawer';
import { accountsPdfFileUrl } from '@/lib/accounts-document-filename';

type Props = {
  pdfUrl: string;
  downloadName?: string;
  title?: string;
  className?: string;
};

function attachmentHref(url: string): string {
  const qIndex = url.indexOf('?');
  if (qIndex < 0) return url;
  const params = new URLSearchParams(url.slice(qIndex + 1));
  params.delete('disposition');
  const qs = params.toString();
  return qs ? `${url.slice(0, qIndex)}?${qs}` : url.slice(0, qIndex);
}

/** PDF viewer in a pop-out sidebar. Named same-origin PDF URLs can be framed. */
export function InvoicePdfEmbed({
  pdfUrl,
  downloadName,
  title = 'Invoice PDF',
  className = '',
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const framedUrl = useMemo(
    () => (downloadName ? accountsPdfFileUrl(pdfUrl, downloadName) : pdfUrl),
    [pdfUrl, downloadName],
  );
  const downloadHref = useMemo(() => attachmentHref(framedUrl), [framedUrl]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setLoading(true);
          setOpen(true);
        }}
        className={`inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 ${className}`.trim()}
      >
        <Eye className="h-4 w-4" />
        Preview PDF
      </button>

      <DashboardDrawer
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description="Generated PDF — matches download and print."
        icon={<Eye className="h-5 w-5" strokeWidth={1.75} />}
        width="xl"
        padded={false}
        headerAside={
          <span className="inline-flex items-center gap-1">
            {downloadName ? (
              <a
                href={downloadHref}
                download={downloadName}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-primary-800 hover:bg-primary-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            ) : null}
            <a
              href={framedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-primary-800 hover:bg-primary-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in new tab
            </a>
          </span>
        }
      >
        <div className="relative flex min-h-0 flex-1 flex-col bg-[#525659]">
          {open && loading ? <PlatformContentLoader /> : null}
          {open ? (
            <iframe
              src={`${framedUrl}#navpanes=0&view=FitH`}
              title={title}
              onLoad={() => setLoading(false)}
              className="block h-full min-h-0 w-full flex-1 border-0 bg-neutral-800"
            />
          ) : null}
        </div>
      </DashboardDrawer>
    </>
  );
}
