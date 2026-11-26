/**
 * Canonical money type: integer minor units (cents). Convert at the DB/view
 * boundary. Never accumulate with floats.
 */

export type Cents = number;

export function kesToCents(kes: number | string | null | undefined): Cents {
  const n = typeof kes === 'number' ? kes : Number(kes ?? 0);
  if (!Number.isFinite(n)) return 0;
  // 1.005 must become 101 cents (half-up), which raw `n * 100` cannot do in IEEE floats.
  return Math.round(n * 100 + 1e-6);
}

export function centsToKes(cents: Cents): number {
  return Math.round(cents) / 100;
}

export function addCents(...parts: Cents[]): Cents {
  return parts.reduce((sum, part) => sum + Math.round(part || 0), 0);
}

export function formatKesFromCents(cents: Cents, locale = 'en-KE'): string {
  return centsToKes(cents).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Round a KES amount through cents so 0.1 + 0.2 style drift cannot accumulate. */
export function roundKes(kes: number | string | null | undefined): number {
  return centsToKes(kesToCents(kes));
}
