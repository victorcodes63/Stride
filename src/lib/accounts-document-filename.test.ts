import { describe, expect, it } from 'vitest';
import {
  accountsCreditNotePdfFilename,
  accountsInvoicePdfFilename,
  accountsPdfFileUrl,
  accountsPreviewPdfFilename,
  pdfContentDisposition,
  sanitizeDocumentFilenamePart,
} from './accounts-document-filename';

describe('accounts-document-filename', () => {
  it('builds Invoice-{number}-{client}.pdf', () => {
    expect(accountsInvoicePdfFilename(1055, 'Eagle HR Consultants')).toBe(
      'Invoice-1055-Eagle-HR-Consultants.pdf',
    );
  });

  it('strips punctuation and accents from the client segment', () => {
    expect(sanitizeDocumentFilenamePart("O'Reilly & Co.")).toBe('OReilly-Co');
    expect(sanitizeDocumentFilenamePart('Société Générale')).toBe('Societe-Generale');
  });

  it('falls back when the client name is empty', () => {
    expect(accountsInvoicePdfFilename(1, '   ')).toBe('Invoice-1-Client.pdf');
  });

  it('names credit notes and drafts the same way', () => {
    expect(accountsCreditNotePdfFilename(12, 'Eagle HR Consultants')).toBe(
      'Credit-note-12-Eagle-HR-Consultants.pdf',
    );
    expect(accountsPreviewPdfFilename('invoice', 'Eagle HR Consultants', 1056)).toBe(
      'Invoice-1056-Eagle-HR-Consultants.pdf',
    );
    expect(accountsPreviewPdfFilename('credit_note', 'Eagle HR Consultants')).toBe(
      'Credit-note-preview-Eagle-HR-Consultants.pdf',
    );
  });

  it('appends the filename to the PDF API path for Chrome Save As', () => {
    expect(
      accountsPdfFileUrl(
        '/api/accounts/invoices/abc/pdf?disposition=inline',
        'Invoice-1055-Eagle-HR-Consultants.pdf',
      ),
    ).toBe(
      '/api/accounts/invoices/abc/pdf/Invoice-1055-Eagle-HR-Consultants.pdf?disposition=inline',
    );
  });

  it('emits RFC 5987 Content-Disposition', () => {
    const header = pdfContentDisposition('Invoice-1055-Eagle-HR-Consultants.pdf', false);
    expect(header).toContain('attachment; filename="Invoice-1055-Eagle-HR-Consultants.pdf"');
    expect(header).toContain("filename*=UTF-8''Invoice-1055-Eagle-HR-Consultants.pdf");
  });
});
