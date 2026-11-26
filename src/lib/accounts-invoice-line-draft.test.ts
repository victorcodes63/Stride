import { describe, expect, it } from 'vitest';
import {
  invoiceLineDraftFromSaved,
  invoiceLineDraftsToAmounts,
  invoiceLineDraftsToPayload,
  lineTotalExVat,
  parseInvoiceLineInput,
  parseInvoiceLineQuantity,
} from './accounts-invoice-line-draft';

describe('accounts-invoice-line-draft', () => {
  it('multiplies unit price by quantity for line total', () => {
    expect(lineTotalExVat('18000', '4')).toBe(72_000);
  });

  it('defaults empty quantity to 1', () => {
    expect(parseInvoiceLineQuantity('')).toBe(1);
    expect(parseInvoiceLineQuantity('   ')).toBe(1);
    expect(lineTotalExVat('18000', '')).toBe(18_000);
  });

  it('defaults invalid quantity to 1', () => {
    expect(parseInvoiceLineQuantity('-2')).toBe(1);
    expect(lineTotalExVat('18000', '')).toBe(18_000);
  });

  it('builds preview amounts from drafts', () => {
    const amounts = invoiceLineDraftsToAmounts([
      { amountExVat: '18000', quantity: '4' },
      { amountExVat: '500', quantity: '2' },
    ]);
    expect(amounts).toEqual([{ amountExVat: 72_000 }, { amountExVat: 1000 }]);
  });

  it('builds API payload with quantity, unit price, and line total', () => {
    const payload = invoiceLineDraftsToPayload([
      {
        item: 'PACIDA PSYCHOMETRICS',
        amountExVat: '18000',
        quantity: '4',
        unit: 'hrs',
        description: 'Internal',
      },
    ]);
    expect(payload).toEqual([
      {
        item: 'PACIDA PSYCHOMETRICS',
        quantity: 4,
        unit: 'hrs',
        unitPriceExVat: 18_000,
        amountExVat: 72_000,
        description: 'Internal',
      },
    ]);
  });

  it('omits empty unit from payload', () => {
    const payload = invoiceLineDraftsToPayload([
      { item: 'Website Maintenance', amountExVat: '125000', quantity: '1', unit: '', description: '' },
    ]);
    expect(payload).toEqual([
      {
        item: 'Website Maintenance',
        quantity: 1,
        unitPriceExVat: 125_000,
        amountExVat: 125_000,
      },
    ]);
  });

  it('reloads drafts from saved quantity, unit, and unit price', () => {
    expect(
      invoiceLineDraftFromSaved({
        item: 'Website Maintenance',
        description: 'Retainer',
        amountExVat: '3751.50',
        quantity: '3',
        unit: 'hrs',
        unitPriceExVat: '1250.50',
      }),
    ).toEqual({
      item: 'Website Maintenance',
      description: 'Retainer',
      amountExVat: '1250.5',
      quantity: '3',
      unit: 'hrs',
    });
  });

  it('treats a null unit price as amountExVat', () => {
    expect(
      invoiceLineDraftFromSaved({
        item: 'Legacy line',
        amountExVat: '1000',
        quantity: 1,
        unit: null,
        unitPriceExVat: null,
      }),
    ).toEqual({
      item: 'Legacy line',
      description: '',
      amountExVat: '1000',
      quantity: '1',
      unit: '',
    });
  });
});

describe('parseInvoiceLineInput', () => {
  it('computes amountExVat from unit price × quantity and ignores client total', () => {
    const parsed = parseInvoiceLineInput({
      item: 'Website Maintenance',
      quantity: 3,
      unit: 'hrs',
      unitPriceExVat: 1250.5,
      amountExVat: 99999,
    });
    expect(parsed).toEqual({
      ok: true,
      line: {
        item: 'Website Maintenance',
        description: null,
        quantity: 3,
        unit: 'hrs',
        unitPriceExVat: 1250.5,
        amountExVat: 3751.5,
      },
    });
  });

  it('treats amount-only (legacy) lines as quantity 1', () => {
    const parsed = parseInvoiceLineInput({
      item: 'Quote conversion',
      amountExVat: 18000,
      quantity: 4,
    });
    expect(parsed).toEqual({
      ok: true,
      line: {
        item: 'Quote conversion',
        description: null,
        quantity: 1,
        unit: null,
        unitPriceExVat: 18000,
        amountExVat: 18000,
      },
    });
  });

  it('rejects quantity with more than 3 decimal places', () => {
    const parsed = parseInvoiceLineInput({
      item: 'Hours',
      quantity: 1.1255,
      unitPriceExVat: 100,
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/3 decimal/);
  });

  it('rejects unit longer than 16 characters', () => {
    const parsed = parseInvoiceLineInput({
      item: 'Hours',
      unitPriceExVat: 100,
      unit: 'a-very-long-unit-label',
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/16 characters/);
  });

  it('rejects non-positive quantity and unit price', () => {
    expect(parseInvoiceLineInput({ item: 'X', quantity: 0, unitPriceExVat: 10 }).ok).toBe(false);
    expect(parseInvoiceLineInput({ item: 'X', unitPriceExVat: 0 }).ok).toBe(false);
  });
});
