/** Safe ASCII filename segment for invoice / credit-note PDFs. */
export function sanitizeDocumentFilenamePart(value: string): string {
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[''`´]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned || 'Client';
}

export function accountsInvoicePdfFilename(invoiceNumber: number, clientName: string): string {
  return `Invoice-${invoiceNumber}-${sanitizeDocumentFilenamePart(clientName)}.pdf`;
}

export function accountsCreditNotePdfFilename(
  creditNoteNumber: number,
  clientName: string,
): string {
  return `Credit-note-${creditNoteNumber}-${sanitizeDocumentFilenamePart(clientName)}.pdf`;
}

export function accountsPreviewPdfFilename(
  kind: 'invoice' | 'credit_note',
  clientName: string,
  documentNumber?: number,
): string {
  const prefix = kind === 'credit_note' ? 'Credit-note' : 'Invoice';
  const numberPart =
    typeof documentNumber === 'number' && documentNumber > 0 ? String(documentNumber) : 'preview';
  return `${prefix}-${numberPart}-${sanitizeDocumentFilenamePart(clientName)}.pdf`;
}

/** RFC 5987 Content-Disposition so Save As keeps the intended name. */
export function pdfContentDisposition(filename: string, inline: boolean): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function pdfResponseHeaders(filename: string, inline: boolean): Record<string, string> {
  return {
    'Content-Type': 'application/pdf',
    'Content-Disposition': pdfContentDisposition(filename, inline),
    'Cache-Control': 'private, no-store',
    'X-Frame-Options': 'SAMEORIGIN',
  };
}

/** Append a `.pdf` filename segment so Chrome Save As uses it instead of a blob UUID. */
export function accountsPdfFileUrl(basePdfUrl: string, filename: string): string {
  const qIndex = basePdfUrl.indexOf('?');
  const path = (qIndex >= 0 ? basePdfUrl.slice(0, qIndex) : basePdfUrl).replace(/\/$/, '');
  const query = qIndex >= 0 ? basePdfUrl.slice(qIndex) : '';
  if (/\.pdf$/i.test(path)) return `${path}${query}`;
  return `${path}/${encodeURIComponent(filename)}${query}`;
}
