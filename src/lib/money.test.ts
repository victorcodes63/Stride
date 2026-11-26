import { describe, expect, it } from 'vitest';
import { addCents, centsToKes, kesToCents, roundKes } from './money';

describe('money cents', () => {
  it('round-trips common Kenyan amounts', () => {
    expect(kesToCents(85000)).toBe(8_500_000);
    expect(centsToKes(8_500_000)).toBe(85000);
    expect(kesToCents(0.1 + 0.2)).toBe(30);
  });

  it('adds in integer cents', () => {
    expect(centsToKes(addCents(kesToCents(10.1), kesToCents(0.2)))).toBe(10.3);
  });

  it('roundKes matches 2dp statutory rounding', () => {
    expect(roundKes(1.005)).toBe(1.01);
    expect(roundKes('2400.00')).toBe(2400);
  });
});
