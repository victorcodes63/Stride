import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateLetterheadInvoicePdf } from '@/lib/accounts-invoice-pdf-letterhead';
import { embedStrideSansFonts } from '@/lib/pdf-stride-fonts';

const sampleInvoice = {
  documentNumber: 1,
  clientName: 'Coastal Fresh Produce Co',
  issueDate: '2026-11-26',
  dueDate: '2026-12-26',
  currency: 'KES',
  vatRateBps: 1600,
  status: 'DRAFT',
  notes: 'Being recruitment of',
  subtotalExVat: 1_000_000,
  vatAmount: 160_000,
  totalIncVat: 1_160_000,
  lines: [
    {
      lineNo: 1,
      item: 'Deputy Director',
      description: null,
      amountExVat: '1000000',
      quantity: 1,
      unit: 'lot',
      unitPriceExVat: 1_000_000,
    },
  ],
  paymentDetails: {
    purposeTitle: 'Consultancy & other fees',
    accountName: 'Stride Limited',
    bank: 'Equity Bank',
    accountNumber: '1400284455199',
    bankCode: '068',
    branchCode: '140',
    swiftCode: 'EQBLKENYA',
  },
} as const;

describe('embedStrideSansFonts', () => {
  it('embeds Plus Jakarta Sans into a PDF', async () => {
    const doc = await PDFDocument.create();
    const fonts = await embedStrideSansFonts(doc);
    expect(fonts.source).toBe('jakarta');
    expect(fonts.sans.name).toMatch(/Jakarta/i);
    expect(fonts.sansBold.name).toMatch(/Jakarta/i);
    expect(fonts.sansItalic.name).toMatch(/Jakarta/i);
  });
});

describe('letterhead PDF typeface', () => {
  it('renders with embedded Plus Jakarta Sans instead of Times', async () => {
    const pdf = await generateLetterheadInvoicePdf({
      ...sampleInvoice,
      branding: {
        invoiceStyle: 'letterhead',
        titleFont: 'sans',
        legalName: 'Savannah Freight & Logistics Ltd',
        primaryColor: '#E3001B',
      },
    });
    expect(Buffer.from(pdf.subarray(0, 4)).toString()).toBe('%PDF');
    // Helvetica-only letterheads are a few KB; a subset of Jakarta is much larger.
    expect(pdf.byteLength).toBeGreaterThan(20_000);
  });
});
