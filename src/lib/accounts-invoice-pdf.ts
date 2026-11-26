/**
 * Accounts sales invoice PDF (A4).
 * Supports pre-printed letterhead (blank top margin) or embedded company logo + identity block.
 */

import { PDFDocument, PDFPage, rgb, type RGB } from 'pdf-lib';
import type { PDFFont } from 'pdf-lib';
import type { PaymentAccountDetails } from '@/lib/payment-accounts';
import type {
  InvoiceLetterheadMode,
  InvoicePdfBranding,
  InvoiceStyle,
} from '@/lib/invoice-setup-shared';
import { resolveInvoicePanelBackground, resolveInvoiceStyle } from '@/lib/invoice-setup-shared';
import { embedImageFromUrl } from '@/lib/pdf-embed-image';
import { DEFAULT_PRIMARY_COLOR, isValidHexColor, sanitizeHexColor } from '@/lib/brand-theme';
import { generateLetterheadInvoicePdf } from '@/lib/accounts-invoice-pdf-letterhead';
import { embedStrideSansFonts } from '@/lib/pdf-stride-fonts';

export type AccountsInvoicePdfLine = {
  lineNo: number;
  item: string;
  description: string | null;
  amountExVat: string;
  quantity?: number;
  unit?: string | null;
  unitPriceExVat?: number | null;
};

export function toAccountsInvoicePdfLine(
  line: {
    item: string;
    description?: string | null;
    amountExVat: string | number;
    quantity?: string | number | null;
    unit?: string | null;
    unitPriceExVat?: string | number | null;
  },
  lineNo: number,
): AccountsInvoicePdfLine {
  const amount = Number(line.amountExVat);
  const qtyRaw = line.quantity == null || line.quantity === '' ? 1 : Number(line.quantity);
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;
  const priceRaw =
    line.unitPriceExVat == null || line.unitPriceExVat === ''
      ? amount
      : Number(line.unitPriceExVat);
  return {
    lineNo,
    item: line.item,
    description: line.description ?? null,
    amountExVat: String(line.amountExVat),
    quantity: qty,
    unit: line.unit?.trim() || null,
    unitPriceExVat: Number.isFinite(priceRaw) ? priceRaw : null,
  };
}

export type AccountsInvoicePdfKind = 'invoice' | 'credit_note';

export type AccountsInvoicePdfInput = {
  kind?: AccountsInvoicePdfKind;
  documentNumber: number;
  originalInvoiceNumber?: number | null;
  clientName: string;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  vatRateBps: number;
  status: string;
  notes: string | null;
  subtotalExVat: number;
  vatAmount: number;
  totalIncVat: number;
  lines: AccountsInvoicePdfLine[];
  paymentDetails: PaymentAccountDetails;
  branding?: Partial<InvoicePdfBranding>;
};

const GRAY_600 = rgb(82 / 255, 82 / 255, 82 / 255);
const GRAY_500 = rgb(115 / 255, 115 / 255, 115 / 255);
const BORDER = rgb(229 / 255, 229 / 255, 229 / 255);
const WHITE = rgb(1, 1, 1);
const INK = rgb(26 / 255, 23 / 255, 20 / 255);

const SECTION_GAP_PT = 22;
const META_GAP_AFTER_TITLE_PT = 28;

type PdfContrastPalette = {
  isDark: boolean;
  heading: RGB;
  body: RGB;
  muted: RGB;
  border: RGB;
};

function hexLuminance(hex: string): number {
  const value = sanitizeHexColor(hex, '#FFFFFF').replace('#', '');
  const n = Number.parseInt(value, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isDarkHex(hex: string): boolean {
  return hexLuminance(hex) < 140;
}

/** Pick readable text on a coloured panel or header band (or white page when bg is null). */
function resolveContrastOnBackground(
  backgroundHex: string | null,
  accentHex: string,
): PdfContrastPalette {
  const hasBand = Boolean(backgroundHex && isValidHexColor(backgroundHex));
  if (hasBand && isDarkHex(backgroundHex!)) {
    return {
      isDark: true,
      heading: WHITE,
      body: rgb(0.92, 0.92, 0.92),
      muted: rgb(0.78, 0.78, 0.78),
      border: rgb(0.42, 0.42, 0.42),
    };
  }

  const accent = hexToRgb(accentHex);
  const heading = !hasBand && hexLuminance(accentHex) >= 200 ? INK : accent;

  return {
    isDark: false,
    heading,
    body: GRAY_600,
    muted: GRAY_500,
    border: BORDER,
  };
}

const PREPRINTED_TOP_INSET_PT = 72;
/** Extra top space on plain invoices for pre-printed letterhead above the title. */
const PLAIN_LETTERHEAD_TOP_INSET_PT = 108;
const GAP_BEFORE_PAYMENT_DETAILS_PT = 36;
const TABLE_LINE_HEIGHT_PT = 13;
const TABLE_ROW_PAD_PT = 12;
const TABLE_HEAD_HEIGHT_PT = 22;

function hexToRgb(hex: string): RGB {
  const value = sanitizeHexColor(hex, DEFAULT_PRIMARY_COLOR).replace('#', '');
  const n = Number.parseInt(value, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function fmt(n: number, currency: string) {
  return `${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const linesOut: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) cur = next;
    else {
      if (cur) linesOut.push(cur);
      cur = w.length > maxChars ? `${w.slice(0, maxChars)}…` : w;
    }
  }
  if (cur) linesOut.push(cur);
  return linesOut.length ? linesOut : [''];
}

function drawTextRight(
  page: PDFPage,
  text: string,
  xRight: number,
  y: number,
  size: number,
  font: PDFFont,
  color: RGB,
) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: xRight - w, y, size, font, color });
}

function resolveBranding(input?: Partial<InvoicePdfBranding>) {
  const invoiceStyle: InvoiceStyle = resolveInvoiceStyle(
    input?.invoiceStyle,
    input?.letterheadMode === 'embedded_logo' ? 'embedded_logo' : 'preprinted',
  );
  const isPlain = invoiceStyle === 'plain';
  const letterheadMode: InvoiceLetterheadMode = isPlain
    ? 'preprinted'
    : (input?.letterheadMode ?? 'embedded_logo');
  const headerBgHex = isPlain ? '' : (input?.headerBackgroundColor?.trim() ?? '');
  const hasHeaderBand = Boolean(headerBgHex && isValidHexColor(headerBgHex));
  const panelHexRaw = isPlain
    ? '#FFFFFF'
    : (input?.panelBackgroundColor?.trim() ?? '');
  const accentHex = isPlain
    ? '#1A1714'
    : sanitizeHexColor(input?.primaryColor ?? DEFAULT_PRIMARY_COLOR, DEFAULT_PRIMARY_COLOR);
  // Empty panel colour → use accent so table headers read like SHA (strong brand colour + white text).
  const panelHex = isPlain
    ? '#FFFFFF'
    : resolveInvoicePanelBackground(panelHexRaw, accentHex);
  const headerContrast = resolveContrastOnBackground(
    hasHeaderBand ? headerBgHex : null,
    accentHex,
  );
  const panelContrast = isPlain
    ? {
        isDark: false,
        heading: INK,
        body: GRAY_600,
        muted: GRAY_500,
        border: BORDER,
      }
    : resolveContrastOnBackground(panelHex, accentHex);

  return {
    legalName: input?.legalName?.trim() ?? '',
    address: input?.address?.trim() ?? '',
    logoUrl: isPlain ? '' : (input?.logoUrl?.trim() ?? ''),
    documentFooter: input?.documentFooter?.trim() ?? '',
    primaryColor: hexToRgb(accentHex),
    accentHex,
    headerBackgroundColor: hasHeaderBand ? hexToRgb(headerBgHex) : null,
    headerBackgroundHex: hasHeaderBand ? headerBgHex : null,
    headerContrast,
    panelBackgroundColor: isPlain ? null : hexToRgb(panelHex),
    panelBackgroundHex: panelHex,
    panelContrast,
    vatPin: input?.vatPin?.trim() ?? '',
    letterheadMode,
    invoiceStyle,
    isPlain,
    topInset: isPlain
      ? PLAIN_LETTERHEAD_TOP_INSET_PT
      : letterheadMode === 'embedded_logo'
        ? 16
        : PREPRINTED_TOP_INSET_PT,
  };
}

async function drawEmbeddedLetterhead(
  doc: PDFDocument,
  page: PDFPage,
  yTop: number,
  margin: number,
  contentW: number,
  pageWidth: number,
  branding: ReturnType<typeof resolveBranding>,
  helvetica: PDFFont,
  helveticaBold: PDFFont,
): Promise<number> {
  const logoMaxW = 110;
  const logoMaxH = 48;
  const rightEdge = margin + contentW;
  const accent = branding.primaryColor;
  const pageH = page.getSize().height;

  // Slim full-bleed accent bar
  const barH = 4;
  page.drawRectangle({
    x: 0,
    y: pageH - barH,
    width: pageWidth,
    height: barH,
    color: accent,
  });

  let logoH = 0;
  let logoW = 0;
  const logo = branding.logoUrl ? await embedImageFromUrl(doc, branding.logoUrl) : null;
  if (logo) {
    const scale = Math.min(logoMaxW / logo.width, logoMaxH / logo.height, 1);
    logoW = logo.width * scale;
    logoH = logo.height * scale;
  }

  // Leave room for the logo + gutter so legal name never crowds it.
  const logoGutter = logo ? 20 : 0;
  const textMaxW = Math.max(180, contentW - logoW - logoGutter);
  const textChars = Math.max(22, Math.floor(textMaxW / 6.2));

  const nameLines = branding.legalName ? wrapText(branding.legalName, textChars) : [];
  const addressLines = branding.address ? wrapText(branding.address, textChars) : [];
  const metaLines = [branding.vatPin ? `VAT PIN: ${branding.vatPin}` : ''].filter(Boolean);

  const nameLineH = 13;
  const bodyLineH = 11;
  const textBlockH =
    nameLines.length * nameLineH +
    addressLines.length * bodyLineH +
    metaLines.length * bodyLineH;
  const blockH = Math.max(logoH, textBlockH, 36);

  // Breathing room under the top bar, then content, then space before the rule.
  const topPad = 14;
  const bottomPad = 10;
  const bandTop = Math.min(yTop, pageH - barH - topPad) - 2;
  const ruleY = bandTop - blockH - bottomPad;

  if (branding.headerBackgroundColor) {
    page.drawRectangle({
      x: margin,
      y: ruleY,
      width: contentW,
      height: bandTop + 4 - ruleY,
      color: branding.headerBackgroundColor,
    });
  }

  const contrast = branding.headerContrast;
  const titleColor = branding.headerBackgroundColor ? contrast.heading : accent;
  const bodyColor = branding.headerBackgroundColor ? contrast.body : GRAY_600;

  const tickW = 2.5;
  const tickGap = 8;
  const textX = margin + tickW + tickGap;
  // Tick matches the text block height only (not empty logo space).
  const tickH = Math.max(textBlockH || blockH * 0.7, 22);
  page.drawRectangle({
    x: margin,
    y: bandTop - tickH,
    width: tickW,
    height: tickH,
    color: accent,
  });

  let ty = bandTop - 2;
  for (const line of nameLines) {
    page.drawText(line, {
      x: textX,
      y: ty - 10,
      size: 11,
      font: helveticaBold,
      color: titleColor,
    });
    ty -= nameLineH;
  }
  for (const line of addressLines) {
    page.drawText(line, {
      x: textX,
      y: ty - 8,
      size: 8,
      font: helvetica,
      color: bodyColor,
    });
    ty -= bodyLineH;
  }
  for (const line of metaLines) {
    page.drawText(line, {
      x: textX,
      y: ty - 8,
      size: 8,
      font: helvetica,
      color: bodyColor,
    });
    ty -= bodyLineH;
  }

  // Top-align logo with the company name.
  if (logo) {
    page.drawImage(logo, {
      x: rightEdge - logoW,
      y: bandTop - logoH,
      width: logoW,
      height: logoH,
    });
  }

  page.drawLine({
    start: { x: margin, y: ruleY },
    end: { x: rightEdge, y: ruleY },
    thickness: 1,
    color: accent,
  });

  // Extra gap after the rule before INVOICE title.
  return yTop - ruleY + 18;
}

function drawDocumentFooter(
  pages: PDFPage[],
  footerText: string,
  margin: number,
  helvetica: PDFFont,
) {
  if (!footerText.trim()) return;
  const lines = wrapText(footerText, 90);
  for (const page of pages) {
    const { height } = page.getSize();
    let fy = margin - 4;
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]!;
      const w = helvetica.widthOfTextAtSize(line, 7);
      page.drawText(line, {
        x: page.getSize().width / 2 - w / 2,
        y: fy,
        size: 7,
        font: helvetica,
        color: GRAY_500,
      });
      fy += 9;
    }
    void height;
  }
}

export async function generateAccountsInvoicePdf(data: AccountsInvoicePdfInput): Promise<Uint8Array> {
  if (data.branding?.invoiceStyle === 'letterhead') {
    return generateLetterheadInvoicePdf(data);
  }
  const doc = await PDFDocument.create();
  const pageSize: [number, number] = [595, 842];
  const firstPage = doc.addPage(pageSize);
  const pageHeight = firstPage.getSize().height;
  const width = firstPage.getSize().width;

  const { sans: helvetica, sansBold: helveticaBold } = await embedStrideSansFonts(doc);

  const margin = 56;
  const contentW = width - margin * 2;
  const bank = data.paymentDetails;
  const docKind = data.kind ?? 'invoice';
  const isCredit = docKind === 'credit_note';
  const branding = resolveBranding(data.branding);
  const PANEL_BG = branding.panelBackgroundColor;
  const panelText = branding.panelContrast;
  const topInset = branding.topInset;
  const usePanelFill = !branding.isPlain && PANEL_BG != null;

  const ensureSpace = (
    pageRef: { page: PDFPage; y: number },
    height: number,
  ) => {
    if (pageRef.y - height >= margin + 24) return;
    pageRef.page = doc.addPage(pageSize);
    pageRef.y = pageHeight - margin - topInset;
  };

  let startY = pageHeight - margin - topInset;
  if (branding.letterheadMode === 'embedded_logo') {
    const headerTop = pageHeight - margin;
    const used = await drawEmbeddedLetterhead(
      doc,
      firstPage,
      headerTop,
      margin,
      contentW,
      width,
      branding,
      helvetica,
      helveticaBold,
    );
    startY = headerTop - used - 8;
  }

  const cursor = { page: firstPage, y: startY };
  const vatPct = data.vatRateBps / 100;

  const drawLineH = (y: number, x0: number, x1: number) => {
    cursor.page.drawLine({
      start: { x: x0, y },
      end: { x: x1, y },
      thickness: 0.5,
      color: BORDER,
    });
  };

  const metaW = Math.min(200, contentW * 0.36);
  const metaX = margin + contentW - metaW;
  const headerTop = cursor.y;

  const titleText = isCredit ? 'CREDIT NOTE' : 'INVOICE';
  cursor.page.drawText(titleText, {
    x: margin,
    y: headerTop - 20,
    size: 20,
    font: helveticaBold,
    color: branding.isPlain ? INK : branding.primaryColor,
  });

  const metaRight = margin + contentW;
  const metaRows: [string, string][] = isCredit
    ? [
        ['Credit note no.', String(data.documentNumber)],
        ...(data.originalInvoiceNumber != null
          ? [['Original invoice no.', String(data.originalInvoiceNumber)] as [string, string]]
          : []),
        ['Issue date', data.issueDate],
      ]
    : [
        ['Invoice no.', String(data.documentNumber)],
        ['Issue date', data.issueDate],
        ['Due date', data.dueDate ?? '—'],
      ];

  if (branding.vatPin && branding.letterheadMode === 'preprinted') {
    metaRows.push(['VAT PIN', branding.vatPin]);
  }

  let my = headerTop - 20;
  for (const [label, value] of metaRows) {
    cursor.page.drawText(label, { x: metaX, y: my, size: 8, font: helvetica, color: GRAY_500 });
    drawTextRight(cursor.page, value, metaRight, my, 9, helveticaBold, INK);
    my -= 13;
  }

  cursor.y = my - META_GAP_AFTER_TITLE_PT;

  const invoiceToLabel = isCredit ? 'Credit to' : 'Invoice to';
  const clientLines = wrapText(data.clientName, Math.max(28, Math.floor(contentW / 4.8)));

  if (!branding.isPlain) {
    cursor.page.drawRectangle({
      x: margin,
      y: cursor.y - 1,
      width: 3,
      height: 10,
      color: branding.primaryColor,
    });
  }
  cursor.page.drawText(invoiceToLabel, {
    x: branding.isPlain ? margin : margin + 8,
    y: cursor.y,
    size: 8,
    font: helveticaBold,
    color: branding.isPlain ? GRAY_500 : branding.primaryColor,
  });
  cursor.y -= 14;

  for (const line of clientLines) {
    cursor.page.drawText(line, {
      x: margin,
      y: cursor.y,
      size: 12,
      font: helveticaBold,
      color: INK,
    });
    cursor.y -= 14;
  }

  cursor.y -= 6;
  drawLineH(cursor.y, margin, margin + contentW);
  cursor.y -= SECTION_GAP_PT;

  if (data.notes?.trim()) {
    const noteLines = wrapText(data.notes.trim(), Math.max(28, Math.floor(contentW / 5)));
    ensureSpace(cursor, 8 + noteLines.length * 12);
    for (const nl of noteLines) {
      cursor.page.drawText(nl, { x: margin, y: cursor.y, size: 9, font: helvetica, color: GRAY_600 });
      cursor.y -= 12;
    }
    cursor.y -= SECTION_GAP_PT - 8;
  }

  const colNumW = 36;
  const colAmtW = 100;
  const descX = margin + colNumW + 10;
  const amtRight = margin + contentW;
  const descW = amtRight - colAmtW - descX - 8;
  const descChars = Math.max(24, Math.floor(descW / 5.2));
  const lineH = TABLE_LINE_HEIGHT_PT;
  const rowPad = TABLE_ROW_PAD_PT;

  type PreparedRow = {
    lineNo: string;
    bodyLines: { text: string; bold: boolean }[];
    amt: string;
    height: number;
  };

  const prepared: PreparedRow[] = [];
  for (const row of data.lines) {
    const itemLines = wrapText(row.item, descChars);
    const rawDesc = row.description?.trim();
    const descLines = rawDesc ? wrapText(rawDesc, descChars) : [];
    const bodyLines: { text: string; bold: boolean }[] = [];
    for (const t of itemLines) bodyLines.push({ text: t, bold: true });
    if (descLines.length) {
      for (const t of descLines) bodyLines.push({ text: t, bold: false });
    }
    const lines = Math.max(bodyLines.length, 1);
    prepared.push({
      lineNo: String(row.lineNo),
      bodyLines: bodyLines.length ? bodyLines : [{ text: '—', bold: false }],
      amt: Number(row.amountExVat).toLocaleString('en-KE', { minimumFractionDigits: 2 }),
      height: lines * lineH + rowPad * 2,
    });
  }

  const theadH = TABLE_HEAD_HEIGHT_PT;
  const tbodyH = prepared.reduce((s, r) => s + r.height, 0);
  const tableH = theadH + tbodyH;

  ensureSpace(cursor, tableH + 36);
  const tTop = cursor.y;
  const tBot = tTop - tableH;

  if (usePanelFill) {
    cursor.page.drawRectangle({
      x: margin,
      y: tTop - theadH,
      width: contentW,
      height: theadH,
      color: PANEL_BG!,
    });
  } else {
    drawLineH(tTop, margin, margin + contentW);
  }

  const headerLabelColor = branding.isPlain
    ? GRAY_500
    : panelText.isDark || hexLuminance(branding.panelBackgroundHex) < 160
      ? WHITE
      : INK;
  const hY = tTop - theadH / 2 - 4;
  cursor.page.drawText('#', { x: margin + 10, y: hY, size: 8, font: helveticaBold, color: headerLabelColor });
  cursor.page.drawText('Description', { x: descX, y: hY, size: 8, font: helveticaBold, color: headerLabelColor });
  drawTextRight(
    cursor.page,
    `Amount (${data.currency})`,
    amtRight - 10,
    hY,
    8,
    helveticaBold,
    headerLabelColor,
  );

  drawLineH(tTop - theadH, margin, margin + contentW);

  let yRow = tTop - theadH;
  for (let ri = 0; ri < prepared.length; ri++) {
    const pr = prepared[ri]!;
    const blockTop = yRow;

    const n = pr.bodyLines.length;
    const rowBottom = blockTop - pr.height;
    const rowCenterY = (blockTop + rowBottom) / 2;
    const ySingle = rowCenterY - 2;
    const yFirstDesc = rowCenterY - 2 + ((n - 1) * lineH) / 2;

    cursor.page.drawText(pr.lineNo, {
      x: margin + 10,
      y: ySingle,
      size: 9,
      font: helvetica,
      color: GRAY_500,
    });

    let dy = yFirstDesc;
    for (const { text, bold } of pr.bodyLines) {
      cursor.page.drawText(text, {
        x: descX,
        y: dy,
        size: 9,
        font: bold ? helveticaBold : helvetica,
        color: bold ? INK : GRAY_600,
      });
      dy -= lineH;
    }

    drawTextRight(cursor.page, pr.amt, amtRight - 10, ySingle, 9, helvetica, INK);
    yRow = blockTop - pr.height;
    if (ri < prepared.length - 1) {
      drawLineH(yRow, margin, margin + contentW);
    }
  }

  drawLineH(tBot, margin, margin + contentW);

  cursor.y = tBot - SECTION_GAP_PT;

  const totalsW = 240;
  const totalsLeft = margin + contentW - totalsW;
  const amtColX = margin + contentW - 10;

  ensureSpace(cursor, 100);

  const sumLineGap = 7;
  const sumLine = (label: string, value: string, size: number, font: PDFFont, color: RGB) => {
    cursor.page.drawText(label, { x: totalsLeft, y: cursor.y, size, font, color });
    drawTextRight(cursor.page, value, amtColX, cursor.y, size, font, color);
    cursor.y -= size + sumLineGap;
  };

  sumLine(`Subtotal (ex-VAT)`, fmt(data.subtotalExVat, data.currency), 9, helvetica, GRAY_600);
  sumLine(`VAT (${vatPct.toFixed(0)}%)`, fmt(data.vatAmount, data.currency), 9, helvetica, GRAY_600);
  cursor.y -= 2;
  drawLineH(cursor.y + 4, totalsLeft, amtColX);
  cursor.y -= 12;
  sumLine(
    isCredit ? 'Total credit (incl. VAT)' : 'Total (incl. VAT)',
    fmt(data.totalIncVat, data.currency),
    11,
    helveticaBold,
    INK,
  );

  cursor.y -= GAP_BEFORE_PAYMENT_DETAILS_PT;

  if (isCredit) {
    const noteLines = wrapText(
      'This credit note reduces the amount due on the original invoice. It is issued for corrections to amounts previously billed.',
      Math.max(24, Math.floor(contentW / 5)),
    );
    ensureSpace(cursor, 20 + noteLines.length * 12);
    for (const nl of noteLines) {
      cursor.page.drawText(nl, { x: margin, y: cursor.y, size: 9, font: helvetica, color: GRAY_600 });
      cursor.y -= 11;
    }
    cursor.y -= 8;
  } else {
    const bankLines: [string, string][] = (
      [
        ['Bank', bank.bank],
        ['Account number', bank.accountNumber],
        ['Bank code', bank.bankCode],
        ['Branch code', bank.branchCode],
        ['SWIFT', bank.swiftCode],
      ] as [string, string][]
    ).filter(([, value]) => Boolean(value?.trim()));

    const bankLineStep = 14;
    const bankBlockH = bankLines.length * bankLineStep + 28;
    ensureSpace(cursor, bankBlockH + 24);

    cursor.y -= 2;
    drawLineH(cursor.y, margin, margin + contentW);
    cursor.y -= 18;

    if (!branding.isPlain) {
      cursor.page.drawRectangle({
        x: margin,
        y: cursor.y - 1,
        width: 2.5,
        height: 9,
        color: branding.primaryColor,
      });
    }
    cursor.page.drawText('Payment details', {
      x: branding.isPlain ? margin : margin + 8,
      y: cursor.y,
      size: 9,
      font: helveticaBold,
      color: branding.isPlain ? INK : branding.primaryColor,
    });
    cursor.y -= 18;

    const labelFont = helvetica;
    const labelSize = 9;
    const valueSize = 9;
    const labelColor = GRAY_500;
    const colGap = 16;
    const labelColW = bankLines.reduce((max, [label]) => {
      const w = labelFont.widthOfTextAtSize(label, labelSize);
      return Math.max(max, w);
    }, 0);
    const valueX = margin + labelColW + colGap;

    for (const [label, value] of bankLines) {
      cursor.page.drawText(label, {
        x: margin,
        y: cursor.y,
        size: labelSize,
        font: labelFont,
        color: labelColor,
      });
      cursor.page.drawText(value, {
        x: valueX,
        y: cursor.y,
        size: valueSize,
        font: helvetica,
        color: INK,
      });
      cursor.y -= bankLineStep;
    }

    cursor.y -= 4;
  }

  if (branding.documentFooter) {
    drawDocumentFooter(doc.getPages(), branding.documentFooter, margin, helvetica);
  }

  return doc.save();
}

/** Sample invoice PDF for the invoicing setup preview. */
export async function generateSampleAccountsInvoicePdf(
  branding: InvoicePdfBranding,
): Promise<Uint8Array> {
  return generateAccountsInvoicePdf({
    kind: 'invoice',
    documentNumber: 1001,
    clientName: 'Sample Client Ltd',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
    currency: 'KES',
    vatRateBps: 1600,
    status: 'draft',
    notes: 'This is a sample invoice for preview purposes.',
    subtotalExVat: 100_000,
    vatAmount: 16_000,
    totalIncVat: 116_000,
    lines: [
      { lineNo: 1, item: 'Professional services', description: 'Consulting — March 2026', amountExVat: '100000' },
    ],
    paymentDetails: {
      purposeTitle: 'Consultancy fees',
      accountName: 'Your Company Ltd',
      bank: 'Sample Bank',
      accountNumber: '1234567890',
      bankCode: '01',
      branchCode: '001',
      swiftCode: 'SAMPLEXXX',
    },
    branding,
  });
}
