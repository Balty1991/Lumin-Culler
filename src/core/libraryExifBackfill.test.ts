// Umplerea fusului capturii pentru biblioteca veche: reciteste capul
// originalului pastrat si corecteaza capturedAt + capturedOffsetMin doar
// cand EXIF-ul are decalajul. Baza e mocata in memorie, ca la
// libraryHashBackfill.test.ts — Blob-urile fake-indexeddb nu supravietuiesc
// citirii, deci testul real de persistenta nu poate folosi polyfill-ul.
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row { id: string; capturedAt?: number; capturedAtExact?: boolean; capturedOffsetMin?: number; exifTzChecked?: boolean }
const photos = new Map<string, Row>();
const originals = new Map<string, { photoId: string; blob: Blob }>();

vi.mock('./db', () => ({
  db: {
    photos: {
      each: async (cb: (p: Row) => void) => { for (const p of photos.values()) cb(p); },
      update: async (id: string, changes: Partial<Row>) => {
        const row = photos.get(id);
        if (row) Object.assign(row, changes);
      }
    },
    originals: {
      get: async (id: string) => originals.get(id),
      toCollection: () => ({ primaryKeys: async () => [...originals.keys()] })
    }
  }
}));
vi.mock('./userIdle', () => ({ waitForUserIdle: async () => undefined }));

import { backfillLibraryExifTz } from './libraryExifBackfill';

/** Acelasi JPEG minim ca in exifParser.test.ts: DateTimeOriginal + OffsetTimeOriginal. */
function jpegWithDateAndOffset(dateStr: string, offsetStr: string): Blob {
  const dateBytes = new TextEncoder().encode(dateStr + '\0');
  const offBytes = new TextEncoder().encode(offsetStr + '\0');
  const DATA_START = 56;
  const tiff = new Uint8Array(DATA_START + dateBytes.length + offBytes.length);
  const tv = new DataView(tiff.buffer);
  tiff[0] = 0x49; tiff[1] = 0x49;
  tv.setUint16(2, 0x002a, true);
  tv.setUint32(4, 8, true);
  tv.setUint16(8, 1, true);
  tv.setUint16(10, 0x8769, true);
  tv.setUint16(12, 4, true);
  tv.setUint32(14, 1, true);
  tv.setUint32(18, 26, true);
  tv.setUint32(22, 0, true);
  tv.setUint16(26, 2, true);
  tv.setUint16(28, 0x9003, true);
  tv.setUint16(30, 2, true);
  tv.setUint32(32, dateBytes.length, true);
  tv.setUint32(36, DATA_START, true);
  tv.setUint16(40, 0x9011, true);
  tv.setUint16(42, 2, true);
  tv.setUint32(44, offBytes.length, true);
  tv.setUint32(48, DATA_START + dateBytes.length, true);
  tv.setUint32(52, 0, true);
  tiff.set(dateBytes, DATA_START);
  tiff.set(offBytes, DATA_START + dateBytes.length);
  const app1Data = new Uint8Array(2 + 6 + tiff.length);
  new DataView(app1Data.buffer).setUint16(0, app1Data.length, false);
  app1Data.set([0x45, 0x78, 0x69, 0x66, 0, 0], 2);
  app1Data.set(tiff, 8);
  return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, ...app1Data, 0xff, 0xd9])], { type: 'image/jpeg' });
}

beforeEach(() => { photos.clear(); originals.clear(); localStorage.clear(); });

describe('backfillLibraryExifTz', () => {
  it('corecteaza o poza veche din originalul pastrat: capturedAt adevarat + fus salvat', async () => {
    photos.set('p1', { id: 'p1', capturedAt: new Date(2024, 6, 15, 23, 30).getTime(), capturedAtExact: true });
    originals.set('p1', { photoId: 'p1', blob: jpegWithDateAndOffset('2024:07:15 23:30:00', '+09:00') });
    const done = await backfillLibraryExifTz();
    expect(done).toBe(1);
    expect(photos.get('p1')?.capturedOffsetMin).toBe(540);
    expect(photos.get('p1')?.capturedAt).toBe(Date.UTC(2024, 6, 15, 23, 30, 0) - 540 * 60_000);
  });

  it('sare pozele fara original, fara data EXIF sau deja corectate; a doua trecere in aceeasi zi nu mai ruleaza', async () => {
    photos.set('fara-original', { id: 'fara-original', capturedAt: 1, capturedAtExact: true });
    photos.set('fara-exif', { id: 'fara-exif', capturedAt: 1, capturedAtExact: false });
    originals.set('fara-exif', { photoId: 'fara-exif', blob: jpegWithDateAndOffset('2024:07:15 23:30:00', '+09:00') });
    photos.set('deja', { id: 'deja', capturedAt: 1, capturedAtExact: true, capturedOffsetMin: 120 });
    originals.set('deja', { photoId: 'deja', blob: jpegWithDateAndOffset('2024:07:15 23:30:00', '+09:00') });
    expect(await backfillLibraryExifTz()).toBe(0);
    expect(photos.get('deja')?.capturedOffsetMin).toBe(120);
    // marcajul de ultima rulare opreste trecerea repetata in aceeasi zi
    photos.set('p9', { id: 'p9', capturedAt: 1, capturedAtExact: true });
    originals.set('p9', { photoId: 'p9', blob: jpegWithDateAndOffset('2024:07:15 23:30:00', '+09:00') });
    expect(await backfillLibraryExifTz(Date.now() + 1000)).toBe(0);
    expect(photos.get('p9')?.capturedOffsetMin).toBeUndefined();
  });

  it('o poza citita fara fus e marcata si nu mai consuma bugetul in zilele urmatoare', async () => {
    const plain = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    photos.set('fara-fus', { id: 'fara-fus', capturedAt: 1, capturedAtExact: true });
    originals.set('fara-fus', { photoId: 'fara-fus', blob: plain });
    expect(await backfillLibraryExifTz(1_000)).toBe(0);
    expect(photos.get('fara-fus')?.exifTzChecked).toBe(true);
    // a doua zi: poza marcata nu mai e tinta; una noua cu fus se corecteaza
    photos.set('cu-fus', { id: 'cu-fus', capturedAt: 1, capturedAtExact: true });
    originals.set('cu-fus', { photoId: 'cu-fus', blob: jpegWithDateAndOffset('2024:07:15 23:30:00', '+02:00') });
    expect(await backfillLibraryExifTz(1_000 + 25 * 3600 * 1000)).toBe(1);
    expect(photos.get('cu-fus')?.capturedOffsetMin).toBe(120);
  });
});
