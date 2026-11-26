/**
 * Accounts sales invoice / credit note PDF (A4): "Letterhead" style.
 *
 * Built for plain white paper: logo top left, contact block top right, a thin
 * accent rule, a document title in Plus Jakarta Sans (or Times if the tenant
 * picks serif), and a centred footer line. No solid colour bands, so it prints
 * cleanly on any office printer.
 *
 * Uses the same input as `generateAccountsInvoicePdf`, so it can be swapped in
 * by invoice style without touching the callers.
 */

import {
  PDFDocument,
  PDFPage,
  StandardFonts,
  rgb,
  type PDFFont,
  type RGB,
} from 'pdf-lib';
import type { AccountsInvoicePdfInput, AccountsInvoicePdfLine } from '@/lib/accounts-invoice-pdf';
import { embedImageFromUrl } from '@/lib/pdf-embed-image';
import { embedStrideSansFonts } from '@/lib/pdf-stride-fonts';
import { DEFAULT_PRIMARY_COLOR, isValidHexColor, sanitizeHexColor } from '@/lib/brand-theme';

/* ------------------------------------------------------------------ */
/* Layout constants (points; A4 = 595 x 842)                           */
/* ------------------------------------------------------------------ */

const PAGE: [number, number] = [595.28, 841.89];
const MARGIN_X = 56.7; // 20 mm
const MARGIN_TOP = 42;
const FOOTER_ZONE = 64; // space kept clear at the bottom for the footer
const HEADER_LOGO_MAX_H = 40;
const HEADER_LOGO_MAX_W = 170;

const INK = rgb(26 / 255, 23 / 255, 20 / 255);
const STONE = rgb(107 / 255, 101 / 255, 96 / 255);
const LINE = rgb(217 / 255, 214 / 255, 210 / 255);
const MIST = rgb(247 / 255, 247 / 255, 245 / 255);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function hexToRgb(hex: string): RGB {
  const v = sanitizeHexColor(hex, DEFAULT_PRIMARY_COLOR).replace('#', '');
  const n = Number.parseInt(v, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function luminance(hex: string): number {
  const v = sanitizeHexColor(hex, '#FFFFFF').replace('#', '');
  const n = Number.parseInt(v, 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}

/** A version of the accent that is readable as text on white (light accents are darkened). */
function textSafeAccent(hex: string): RGB {
  const v = sanitizeHexColor(hex, DEFAULT_PRIMARY_COLOR).replace('#', '');
  const n = Number.parseInt(v, 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  // Darken step by step until contrast on white is comfortable.
  for (let i = 0; i < 12 && 0.299 * r + 0.587 * g + 0.114 * b > 120; i++) {
    r *= 0.88;
    g *= 0.88;
    b *= 0.88;
  }
  return rgb(r / 255, g / 255, b / 255);
}

/** Replace characters the embedded font cannot draw so `drawText` never throws. */
function makeSanitizer(font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  const hasSet = supported.size > 0;
  const swaps: Record<string, string> = {
    '‘': "'",
    '’': "'",
    '“': '"',
    '”': '"',
    '–': '-',
    '—': '-',
    '…': '...',
    ' ': ' ',
    ' ': ' ',
    ' ': ' ',
  };
  return (text: string) =>
    Array.from(text ?? '')
      .map((ch) => {
        if (swaps[ch] !== undefined) return swaps[ch];
        if (!hasSet) return ch === '\n' || ch === '\t' ? ' ' : ch;
        if (supported.has(ch.codePointAt(0)!)) return ch;
        return ch === '\n' || ch === '\t' ? ' ' : '?';
      })
      .join('');
}

/** Wrap by measured width (not character count), so columns line up exactly. */
function wrapToWidth(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of (text ?? '').split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) <= maxW) {
        cur = next;
        continue;
      }
      if (cur) out.push(cur);
      // Break a single over-long word.
      let word = w;
      while (font.widthOfTextAtSize(word, size) > maxW && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxW) cut--;
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      cur = word;
    }
    if (cur) out.push(cur);
  }
  return out.length ? out : [''];
}

/** Whole units on the PDF. Round any leftover cents so .00 never prints. */
function money(n: number): string {
  const rounded = Math.round(Number.isFinite(n) ? n : 0);
  return rounded.toLocaleString('en-KE', { maximumFractionDigits: 0 });
}

/** Print quantities without trailing zeros (2, 1.5, 0.25). */
function formatQty(n: number): string {
  if (!Number.isFinite(n)) return '';
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}

type LineColumnsMode = 'auto' | 'always' | 'never';

function lineQuantity(line: AccountsInvoicePdfLine): number {
  const q = line.quantity;
  if (q == null || !Number.isFinite(q) || q <= 0) return 1;
  return q;
}

function lineUnit(line: AccountsInvoicePdfLine): string {
  return (line.unit ?? '').trim();
}

function lineUnitPrice(line: AccountsInvoicePdfLine): number {
  if (line.unitPriceExVat != null && Number.isFinite(line.unitPriceExVat)) {
    return line.unitPriceExVat;
  }
  return Number(line.amountExVat) || 0;
}

/** Phase 3 will read this from tenant settings; Phase 1 defaults to auto. */
function showQtyUnitColumns(lines: AccountsInvoicePdfLine[], mode: LineColumnsMode = 'auto'): boolean {
  if (mode === 'never') return false;
  if (mode === 'always') return true;
  return lines.some((line) => Math.abs(lineQuantity(line) - 1) > 1e-9 || Boolean(lineUnit(line)));
}

/** "2026-11-26" -> "26 November 2026". Anything else is returned unchanged. */
function longDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? ''} ${m[1]}`;
}

/* ------------------------------------------------------------------ */
/* Renderer                                                            */
/* ------------------------------------------------------------------ */

export async function generateLetterheadInvoicePdf(
  data: AccountsInvoicePdfInput,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { sans, sansBold, sansItalic } = await embedStrideSansFonts(doc);
  const b = data.branding ?? {};
  const useSerif = b.titleFont === 'serif';
  const displayBold = useSerif
    ? await doc.embedFont(StandardFonts.TimesRomanBold)
    : sansBold;
  const displayItalic = useSerif
    ? await doc.embedFont(StandardFonts.TimesRomanItalic)
    : sansItalic;
  const clean = makeSanitizer(sans);
  const accentHex =
    b.primaryColor && isValidHexColor(b.primaryColor) ? b.primaryColor : DEFAULT_PRIMARY_COLOR;
  const ACCENT = hexToRgb(accentHex);
  const ACCENT_TEXT = textSafeAccent(accentHex);
  // Payment panel: use the configured panel colour only if it is light; else Mist.
  const panelHex = b.panelBackgroundColor?.trim() ?? '';
  const PANEL =
    panelHex && isValidHexColor(panelHex) && luminance(panelHex) > 225 ? hexToRgb(panelHex) : MIST;

  const isCredit = (data.kind ?? 'invoice') === 'credit_note';
  const W = PAGE[0];
  const CW = W - MARGIN_X * 2;
  const X1 = MARGIN_X + CW;

  const logo = b.logoUrl ? await embedImageFromUrl(doc, b.logoUrl) : null;

  /* ---------- text primitives ---------- */

  const text = (
    page: PDFPage,
    s: string,
    x: number,
    y: number,
    size: number,
    font: PDFFont,
    color: RGB = INK,
  ) => page.drawText(clean(s), { x, y, size, font, color });

  const textRight = (
    page: PDFPage,
    s: string,
    xRight: number,
    y: number,
    size: number,
    font: PDFFont,
    color: RGB = INK,
  ) => {
    const t = clean(s);
    page.drawText(t, { x: xRight - font.widthOfTextAtSize(t, size), y, size, font, color });
  };

  /** Small uppercase label with light letter spacing. */
  const label = (page: PDFPage, s: string, x: number, y: number, color: RGB = STONE, alignRight = false) => {
    const t = clean(s.toUpperCase());
    const size = 6.8;
    const track = 0.9;
    const width = Array.from(t).reduce((w, ch) => w + sansBold.widthOfTextAtSize(ch, size) + track, -track);
    let cx = alignRight ? x - width : x;
    for (const ch of t) {
      page.drawText(ch, { x: cx, y, size, font: sansBold, color });
      cx += sansBold.widthOfTextAtSize(ch, size) + track;
    }
  };

  const hRule = (page: PDFPage, y: number, x0: number, x1: number, thickness: number, color: RGB) =>
    page.drawLine({ start: { x: x0, y }, end: { x: x1, y }, thickness, color });

  /* ---------- letterhead (drawn on every page) ---------- */

  const contactLines: string[] = [];
  if (b.address) {
    for (const part of b.address.split(/\r?\n/)) {
      for (const l of wrapToWidth(clean(part.trim()), sans, 7.6, CW * 0.5)) if (l) contactLines.push(l);
    }
  }
  if (b.contactPhone) contactLines.push(b.contactPhone);
  if (b.contactEmail) contactLines.push(b.contactEmail);

  const drawLetterhead = (page: PDFPage): number => {
    const top = PAGE[1] - MARGIN_TOP;
    const lineH = 10.2;
    const contactH = contactLines.length * lineH;

    let logoH = 0;
    if (logo) {
      const s = Math.min(HEADER_LOGO_MAX_W / logo.width, HEADER_LOGO_MAX_H / logo.height, 1);
      const lw = logo.width * s;
      logoH = logo.height * s;
      const blockH = Math.max(logoH, contactH);
      page.drawImage(logo, { x: MARGIN_X, y: top - (blockH + logoH) / 2, width: lw, height: logoH });
    } else if (b.legalName) {
      text(page, b.legalName, MARGIN_X, top - 18, 15, displayBold, INK);
      logoH = 22;
    }

    const blockH = Math.max(logoH, contactH, 24);
    let cy = top - (blockH - contactH) / 2 - 7.6;
    for (const l of contactLines) {
      textRight(page, l, X1, cy, 7.6, sans, STONE);
      cy -= lineH;
    }

    const ruleY = top - blockH - 12;
    hRule(page, ruleY, MARGIN_X, X1, 1, ACCENT);
    return ruleY - 30;
  };

  /* ---------- pages ---------- */

  const pages: PDFPage[] = [];
  const newPage = () => {
    const page = doc.addPage(PAGE);
    pages.push(page);
    return { page, y: drawLetterhead(page) };
  };

  let cur = newPage();
  const need = (h: number) => {
    if (cur.y - h < FOOTER_ZONE + 8) cur = newPage();
  };

  /* ---------- title + number ---------- */

  const title = isCredit ? 'Credit note' : 'Invoice';
  text(cur.page, title, MARGIN_X, cur.y - 22, 26, displayBold, INK);
  textRight(cur.page, `No. ${data.documentNumber}`, X1, cur.y - 18, 10, sansBold, ACCENT_TEXT);
  cur.y -= 56;

  /* ---------- columns (shared with meta + totals) ---------- */

  const PAD = 3;
  const showQtyCols = showQtyUnitColumns(data.lines);
  // Shares of content width: # | Item | Qty | Unit price | Amount
  const shares = showQtyCols ? [0.06, 0.46, 0.12, 0.18, 0.18] : [0.06, 0.76, 0.18];
  const colX: number[] = [];
  const colW: number[] = [];
  {
    let x = MARGIN_X;
    for (const share of shares) {
      const w = CW * share;
      colX.push(x);
      colW.push(w);
      x += w;
    }
  }
  const numCol = { x: colX[0], w: colW[0] };
  const itemCol = { x: colX[1], w: colW[1] };
  const qtyCol = showQtyCols ? { x: colX[2], w: colW[2] } : null;
  const priceCol = showQtyCols ? { x: colX[3], w: colW[3] } : null;
  const amtCol = {
    x: showQtyCols ? colX[4] : colX[2],
    w: showQtyCols ? colW[4] : colW[2],
  };
  const itemInnerW = Math.max(12, itemCol.w - PAD * 2);
  const qtyInnerW = qtyCol ? Math.max(12, qtyCol.w - PAD * 2) : 0;
  const priceInnerW = priceCol ? Math.max(12, priceCol.w - PAD * 2) : 0;
  const amtInnerW = Math.max(12, amtCol.w - PAD * 2);
  // Same left edge as Qty (or the notional Qty start when those columns are hidden).
  const rightBlockX = qtyCol?.x ?? MARGIN_X + CW * 0.52;

  /* ---------- bill to + meta ---------- */

  const leftW = Math.max(80, rightBlockX - MARGIN_X - 16);
  const metaX = rightBlockX;
  const rowH = 14.5;

  const metaRows: [string, string][] = isCredit
    ? [
        ['Credit note date', longDate(data.issueDate)],
        ...(data.originalInvoiceNumber != null
          ? ([['Original invoice', `No. ${data.originalInvoiceNumber}`]] as [string, string][])
          : []),
        ['Currency', data.currency],
      ]
    : [
        ['Invoice date', longDate(data.issueDate)],
        ['Due date', data.dueDate ? longDate(data.dueDate) : 'On receipt'],
        ['Currency', data.currency],
      ];
  if (b.vatPin) metaRows.push(['Our VAT PIN', b.vatPin]);

  const clientLines = wrapToWidth(clean(data.clientName), sansBold, 10, leftW);
  const blockTop = cur.y;

  label(cur.page, isCredit ? 'Credit to' : 'Bill to', MARGIN_X, blockTop);
  let ly = blockTop - 16;
  for (const l of clientLines) {
    text(cur.page, l, MARGIN_X, ly, 10, sansBold, INK);
    ly -= 13;
  }

  let my = blockTop - 2;
  for (const [k, v] of metaRows) {
    text(cur.page, k, metaX, my, 8.6, sans, STONE);
    textRight(cur.page, v, X1, my, 8.6, sans, INK);
    my -= rowH;
  }
  cur.y = Math.min(ly, my) - 22;

  /* ---------- introduction / notes ---------- */

  if (data.notes?.trim()) {
    const noteLines = wrapToWidth(clean(data.notes.trim()), sans, 9, CW);
    need(noteLines.length * 13 + 16);
    for (const l of noteLines) {
      text(cur.page, l, MARGIN_X, cur.y, 9, sans, INK);
      cur.y -= 13;
    }
    cur.y -= 14;
  }

  /* ---------- line items ---------- */

  const drawTableHead = () => {
    label(cur.page, '#', numCol.x, cur.y);
    label(cur.page, 'Item and description', itemCol.x + PAD, cur.y);
    if (qtyCol && priceCol) {
      label(cur.page, 'Qty', qtyCol.x, cur.y);
      label(cur.page, 'Unit price', priceCol.x + priceCol.w - PAD, cur.y, STONE, true);
    }
    label(cur.page, `Amount (${data.currency})`, amtCol.x + amtCol.w - PAD, cur.y, STONE, true);
    cur.y -= 7;
    hRule(cur.page, cur.y, MARGIN_X, X1, 1, INK);
    cur.y -= 15;
  };

  need(60);
  drawTableHead();

  for (const line of data.lines) {
    const itemLines = wrapToWidth(clean(line.item || ''), sans, 9.4, itemInnerW);
    const descLines = line.description?.trim()
      ? wrapToWidth(clean(line.description.trim()), sans, 8, itemInnerW)
      : [];
    const qty = lineQuantity(line);
    const unitStr = lineUnit(line);
    const qtyLabel = unitStr ? `${formatQty(qty)} ${clean(unitStr)}` : formatQty(qty);
    const qtyLines = qtyCol ? wrapToWidth(qtyLabel, sans, 9.4, qtyInnerW) : [];
    const priceLines = priceCol
      ? wrapToWidth(money(lineUnitPrice(line)), sans, 9.4, priceInnerW)
      : [];
    const amtLines = wrapToWidth(money(Number(line.amountExVat)), sans, 9.4, amtInnerW);

    const itemH = itemLines.length * 12.5 + descLines.length * 11;
    const qtyH = qtyLines.length * 12.5;
    const numH = Math.max(priceLines.length, amtLines.length, 1) * 12.5;
    const rowHeight = Math.max(itemH, qtyH, numH) + 16;

    if (cur.y - rowHeight < FOOTER_ZONE + 8) {
      cur = newPage();
      drawTableHead();
    }

    const rowTop = cur.y;
    text(cur.page, String(line.lineNo), numCol.x, rowTop, 9, sans, STONE);

    let ry = rowTop;
    for (const l of itemLines) {
      text(cur.page, l, itemCol.x + PAD, ry, 9.4, sans, INK);
      ry -= 12.5;
    }
    if (descLines.length) {
      ry += 1.5;
      for (const l of descLines) {
        text(cur.page, l, itemCol.x + PAD, ry, 8, sans, STONE);
        ry -= 11;
      }
    }

    if (qtyCol && priceCol) {
      let qy = rowTop;
      for (const l of qtyLines) {
        text(cur.page, l, qtyCol.x, qy, 9.4, sans, INK);
        qy -= 12.5;
      }
      let py = rowTop;
      for (const l of priceLines) {
        textRight(cur.page, l, priceCol.x + priceCol.w - PAD, py, 9.4, sans, INK);
        py -= 12.5;
      }
    }

    let ay = rowTop;
    for (const l of amtLines) {
      textRight(cur.page, l, amtCol.x + amtCol.w - PAD, ay, 9.4, sans, INK);
      ay -= 12.5;
    }

    const lineY = rowTop - (rowHeight - 16) + 2.5;
    hRule(cur.page, lineY, MARGIN_X, X1, 0.5, LINE);
    cur.y = lineY - 15;
  }

  /* ---------- totals ---------- */

  const tx0 = rightBlockX;
  need(80);
  cur.y -= 6;
  const vatPct = data.vatRateBps / 100;
  const vatLabel = `VAT (${Number.isInteger(vatPct) ? vatPct.toFixed(0) : vatPct.toFixed(2)}%)`;

  text(cur.page, 'Subtotal', tx0, cur.y, 8.8, sans, STONE);
  textRight(cur.page, money(data.subtotalExVat), X1, cur.y, 8.8, sans, INK);
  cur.y -= 15;
  text(cur.page, vatLabel, tx0, cur.y, 8.8, sans, STONE);
  textRight(cur.page, money(data.vatAmount), X1, cur.y, 8.8, sans, INK);
  cur.y -= 12;
  hRule(cur.page, cur.y, tx0, X1, 1.6, ACCENT);
  cur.y -= 19;
  text(cur.page, isCredit ? 'Total credit' : 'Total due', tx0, cur.y, 11.5, displayBold, INK);
  textRight(cur.page, `${data.currency} ${money(data.totalIncVat)}`, X1, cur.y, 12.5, displayBold, INK);
  cur.y -= 36;

  /* ---------- payment details / credit wording ---------- */

  if (isCredit) {
    const msg =
      'This credit note reduces the amount due on the original invoice. It is issued to correct amounts previously billed.';
    const lines = wrapToWidth(msg, sans, 8.6, CW);
    need(lines.length * 12 + 10);
    for (const l of lines) {
      text(cur.page, l, MARGIN_X, cur.y, 8.6, sans, STONE);
      cur.y -= 12;
    }
  } else {
    const pd = data.paymentDetails;
    type PayField = { label: string; value: string; emphasize?: boolean };
    const primary: PayField[] = (
      [
        { label: 'Account name', value: pd.accountName },
        { label: 'Bank', value: pd.bank },
        { label: 'Account no.', value: pd.accountNumber, emphasize: true },
      ] as PayField[]
    ).filter((f) => Boolean(f.value?.trim()));
    const secondary: PayField[] = (
      [
        { label: 'Bank code', value: pd.bankCode },
        { label: 'Branch code', value: pd.branchCode },
        { label: 'SWIFT', value: pd.swiftCode },
      ] as PayField[]
    ).filter((f) => Boolean(f.value?.trim()));

    if (primary.length || secondary.length) {
      const padX = 22;
      const padTop = 18;
      const padBottom = 16;
      const colGap = 16;
      const innerLeft = MARGIN_X + padX;
      const innerRight = X1 - padX;
      const innerW = innerRight - innerLeft;
      const purpose = pd.purposeTitle?.trim() ?? '';
      const terms = data.dueDate
        ? `Please pay by ${longDate(data.dueDate)} and quote invoice no. ${data.documentNumber} as your payment reference.`
        : `Please quote invoice no. ${data.documentNumber} as your payment reference.`;
      const purposeLines = purpose ? wrapToWidth(clean(purpose), sans, 8, innerW) : [];
      const termsLines = wrapToWidth(clean(terms), sans, 8.2, innerW);

      const valueSize = (f: PayField) => (f.emphasize ? 10.5 : 9.4);
      const labelWidth = (s: string) => {
        const t = clean(s.toUpperCase());
        const size = 6.8;
        const track = 0.9;
        return Array.from(t).reduce((w, ch) => w + sansBold.widthOfTextAtSize(ch, size) + track, -track);
      };
      const fieldWidth = (f: PayField, maxW: number) => {
        const size = valueSize(f);
        const lines = wrapToWidth(clean(f.value), sansBold, size, maxW);
        const valueW = Math.max(0, ...lines.map((l) => sansBold.widthOfTextAtSize(l, size)));
        return Math.max(labelWidth(f.label), valueW);
      };
      const colFields = [0, 1, 2].map((i) => [primary[i], secondary[i]].filter(Boolean) as PayField[]);
      const measureCap = innerW * 0.45;
      const natural = colFields.map((fields) =>
        fields.length ? Math.max(...fields.map((f) => fieldWidth(f, measureCap))) : 0,
      );
      const leftW = natural[0];
      const midW = natural[1];
      const rightW = natural[2];
      const leftX = innerLeft;
      const rightX = rightW > 0 ? innerRight - rightW : innerRight;
      const midSpaceStart = leftX + leftW;
      const midSpaceEnd = rightX;
      const midCenter = (midSpaceStart + midSpaceEnd - midW) / 2;
      const midMin = midSpaceStart + colGap;
      const midMax = midSpaceEnd - midW - colGap;
      const midX = midW > 0 ? Math.max(midMin, Math.min(midCenter, midMax)) : midSpaceStart;
      const colX = [leftX, midX, rightX];
      const colW = [
        leftW || innerW / 3,
        Math.min(midW || innerW / 3, Math.max(24, rightX - midX - colGap)),
        rightW || innerW / 3,
      ];

      const measureRow = (fields: PayField[]) => {
        if (!fields.length) return 0;
        let max = 0;
        fields.forEach((f, i) => {
          const size = valueSize(f);
          const lines = wrapToWidth(clean(f.value), sansBold, size, colW[i] ?? innerW / 3);
          max = Math.max(max, 10 + lines.length * (size + 2.5));
        });
        return max;
      };
      const primaryH = measureRow(primary);
      const secondaryH = measureRow(secondary);
      const headingH = 12;
      const purposeH = purposeLines.length ? purposeLines.length * 11 + 4 : 0;
      const termsH = 12 + termsLines.length * 11;
      const panelH =
        padTop +
        headingH +
        purposeH +
        16 +
        primaryH +
        (secondaryH ? 12 + secondaryH : 0) +
        termsH +
        padBottom;

      need(panelH + 24);
      const panelTop = cur.y;
      cur.page.drawRectangle({
        x: MARGIN_X,
        y: panelTop - panelH,
        width: CW,
        height: panelH,
        color: PANEL,
      });
      cur.page.drawRectangle({
        x: MARGIN_X,
        y: panelTop - 1.2,
        width: CW,
        height: 1.2,
        color: ACCENT,
      });

      const contentX = innerLeft;
      let py = panelTop - padTop;
      label(cur.page, 'Payment details', contentX, py);
      py -= headingH;
      for (const l of purposeLines) {
        text(cur.page, l, contentX, py, 8, sans, STONE);
        py -= 11;
      }
      py -= purposeLines.length ? 8 : 4;

      const drawRow = (fields: PayField[], y: number) => {
        fields.forEach((f, i) => {
          const x = colX[i] ?? contentX;
          const width = colW[i] ?? innerW / 3;
          label(cur.page, f.label, x, y);
          const size = valueSize(f);
          const lines = wrapToWidth(clean(f.value), sansBold, size, width);
          let vy = y - 13;
          for (const l of lines) {
            text(cur.page, l, x, vy, size, sansBold, INK);
            vy -= size + 2.5;
          }
        });
      };

      drawRow(primary, py);
      py -= primaryH;
      if (secondaryH) {
        py -= 12;
        drawRow(secondary, py);
        py -= secondaryH;
      }

      py -= 10;
      hRule(cur.page, py, contentX, innerRight, 0.5, LINE);
      py -= 14;
      for (const l of termsLines) {
        text(cur.page, l, contentX, py, 8.2, sans, STONE);
        py -= 11;
      }

      cur.y = panelTop - panelH - 18;
    }
  }

  /* ---------- footer on every page ---------- */

  const footerText = (b.documentFooter ?? '').trim();
  const multiPage = pages.length > 1;
  pages.forEach((page, i) => {
    const lineY = 46;
    if (footerText || multiPage) hRule(page, lineY, MARGIN_X, X1, 0.5, LINE);
    if (footerText) {
      const lines = wrapToWidth(clean(footerText), displayItalic, 9, CW).slice(0, 2);
      let fy = lineY - 13;
      for (const l of lines) {
        const w = displayItalic.widthOfTextAtSize(l, 9);
        page.drawText(l, { x: W / 2 - w / 2, y: fy, size: 9, font: displayItalic, color: INK });
        fy -= 11;
      }
    }
    if (multiPage) {
      const s = `Page ${i + 1} of ${pages.length}`;
      const w = sans.widthOfTextAtSize(s, 7);
      page.drawText(s, { x: W / 2 - w / 2, y: 18, size: 7, font: sans, color: STONE });
    }
  });

  return doc.save();
}
