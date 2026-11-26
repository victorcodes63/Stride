'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, ExternalLink } from 'lucide-react';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';
import { DashboardDrawer } from '@/components/dashboard/DashboardDrawer';

type Props = {
  pdfUrl: string;
  title?: string;
  className?: string;
};

/** PDF viewer in a pop-out sidebar — fetches with credentials (iframes are blocked by X-Frame-Options). */
export function InvoicePdfEmbed({ pdfUrl, title = 'Invoice PDF', className = '' }: Props) {
  const [open, setOpen] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setBlobUrl(null);

    fetch(pdfUrl, { credentials: 'include', signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            typeof data.error === 'string' ? data.error : `Failed to load PDF (${res.status})`,
          );
        }
        return res.blob();
      })
      .then((blob) => {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        setBlobUrl(url);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load PDF');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [open, pdfUrl]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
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
          blobUrl ? (
            <a
              href={blobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-primary-800 hover:bg-primary-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in new tab
            </a>
          ) : null
        }
      >
        <div className="relative flex min-h-0 flex-1 flex-col bg-[#525659]">
          {loading ? <PlatformContentLoader /> : null}
          {error ? (
            <div className="absolute inset-0 flex items-center justify-center bg-white p-4 text-center text-sm text-amber-800">
              {error}
            </div>
          ) : null}
          {blobUrl && !loading ? (
            <iframe
              src={`${blobUrl}#navpanes=0&view=FitH`}
              title={title}
              className="block h-full min-h-0 w-full flex-1 border-0 bg-neutral-800"
            />
          ) : null}
        </div>
      </DashboardDrawer>
    </>
  );
}
