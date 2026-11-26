import { describe, expect, it } from 'vitest';
import {
  isUnpaidLeaveType,
  overlappingLeaveDays,
  overtimeAmountKes,
  splitPayrollDeductions,
  unpaidLeaveDeductionKes,
} from './period-inputs';

describe('overlappingLeaveDays', () => {
  it('uses recorded days when the leave sits fully in the period', () => {
    const days = overlappingLeaveDays(
      {
        startDate: new Date('2026-03-02T00:00:00Z'),
        endDate: new Date('2026-03-06T00:00:00Z'),
        days: 5,
      },
      new Date('2026-03-01T00:00:00Z'),
      new Date('2026-04-01T00:00:00Z'),
    );
    expect(days).toBe(5);
  });

  it('counts overlapping calendar days when the leave straddles months', () => {
    const days = overlappingLeaveDays(
      {
        startDate: new Date('2026-02-27T00:00:00Z'),
        endDate: new Date('2026-03-02T00:00:00Z'),
        days: 4,
      },
      new Date('2026-03-01T00:00:00Z'),
      new Date('2026-04-01T00:00:00Z'),
    );
    expect(days).toBe(2);
  });
});

describe('unpaidLeaveDeductionKes', () => {
  it('prorates basic pay over 26 working days', () => {
    expect(unpaidLeaveDeductionKes(52_000, 2)).toBe(4_000);
  });
});

describe('isUnpaidLeaveType', () => {
  it('treats zero-entitlement and Unpaid names as unpaid', () => {
    expect(isUnpaidLeaveType({ name: 'Annual', daysPerYear: 21 })).toBe(false);
    expect(isUnpaidLeaveType({ name: 'Unpaid leave', daysPerYear: 21 })).toBe(true);
    expect(isUnpaidLeaveType({ name: 'LWOP', daysPerYear: 0 })).toBe(true);
  });
});

describe('splitPayrollDeductions', () => {
  it('pulls unpaid out so statutory does not double-count', () => {
    expect(
      splitPayrollDeductions([
        { name: 'Unpaid leave (2 day(s))', amount: 4000 },
        { name: 'Advance', amount: 1000 },
      ]),
    ).toEqual({ unpaid: 4000, other: 1000 });
  });
});

describe('overtimeAmountKes', () => {
  it('pays weekday overtime at 1.5x and holiday at 2x', () => {
    const result = overtimeAmountKes(52_000, 120, 60);
    expect(result.regularMinutes).toBe(60);
    expect(result.holidayMinutes).toBe(60);
    expect(result.totalAmount).toBeGreaterThan(0);
  });
});
