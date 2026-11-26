import type { NextRequest } from 'next/server';
import { GET as servePdf } from '../route';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; filename: string }> },
) {
  const { id } = await context.params;
  return servePdf(request, { params: Promise.resolve({ id }) });
}
