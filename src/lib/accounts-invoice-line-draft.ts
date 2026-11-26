/** Draft invoice line with unit price × quantity → ex-VAT line total. */

export const INVOICE_LINE_UNIT_SUGGESTIONS = ['hrs', 'days', 'months', 'pcs', 'lot'] as const;

export type InvoiceLineDraft = {
  item: string;
  /** Unit price ex-VAT (not line total). */
  amountExVat: string;
  quantity: string;
  unit: string;
  description: string;
};

export type InvoiceLinePayload = {
  item: string;
  description?: string;
  quantity: number;
  unit?: string;
  unitPriceExVat: number;
  amountExVat: number;
};

export type ParsedInvoiceLine = {
  item: string;
  description: string | null;
  quantity: number;
  unit: string | null;
  unitPriceExVat: number;
  amountExVat: number;
};

export function emptyInvoiceLineDraft(): InvoiceLineDraft {
  return { item: '', amountExVat: '', quantity: '1', unit: '', description: '' };
}

export function parseInvoiceLineQuantity(raw: string | undefined): number {
  const trimmed = raw?.trim();
  if (!trimmed) return 1;
  const n = parseFloat(trimmed);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function hasOwnPresent(r: Record<string, unknown>, key: string): boolean {
  if (!(key in r)) return false;
  const v = r[key];
  return v != null && v !== '';
}

function hasAtMostDecimals(n: number, places: number): boolean {
  const scaled = n * 10 ** places;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

/** Line total ex-VAT = unit price × quantity (2 dp). */
export function lineTotalExVat(unitPriceStr: string, quantityStr?: string): number | null {
  const unit = parseFloat(unitPriceStr);
  const qty = parseInvoiceLineQuantity(quantityStr);
  if (!Number.isFinite(unit) || unit <= 0) return null;
  return round2(unit * qty);
}

export function invoiceLineDraftsToAmounts(
  lines: Pick<InvoiceLineDraft, 'amountExVat' | 'quantity'>[],
): { amountExVat: number }[] {
  return lines
    .map((l) => {
      const total = lineTotalExVat(l.amountExVat, l.quantity);
      if (total === null) return null;
      return { amountExVat: total };
    })
    .filter(Boolean) as { amountExVat: number }[];
}

export function invoiceLineDraftsToPayload(lines: InvoiceLineDraft[]): InvoiceLinePayload[] {
  return lines
    .map((l) => {
      const item = l.item.trim();
      const total = lineTotalExVat(l.amountExVat, l.quantity);
      const unitPrice = parseFloat(l.amountExVat);
      if (!item || total === null || !Number.isFinite(unitPrice) || unitPrice <= 0) return null;
      const description = l.description.trim();
      const unit = l.unit.trim();
      return {
        item,
        quantity: parseInvoiceLineQuantity(l.quantity),
        unitPriceExVat: round2(unitPrice),
        amountExVat: total,
        ...(description ? { description } : {}),
        ...(unit ? { unit } : {}),
      };
    })
    .filter(Boolean) as InvoiceLinePayload[];
}

export function invoiceLineDraftFromSaved(line: {
  item: string;
  description?: string | null;
  amountExVat: string | number;
  quantity?: string | number | null;
  unit?: string | null;
  unitPriceExVat?: string | number | null;
}): InvoiceLineDraft {
  const storedPrice =
    line.unitPriceExVat != null && line.unitPriceExVat !== ''
      ? Number(line.unitPriceExVat)
      : Number(line.amountExVat);
  const qty = line.quantity != null && line.quantity !== '' ? Number(line.quantity) : 1;
  return {
    item: line.item,
    description: line.description ?? '',
    amountExVat: Number.isFinite(storedPrice) ? String(storedPrice) : String(line.amountExVat),
    quantity: Number.isFinite(qty) && qty > 0 ? String(qty) : '1',
    unit: line.unit?.trim() ?? '',
  };
}

/**
 * Parse a POST/PATCH invoice (or credit-note) line.
 * If unitPriceExVat is present, amountExVat is computed as round2(unitPrice × quantity)
 * and any client-sent total is ignored. If only amountExVat is present, quantity is 1
 * and unitPriceExVat equals that amount (legacy callers).
 */
export function parseInvoiceLineInput(
  row: unknown,
): { ok: true; line: ParsedInvoiceLine } | { ok: false; error: string } {
  if (!row || typeof row !== 'object') {
    return { ok: false, error: 'Invalid line item.' };
  }
  const r = row as Record<string, unknown>;
  const item = typeof r.item === 'string' ? r.item.trim() : '';
  if (!item) {
    return { ok: false, error: 'Each line must have an item description.' };
  }

  const description =
    r.description != null && typeof r.description === 'string' ? r.description.trim() || null : null;

  let unit: string | null = null;
  if (hasOwnPresent(r, 'unit')) {
    if (typeof r.unit !== 'string') {
      return { ok: false, error: 'unit must be a short label (max 16 characters).' };
    }
    const trimmed = r.unit.trim();
    if (trimmed.length > 16) {
      return { ok: false, error: 'unit can be at most 16 characters.' };
    }
    unit = trimmed || null;
  }

  if (hasOwnPresent(r, 'unitPriceExVat')) {
    const unitPriceRaw = parseFiniteNumber(r.unitPriceExVat);
    if (unitPriceRaw == null || unitPriceRaw <= 0) {
      return { ok: false, error: 'Each line must have a positive unit price (ex-VAT).' };
    }
    let quantity = 1;
    if (hasOwnPresent(r, 'quantity')) {
      const q = parseFiniteNumber(r.quantity);
      if (q == null || q <= 0) {
        return { ok: false, error: 'quantity must be greater than 0.' };
      }
      if (!hasAtMostDecimals(q, 3)) {
        return { ok: false, error: 'quantity can have at most 3 decimal places.' };
      }
      quantity = q;
    }
    const unitPriceExVat = round2(unitPriceRaw);
    return {
      ok: true,
      line: {
        item,
        description,
        quantity,
        unit,
        unitPriceExVat,
        amountExVat: round2(unitPriceExVat * quantity),
      },
    };
  }

  const amountRaw = parseFiniteNumber(r.amountExVat);
  if (amountRaw == null || amountRaw <= 0) {
    return { ok: false, error: 'Each line must have a positive amount (ex-VAT).' };
  }
  const amountExVat = round2(amountRaw);
  return {
    ok: true,
    line: {
      item,
      description,
      quantity: 1,
      unit,
      unitPriceExVat: amountExVat,
      amountExVat,
    },
  };
}
