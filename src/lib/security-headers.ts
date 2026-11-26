import type { NextResponse } from 'next/server';

const SAME_ORIGIN_PDF =
  /^\/api\/accounts\/(?:invoices|credit-notes)\/[^/]+\/pdf(?:\/|$)/;

export function isSameOriginFramablePdf(pathname: string): boolean {
  return SAME_ORIGIN_PDF.test(pathname);
}

/** Baseline security headers for all app responses (middleware). */
export function applySecurityHeaders(
  response: NextResponse,
  options?: { allowSameOriginFrame?: boolean },
): NextResponse {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set(
    'X-Frame-Options',
    options?.allowSameOriginFrame ? 'SAMEORIGIN' : 'DENY',
  );
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  response.headers.set('X-DNS-Prefetch-Control', 'off');

  if (process.env.NODE_ENV === 'production') {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=63072000; includeSubDomains; preload',
    );
  }

  return response;
}
