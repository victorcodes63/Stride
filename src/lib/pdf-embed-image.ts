import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { PDFDocument, PDFImage } from 'pdf-lib';

/** Detect PNG/JPEG from magic bytes so a wrong Content-Type cannot crash PDF generation. */
export function sniffPdfImageKind(bytes: Uint8Array): 'jpg' | 'png' | 'unknown' {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png';
  }
  return 'unknown';
}

async function embedWithFallback(doc: PDFDocument, bytes: Uint8Array): Promise<PDFImage | null> {
  const kind = sniffPdfImageKind(bytes);
  const order: Array<'jpg' | 'png'> =
    kind === 'jpg' ? ['jpg', 'png'] : kind === 'png' ? ['png', 'jpg'] : ['png', 'jpg'];
  for (const next of order) {
    try {
      return next === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    } catch {
      continue;
    }
  }
  return null;
}

/** Embed a tenant logo from a public path or remote URL into a PDF document. */
export async function embedImageFromUrl(doc: PDFDocument, logoUrl: string) {
  if (!logoUrl.trim()) return null;

  try {
    let bytes: Buffer;
    if (logoUrl.startsWith('/')) {
      const path = join(process.cwd(), 'public', logoUrl.replace(/^\//, ''));
      if (!existsSync(path)) return null;
      bytes = readFileSync(path);
    } else if (logoUrl.startsWith('http')) {
      const res = await fetch(logoUrl);
      if (!res.ok) return null;
      bytes = Buffer.from(await res.arrayBuffer());
    } else {
      return null;
    }

    return await embedWithFallback(doc, bytes);
  } catch {
    return null;
  }
}
