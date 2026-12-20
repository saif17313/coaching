/**
 * The 32-cell code strip the scanner app already reads on question papers
 * (lib/core/paper/code_strip.dart in the omr-scanner repo). The CQ strip
 * prints the same strip so the app can tell which exam a strip belongs to.
 *
 * cells 0-1 = 1 0 (start guard) · 2-21 code (20 bits, most significant first)
 * · 22-23 set index (2 bits) · 24-29 CRC-6 of cells 2-23 (x^6 + x + 1, start 0)
 * · 30-31 = 0 1 (end guard).
 *
 * Same rules as stripBits / decodeStrip in src/features/question-sets/lib/scan.ts.
 * That file is a client module, so the server keeps its own copy here.
 */

export const CODE_STRIP_CELLS = 32;
export const MAX_STRIP_CODE = 0xfffff;

export function crc6(bits: number[]): number {
  let crc = 0;
  for (const b of bits) {
    const top = (crc >> 5) & 1;
    crc = (crc << 1) & 0x3f;
    if (top ^ b) crc ^= 0x03;
  }
  return crc;
}

export function stripBits(code: number, setIndex = 0): number[] {
  if (!Number.isInteger(code) || code < 1 || code > MAX_STRIP_CODE) throw new Error("strip code out of range");
  if (!Number.isInteger(setIndex) || setIndex < 0 || setIndex > 3) throw new Error("set index out of range");
  const data: number[] = [];
  for (let i = 19; i >= 0; i--) data.push((code >> i) & 1);
  data.push((setIndex >> 1) & 1, setIndex & 1);
  const c = crc6(data);
  const check: number[] = [];
  for (let i = 5; i >= 0; i--) check.push((c >> i) & 1);
  return [1, 0, ...data, ...check, 0, 1];
}

/** Inverse of stripBits (the app applies the same rules). */
export function decodeStrip(bits: number[]): { code: number; setIndex: number } | null {
  if (bits.length !== CODE_STRIP_CELLS || bits[0] !== 1 || bits[1] !== 0 || bits[30] !== 0 || bits[31] !== 1) return null;
  const data = bits.slice(2, 24);
  const check = bits.slice(24, 30).reduce((v, b) => (v << 1) | b, 0);
  if (crc6(data) !== check) return null;
  const code = data.slice(0, 20).reduce((v, b) => (v << 1) | b, 0);
  if (code === 0) return null;
  return { code, setIndex: (data[20] << 1) | data[21] };
}
