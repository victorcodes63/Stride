import { describe, expect, it } from 'vitest';
import { sniffPdfImageKind } from './pdf-embed-image';

describe('sniffPdfImageKind', () => {
  it('recognises JPEG SOI', () => {
    expect(sniffPdfImageKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
  });

  it('recognises PNG signature', () => {
    expect(sniffPdfImageKind(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'png',
    );
  });

  it('does not treat HTML or empty bytes as JPEG', () => {
    expect(sniffPdfImageKind(new TextEncoder().encode('<!doctype html>'))).toBe('unknown');
    expect(sniffPdfImageKind(new Uint8Array())).toBe('unknown');
  });
});
