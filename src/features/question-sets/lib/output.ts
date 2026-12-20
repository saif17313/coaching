"use client";
/** Print and PDF export for generated A4 page images (JPEG data URLs). No extra dependency. */

function dataUrlBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function toJpeg(url: string): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  let jpeg = url;
  if (!url.startsWith("data:image/jpeg")) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    jpeg = c.toDataURL("image/jpeg", 0.92);
  }
  return { bytes: dataUrlBytes(jpeg), w: img.naturalWidth, h: img.naturalHeight };
}

/**
 * A minimal PDF written a page at a time: each page is one JPEG embedded as-is (DCTDecode) on an A4
 * sheet. Pages are kept only as their compressed bytes, so a long PDF needs little memory.
 */
export class PdfWriter {
  private enc = new TextEncoder();
  private chunks: Uint8Array[] = [];
  private offsets: number[] = [];
  private pos = 0;
  private pages = 0;
  private static A4W = 595.28;
  private static A4H = 841.89;

  constructor() {
    this.push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  }

  private push(d: Uint8Array | string) {
    const b = typeof d === "string" ? this.enc.encode(d) : d;
    this.chunks.push(b);
    this.pos += b.length;
  }

  private obj(n: number, body: () => void) {
    this.offsets[n] = this.pos;
    this.push(`${n} 0 obj\n`);
    body();
    this.push("\nendobj\n");
  }

  /** Number of pages added so far. */
  get pageCount() {
    return this.pages;
  }

  /** Bytes written so far (about the size of the finished file). */
  get size() {
    return this.pos;
  }

  /** Adds a page holding this JPEG; `gray` when it was encoded with one channel. */
  addJpeg(bytes: Uint8Array, w: number, h: number, gray = false) {
    // objects: 1 catalog, 2 pages, then per page: page, content, image
    const p = 3 + this.pages * 3;
    const { A4W, A4H } = PdfWriter;
    this.obj(p, () =>
      this.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4W} ${A4H}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`),
    );
    const content = `q ${A4W} 0 0 ${A4H} 0 0 cm /Im0 Do Q`;
    this.obj(p + 1, () => this.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    this.obj(p + 2, () => {
      this.push(
        `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${gray ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
      );
      this.push(bytes);
      this.push("\nendstream");
    });
    this.pages++;
  }

  /** The finished file. The writer can't be used after this. */
  finish(): Blob {
    const n = this.pages;
    this.obj(1, () => this.push("<< /Type /Catalog /Pages 2 0 R >>"));
    const kids = Array.from({ length: n }, (_, i) => `${3 + i * 3} 0 R`).join(" ");
    this.obj(2, () => this.push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
    const total = 3 + n * 3;
    const xref = this.pos;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += `${String(this.offsets[i]).padStart(10, "0")} 00000 n \n`;
    this.push(x);
    this.push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const blob = new Blob(this.chunks as BlobPart[], { type: "application/pdf" });
    this.chunks = [];
    return blob;
  }
}

/** A minimal PDF: one A4 page per image, the JPEG embedded as-is (DCTDecode). */
export async function pagesToPdf(urls: string[]): Promise<Blob> {
  const pdf = new PdfWriter();
  for (const u of urls) {
    const im = await toJpeg(u);
    pdf.addJpeg(im.bytes, im.w, im.h);
  }
  return pdf.finish();
}

/** The page images of a PDF written by pagesToPdf, in page order (each is a JPEG embedded as-is). */
export function pdfPageJpegs(bytes: Uint8Array): Uint8Array[] {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const out: Uint8Array[] = [];
  const re = /\/Subtype \/Image[^>]*\/Filter \/DCTDecode \/Length (\d+) >>\r?\nstream\r?\n/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const start = m.index + m[0].length;
    const len = Number(m[1]);
    if (start + len > bytes.length) break;
    out.push(bytes.slice(start, start + len));
  }
  return out;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Print A4 page images through a hidden iframe (one image per sheet, no browser margins). */
export function printPages(urls: string[]): Promise<void> {
  return new Promise((resolve) => {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(f);
    const doc = f.contentDocument!;
    doc.open();
    doc.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>print</title><style>
      @page{size:A4;margin:0}html,body{margin:0;padding:0}
      img{display:block;width:210mm;height:297mm;page-break-after:always;break-after:page}
      img:last-child{page-break-after:auto;break-after:auto}
      </style></head><body>${urls.map((u) => `<img src="${u}">`).join("")}</body></html>`,
    );
    doc.close();
    const imgs = Array.from(doc.images);
    Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => ((i.onload = r), (i.onerror = r)))))).then(() => {
      const w = f.contentWindow!;
      const cleanup = () => {
        setTimeout(() => f.remove(), 500);
        resolve();
      };
      w.addEventListener("afterprint", cleanup, { once: true });
      w.focus();
      w.print();
      setTimeout(cleanup, 60000);
    });
  });
}
