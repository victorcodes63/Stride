import { NextRequest, NextResponse } from 'next/server';
import { withAccountsTenant } from '@/lib/accounts-tenant-api';
import { computeInvoiceVatFromLines } from '@/lib/accounts-invoice-totals';
import { generateAccountsInvoicePdf, toAccountsInvoicePdfLine } from '@/lib/accounts-invoice-pdf';
import { parseInvoiceLineInput, type ParsedInvoiceLine } from '@/lib/accounts-invoice-line-draft';
import { reportApiError } from '@/lib/monitoring';
import { resolvePaymentDetails } from '@/lib/payment-accounts';
import { resolveInvoicePdfBrandingFromTx } from '@/lib/invoice-setup';

export const dynamic = 'force-dynamic';

type PreviewLine = {
  item?: string;
  description?: string | null;
  amountExVat?: number | string;
  quantity?: number | string;
  unit?: string | null;
  unitPriceExVat?: number | string | null;
};

export async function POST(request: NextRequest) {
  return withAccountsTenant(request, async (ctx) => {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
    if (!clientName) {
      return NextResponse.json({ error: 'Client name is required for preview.' }, { status: 400 });
    }

    const issueDate =
      typeof body.issueDate === 'string' && body.issueDate.trim()
        ? body.issueDate.trim()
        : new Date().toISOString().slice(0, 10);
    const dueDate =
      typeof body.dueDate === 'string' && body.dueDate.trim() ? body.dueDate.trim() : null;
    const currency =
      typeof body.currency === 'string' && body.currency.trim() ? body.currency.trim() : 'KES';
    const vatRateBps =
      typeof body.vatRateBps === 'number' && Number.isFinite(body.vatRateBps)
        ? Math.round(body.vatRateBps)
        : 1600;
    const notes = typeof body.notes === 'string' ? body.notes.trim() || null : null;
    const paymentAccountId =
      typeof body.paymentAccountId === 'string' ? body.paymentAccountId.trim() : '';
    const kind = body.kind === 'credit_note' ? 'credit_note' : 'invoice';
    const previewNumber =
      typeof body.previewInvoiceNumber === 'number' && body.previewInvoiceNumber > 0
        ? Math.round(body.previewInvoiceNumber)
        : 1;
    const originalInvoiceNumber =
      typeof body.originalInvoiceNumber === 'number' && body.originalInvoiceNumber > 0
        ? Math.round(body.originalInvoiceNumber)
        : null;

    const rawLines = Array.isArray(body.lines) ? (body.lines as PreviewLine[]) : [];
    const parsedLines = rawLines
      .map((line) => parseInvoiceLineInput(line))
      .filter((parsed): parsed is { ok: true; line: ParsedInvoiceLine } => parsed.ok);
    const amountLines = parsedLines.map((parsed, index) =>
      toAccountsInvoicePdfLine(
        {
          item: parsed.line.item,
          description: parsed.line.description,
          amountExVat: parsed.line.amountExVat,
          quantity: parsed.line.quantity,
          unit: parsed.line.unit,
          unitPriceExVat: parsed.line.unitPriceExVat,
        },
        index + 1,
      ),
    );

    if (amountLines.length < 1) {
      return NextResponse.json(
        { error: 'Add at least one line with a description and positive amount.' },
        { status: 400 },
      );
    }

    try {
      const { subtotalExVat, vatAmount, totalIncVat } = computeInvoiceVatFromLines(
        amountLines.map((l) => ({ amountExVat: Number(l.amountExVat) })),
        vatRateBps,
      );

      const result = await ctx.run(async (tx) => {
        const paymentDetails = await resolvePaymentDetails(tx, {
          paymentAccountId: paymentAccountId || null,
          paymentBank: null,
        });
        const branding = await resolveInvoicePdfBrandingFromTx(tx, ctx.organizationId);
        const pdfBytes = await generateAccountsInvoicePdf({
          kind,
          documentNumber: previewNumber,
          ...(kind === 'credit_note' && originalInvoiceNumber != null
            ? { originalInvoiceNumber }
            : {}),
          clientName,
          issueDate,
          dueDate: kind === 'credit_note' ? null : dueDate,
          currency,
          vatRateBps,
          status: 'draft',
          notes,
          subtotalExVat,
          vatAmount,
          totalIncVat,
          lines: amountLines,
          paymentDetails,
          branding,
        });
        return pdfBytes;
      });

      const filename =
        kind === 'credit_note' ? 'Credit-note-preview.pdf' : 'Invoice-preview.pdf';
      return new NextResponse(Buffer.from(result), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${filename}"`,
          'Cache-Control': 'private, no-store',
        },
      });
    } catch (error) {
      await reportApiError({
        route: 'POST /api/accounts/invoices/preview-pdf',
        message: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json({ error: 'Failed to generate preview PDF.' }, { status: 500 });
    }
  });
}
