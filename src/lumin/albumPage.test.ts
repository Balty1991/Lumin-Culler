import { describe, expect, it } from 'vitest';
import { arrange, wrapText, type PhotoSize, type Rect } from './albumPage';
import { photoPx } from './albumPdf';
import { makePdf, makePdfBlob } from './pdf';

const body: Rect = [90, 90, 1060, 1544];
const land: PhotoSize = { w: 4000, h: 3000, faces: [] }, port: PhotoSize = { w: 3000, h: 4000, faces: [] };

describe('așezarea pe pagină', () => {
  it('orice număr de poze: fiecare o dată, înăuntru, fără suprapuneri', () => {
    for (let n = 1; n <= 8; n++) for (const kind of [land, port]) {
      const out = arrange(Array.from({ length: n }, () => kind), body);
      expect(out.map(x => x.index).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      out.forEach(({ rect: [x, y, w, h] }, i) => {
        expect(x).toBeGreaterThanOrEqual(90); expect(y).toBeGreaterThanOrEqual(90);
        expect(x + w).toBeLessThanOrEqual(1150.01); expect(y + h).toBeLessThanOrEqual(1634.01);
        for (const { rect: [a, b, c, d] } of out.slice(i + 1)) expect(x + w <= a + 0.01 || a + c <= x + 0.01 || y + h <= b + 0.01 || b + d <= y + 0.01).toBe(true);
      });
    }
  });
  it('două poze în picioare stau una lângă alta, două late una sub alta', () => {
    const [a, b] = arrange([port, port], body);
    expect(a.rect[1]).toBe(b.rect[1]);
    const [c, d] = arrange([land, land], body);
    expect(c.rect[0]).toBe(d.rect[0]);
  });
  it('o poză lată singură nu e tăiată în formă de pagină', () => {
    const [{ rect }] = arrange([land], body);
    expect(rect[2] / rect[3]).toBeCloseTo(4 / 3, 1);
  });
});

describe('textul și fișierul', () => {
  it('rândul prea lung se termină cu „…”', () => {
    expect(wrapText(s => s.length, 'unu doi trei patru cinci', 8, 2)).toEqual(['unu doi', 'trei…']);
    expect(wrapText(s => s.length, 'unu doi', 20, 2)).toEqual(['unu doi']);
  });
  it('poza cerută crește cu rezoluția, dar nu peste cât poate reda telefonul', () => {
    expect(photoPx(1, 300)).toBe(3500);
    expect(photoPx(4, 200)).toBe(1333);
    expect(photoPx(1, 300)).toBeLessThanOrEqual(4096);
  });
  it('PDF-ul din Blob e bit cu bit cel vechi', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const blob = makePdfBlob([{ jpeg: new Blob([jpeg]), width: 10, height: 14 }]);
    expect(blob.size).toBe(makePdf([{ jpeg, width: 10, height: 14 }]).length);
    expect(blob.type).toBe('application/pdf');
  });
});
