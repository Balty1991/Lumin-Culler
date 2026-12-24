/**
 * lumin/pdf.ts
 * Un PDF cât se poate de simplu: fiecare pagină e o singură imagine JPEG pe
 * toată pagina (A4). Paginile se desenează înainte, pe canvas, cu poze și text;
 * aici doar se pun în fișier. Fără bibliotecă: formatul pentru asta e scurt.
 */
export interface PdfPage { jpeg: Uint8Array; width: number; height: number }
/** Aceeași pagină, cu imaginea ținută ca Blob: browserul o poate lăsa pe disc, nu în memorie. */
export interface PdfSheet { jpeg: Blob; width: number; height: number }
const sizeOf = (j: Uint8Array | Blob) => ('byteLength' in j ? j.byteLength : j.size);

const A4 = { w: 595.28, h: 841.89 };
/** O imagine mai lată decât înaltă e o pagină dublă: două foi A4 una lângă alta. */
const paper = (p: { width: number; height: number }) => (p.width > p.height ? { w: A4.w * 2, h: A4.h } : A4);

function assemble<J extends Uint8Array | Blob>(pages: readonly { jpeg: J; width: number; height: number }[]): { chunks: (J | Uint8Array)[]; length: number } {
  const enc = new TextEncoder();
  const chunks: (J | Uint8Array)[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (b: J | string) => {
    const bytes = typeof b === 'string' ? enc.encode(b) : b;
    chunks.push(bytes);
    length += sizeOf(bytes);
  };
  const obj = (n: number, body: () => void) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };

  push('%PDF-1.4\n%âãÏÓ\n');
  // 1 catalog, 2 pagini; apoi pentru fiecare pagină: pagina, imaginea, conținutul.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  pages.forEach((p, i) => {
    const page = 3 + i * 3, image = page + 1, content = page + 2;
    obj(page, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${paper(p).w} ${paper(p).h}] /Resources << /XObject << /Im${i} ${image} 0 R >> >> /Contents ${content} 0 R >>`));
    obj(image, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${sizeOf(p.jpeg)} >>\nstream\n`);
      push(p.jpeg);
      push('\nendstream');
    });
    const draw = `q ${paper(p).w} 0 0 ${paper(p).h} 0 0 cm /Im${i} Do Q`;
    obj(content, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });
  const total = 3 + pages.length * 3;
  const xref = length;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  return { chunks, length };
}

/** PDF-ul ca Blob, din pagini-Blob: fără a doua copie a tuturor imaginilor în memorie. */
export function makePdfBlob(pages: readonly PdfSheet[]): Blob {
  return new Blob(assemble(pages).chunks as BlobPart[], { type: 'application/pdf' });
}

export function makePdf(pages: readonly PdfPage[]): Uint8Array {
  const { chunks, length } = assemble(pages);
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
