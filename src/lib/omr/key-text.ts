/** Reads a typed key like "কখগঘ", "abcd", "1234" or "a b - d" (- or 0 = not counted). */
export function parseKeyText(text: string): Array<number | null> {
  const map: Record<string, number | null> = {
    "ক": 0, "খ": 1, "গ": 2, "ঘ": 3,
    a: 0, b: 1, c: 2, d: 3, A: 0, B: 1, C: 2, D: 3,
    "1": 0, "2": 1, "3": 2, "4": 3,
    "১": 0, "২": 1, "৩": 2, "৪": 3,
    "-": null, "0": null, "০": null, "_": null, "?": null,
  };
  const out: Array<number | null> = [];
  for (const ch of Array.from(text)) {
    if (Object.prototype.hasOwnProperty.call(map, ch)) out.push(map[ch]);
  }
  return out;
}

