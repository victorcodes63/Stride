/**
 * Embed Plus Jakarta Sans in PDFs so invoices match the product typeface.
 * Files live in `src/lib/fonts/plus-jakarta-sans/` (SIL OFL). Falls back to
 * Helvetica if the TTFs are missing or fontkit fails to register.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkitNs from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';

function resolveFontkit(mod: Record<string, unknown>) {
  const candidate = (mod.default ?? mod) as { create?: unknown };
  if (typeof candidate.create === 'function') {
    return candidate as { create: (buffer: Uint8Array, postscriptName?: string) => unknown };
  }
  throw new Error('@pdf-lib/fontkit has no create()');
}

const fontkit = resolveFontkit(fontkitNs as unknown as Record<string, unknown>);

export type StridePdfFonts = {
  sans: PDFFont;
  sansBold: PDFFont;
  sansItalic: PDFFont;
  source: 'jakarta' | 'helvetica';
};

const FILE_NAMES = {
  regular: 'PlusJakartaSans-Regular.ttf',
  bold: 'PlusJakartaSans-Bold.ttf',
  italic: 'PlusJakartaSans-Italic.ttf',
} as const;

let bytesCache: { regular: Uint8Array; bold: Uint8Array; italic: Uint8Array } | null = null;

function fontDirCandidates(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [
    path.join(here, 'fonts/plus-jakarta-sans'),
    path.join(process.cwd(), 'src/lib/fonts/plus-jakarta-sans'),
    path.join(process.cwd(), 'lib/fonts/plus-jakarta-sans'),
  ];
}

async function readFontFile(fileName: string): Promise<Uint8Array> {
  const errors: string[] = [];
  for (const dir of fontDirCandidates()) {
    const filePath = path.join(dir, fileName);
    try {
      return await readFile(filePath);
    } catch (err) {
      errors.push(`${filePath}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`Plus Jakarta Sans not found (${fileName}). Tried:\n${errors.join('\n')}`);
}

async function loadJakartaBytes() {
  if (bytesCache) return bytesCache;
  const [regular, bold, italic] = await Promise.all([
    readFontFile(FILE_NAMES.regular),
    readFontFile(FILE_NAMES.bold),
    readFontFile(FILE_NAMES.italic),
  ]);
  bytesCache = { regular, bold, italic };
  return bytesCache;
}

export async function embedStrideSansFonts(doc: PDFDocument): Promise<StridePdfFonts> {
  try {
    const bytes = await loadJakartaBytes();
    doc.registerFontkit(fontkit as Parameters<PDFDocument['registerFontkit']>[0]);
    const [sans, sansBold, sansItalic] = await Promise.all([
      doc.embedFont(bytes.regular, { subset: true }),
      doc.embedFont(bytes.bold, { subset: true }),
      doc.embedFont(bytes.italic, { subset: true }),
    ]);
    return { sans, sansBold, sansItalic, source: 'jakarta' };
  } catch (err) {
    console.warn('[pdf-stride-fonts] Plus Jakarta Sans unavailable, using Helvetica', err);
    const [sans, sansBold, sansItalic] = await Promise.all([
      doc.embedFont(StandardFonts.Helvetica),
      doc.embedFont(StandardFonts.HelveticaBold),
      doc.embedFont(StandardFonts.HelveticaOblique),
    ]);
    return { sans, sansBold, sansItalic, source: 'helvetica' };
  }
}
