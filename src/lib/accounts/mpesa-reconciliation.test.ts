import { describe, expect, it } from 'vitest';
import { matchMpesaReferences, unmatchedKes } from './mpesa-reconciliation';

describe('mpesa reconciliation', () => {
  it('matches receipts to disbursement refs case-insensitively', () => {
    const matches = matchMpesaReferences(
      [{ lineId: 'l1', providerRef: 'ql12ab34cd' }],
      [{ paymentId: 'p1', reference: 'QL12AB34CD' }],
    );
    expect(matches.get('p1')).toBe('l1');
  });

  it('computes unmatched receipt balance in cents-safe KES', () => {
    expect(unmatchedKes(100.1, 0.2)).toBe(99.9);
    expect(unmatchedKes(50, 50)).toBe(0);
  });
});
