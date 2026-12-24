import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import type { PhotoView } from '../state/store';
import type { AlbumRecord } from '../core/db';
import { arrange } from './albumPage';
import { albumSheets, humanFile, spanTitle, suggestLine, suggestLines, type AlbumFacts } from './monthAlbumText';
import { albumView, compose, draftAlbum, movePage, pickMonth, replacePhoto, viewIds, writeCover, writeLines, type Shape } from './monthAlbum';
import { confirmFirst, kidLine, kidStory, monthQuestion, skipQuestion, withoutBefore } from './kidStory';
import { closeUp, minuteSeconds } from './yearMinute';

let n = 0;
const p = (when: Date, extra: Partial<PhotoView> = {}): PhotoView => ({
  id: `t${++n}`, fileName: 'IMG.jpg', importedAt: 0, capturedAt: when.getTime(), personNames: ['Mia'], faceCount: 1, aiScore: 60 + (n % 20), sharpness: 80,
  status: 'selected', aiDecided: true, allEyesOpen: true, ...extra
} as unknown as PhotoView);
const dec = (d: number, extra: Partial<PhotoView> = {}, h = 12) => p(new Date(2026, 11, d, h), extra);
const tr = (k: string, o?: Record<string, string | number>) => t('ro', k, o);
const facts = (o: Partial<AlbumFacts> = {}): AlbumFacts => ({ birthdays: {}, firsts: new Map(), said: [], ...o });
const NOW = new Date(2027, 0, 3).getTime(), ID = '2026-12';

describe('rândurile propuse: doar ce se știe sigur', () => {
  it('numele puse de om și data aparatului', () => {
    expect(suggestLine([dec(12, { personNames: ['Mia', 'Luca'] })], facts(), 'ro', tr)).toBe('Mia și Luca, 12 decembrie');
    expect(suggestLine([dec(12, { personNames: [] })], facts(), 'ro', tr)).toBe('Sâmbătă, 12 decembrie');
  });
  it('fără data aparatului nu propune nimic', () => {
    expect(suggestLine([dec(12, { capturedAtExact: false })], facts(), 'ro', tr)).toBeNull();
    expect(suggestLine([dec(12), dec(13, { capturedAt: undefined })], facts(), 'ro', tr)).toBeNull();
  });
  it('un nume dintr-o singură poză din patru nu e al paginii', () => {
    const page = [dec(1, { personNames: ['Ana'] }), dec(1), dec(1), dec(1)];
    expect(suggestLine(page, facts(), 'ro', tr)).toBe('Mia, 1 decembrie');
  });
  it('ziua de naștere scrisă de om, numai chiar în ziua ei și cu el în poză', () => {
    const f = facts({ birthdays: { Mia: { day: 13, month: 12, year: 2022 } } });
    expect(suggestLine([dec(13)], f, 'ro', tr)).toBe('Mia împlinește 4 ani');
    expect(suggestLine([dec(14)], f, 'ro', tr)).toBe('Mia, 14 decembrie');
    expect(suggestLine([dec(13, { personNames: ['Luca'] })], f, 'ro', tr)).toBe('Luca, 13 decembrie');
    expect(suggestLine([dec(13)], facts({ birthdays: { Mia: { day: 13, month: 12 } } }), 'ro', tr)).toBe('La mulți ani, Mia!');
  });
  it('prima zăpadă doar după „Da”; cuvintele omului trec înaintea datei', () => {
    const snow = dec(3, { aiDescription: 'snow' });
    expect(suggestLine([snow], facts(), 'ro', tr)).toBe('Mia, 3 decembrie');
    expect(suggestLine([snow], facts({ firsts: new Map([[snow.id, { key: 'snow', name: 'Mia' }]]) }), 'ro', tr)).toBe('Prima zăpadă din pozele cu Mia');
    expect(suggestLine([dec(5)], facts({ said: [{ name: 'Mia', month: ID, line: 'A spus „fulg”.' }] }), 'ro', tr)).toBe('A spus „fulg”.');
  });
  it('se pun doar pe pagini fără rând, niciodată de două ori la fel', () => {
    const list = [dec(1), dec(2), dec(2), dec(3)];
    const rec: AlbumRecord = { id: ID, kind: 'month', title: '', pages: list.map(x => ({ photoIds: [x.id] })), removed: [], updatedAt: 0 };
    rec.pages[3].line = 'Al meu';
    const lines = suggestLines(albumView(rec, list), facts(), 'ro', tr);
    expect([...lines]).toEqual([[1, 'Mia, 2 decembrie']]);
    expect(writeLines(rec, lines, NOW).pages.map(x => x.line)).toEqual([undefined, 'Mia, 2 decembrie', undefined, 'Al meu']);
  });
});

describe('povestea lunii', () => {
  it('începe și se termină cu o poză mare, în ordinea timpului, fiecare o dată', () => {
    for (let k = 3; k <= 23; k++) {
      const list = Array.from({ length: k }, (_, i) => dec(1 + i));
      const pages = compose(list);
      expect(pages.flatMap(x => x.photoIds)).toEqual(list.map(x => x.id));
      if (k >= 5) { expect(pages[0].photoIds).toHaveLength(1); expect(pages[pages.length - 1].photoIds).toHaveLength(1); }
      expect(pages.every(x => x.photoIds.length <= 4)).toBe(true);
    }
  });
  it('cel mult o pagină dublă, doar cu o poză lată, nu prima sau ultima', () => {
    const list = Array.from({ length: 12 }, (_, i) => dec(1 + i));
    const shapes = new Map<string, Shape>(list.map((x, i) => [x.id, { ar: i % 3 === 0 ? 1.5 : 0.75 }]));
    const pages = compose(list, shapes), wide = pages.filter(x => x.look);
    expect(wide).toHaveLength(1);
    expect(shapes.get(wide[0].photoIds[0])!.ar).toBe(1.5);
    expect([0, pages.length - 1]).not.toContain(pages.indexOf(wide[0]));
    // Pusă altă poză acolo, pagina redevine una obișnuită.
    const rec: AlbumRecord = { id: ID, kind: 'month', title: '', pages, removed: [], updatedAt: 0 };
    expect(replacePhoto(rec, wide[0].photoIds[0], 'alta', NOW).pages.some(x => x.look)).toBe(false);
  });
  it('două poze aproape la fel nu intră amândouă, cât timp sunt destule', () => {
    const list = Array.from({ length: 9 }, (_, i) => dec(1 + i * 2));
    const hash = (i: number) => Array.from({ length: 64 }, (_, k) => ((k * (i + 3) * 7919) >> 3) & 1).join('');
    const shapes = new Map<string, Shape>(list.map((x, i) => [x.id, { ar: 0.75, hash: hash(i === 1 ? 0 : i) }]));
    const picks = pickMonth(list, ID, [], { shapes });
    expect(picks.filter(x => x === list[0] || x === list[1])).toHaveLength(1);
    expect(pickMonth(list.slice(0, 6), ID, [], { shapes })).toHaveLength(6);
  });
  it('omul mută pagini, dar coperta rămâne', () => {
    const rec: AlbumRecord = { id: ID, kind: 'month', title: '', pages: ['c', 'a', 'b', 'd'].map(x => ({ photoIds: [x] })), removed: [], updatedAt: 0 };
    expect(movePage(rec, 1, 3, NOW).pages.map(x => x.photoIds[0])).toEqual(['c', 'b', 'd', 'a']);
    expect(movePage(rec, 0, 2, NOW)).toBe(rec);
    expect(movePage(rec, 2, 0, NOW)).toBe(rec);
    expect(writeCover(rec, 'cherry', NOW).edited).toBeUndefined();
  });
});

describe('luna săracă nu rămâne goală', () => {
  const nov = (k: number) => Array.from({ length: k }, (_, i) => p(new Date(2026, 10, 2 + i * 2, 12)));
  const title = (from?: string) => spanTitle(ID, from, 'ro');
  it('se leagă de cea dinainte, cu toate pozele ei', () => {
    const own = [dec(3), dec(9)], rec = draftAlbum([...nov(5), ...own], ID, title, NOW)!;
    expect(rec).toMatchObject({ id: ID, from: '2026-11', title: 'Noiembrie – decembrie 2026' });
    const ids = rec.pages.flatMap(x => x.photoIds);
    expect(ids).toHaveLength(7);
    for (const x of own) expect(ids).toContain(x.id);
  });
  it('apoi de încă una; trei luni care fac un anotimp îi iau numele', () => {
    const list = [p(new Date(2026, 8, 5)), p(new Date(2026, 8, 9)), p(new Date(2026, 9, 5)), p(new Date(2026, 9, 25)), p(new Date(2026, 10, 1)), p(new Date(2026, 10, 9))];
    expect(draftAlbum(list, '2026-11', from => spanTitle('2026-11', from, 'ro'), NOW)).toMatchObject({ from: '2026-09', title: 'Toamna 2026' });
    expect(spanTitle('2027-02', '2026-12', 'ro')).toBe('Iarna 2026–2027');
    expect(spanTitle('2027-01', '2026-12', 'ro')).toBe('Decembrie 2026 – ianuarie 2027');
  });
  it('o lună fără nicio poză nu se dă drept album nou, iar una bogată rămâne singură', () => {
    expect(draftAlbum(nov(9), ID, title, NOW)).toBeNull();
    expect(draftAlbum([...nov(9), ...Array.from({ length: 6 }, (_, i) => dec(1 + i * 3))], ID, title, NOW)!.from).toBeUndefined();
  });
  it('pozele care au mai fost într-un album intră doar dacă n-are cine altcineva', () => {
    const list = nov(14), used = new Set(list.slice(0, 6).map(x => x.id));
    const ids = viewIds(albumView(draftAlbum([...list, dec(3)], ID, title, NOW, undefined, { used })!, [...list, dec(3)]));
    expect(ids.filter(x => used.has(x)).length).toBeLessThanOrEqual(3);
  });
});

describe('pagina și fișierul', () => {
  it('nicio față tăiată, oricâte poze sunt pe pagină', () => {
    const face = { w: 3000, h: 4000, faces: [[0.05, 0.02, 0.2, 0.15], [0.75, 0.8, 0.2, 0.15]] as const }, wide = { w: 4000, h: 3000, faces: [[0.02, 0.3, 0.15, 0.2], [0.8, 0.3, 0.18, 0.2]] as const };
    for (const set of [[face, wide], [wide, face, face], [face, face, wide, wide]]) for (const turn of [0, 1]) for (const { index, rect } of arrange(set, [110, 110, 1020, 1500], 24, turn)) {
      const own = set[index], cut = Math.abs(1 - (rect[2] / rect[3]) / (own.w / own.h));
      expect(cut).toBeLessThan(0.15);
    }
  });
  it('foile: titlul pe copertă, numere la rând, o singură pagină dublă', () => {
    const list = [dec(1), dec(2), dec(3)];
    const rec: AlbumRecord = { id: ID, kind: 'month', title: '', pages: [{ photoIds: [list[0].id] }, { photoIds: [list[1].id], look: 'spread' }, { photoIds: [list[2].id] }], removed: [], cover: 'cherry', updatedAt: 0 };
    const out = albumSheets(rec, albumView(rec, list), 'ro', tr);
    expect(out[0].spec).toMatchObject({ kind: 'cover', title: 'Decembrie 2026', cover: 'cherry' });
    expect(out[1].spec).toMatchObject({ wide: true, number: 2 });
    expect(out[2].spec).toMatchObject({ look: 'breath', number: 3, foot: 'Decembrie 2026' });
  });
  it('nume de fișier omenesc, fără semne pe care foaia de trimitere le încurcă', () => {
    expect(humanFile(tr('v40.album.fileName', { title: 'Decembrie 2026' }), 'pdf')).toBe('Decembrie 2026 – albumul nostru.pdf');
    expect(humanFile("Ziua!! Miei / „acasă” *", 'pdf')).toBe('Ziua Miei acasă.pdf');
    expect(humanFile('🎄', 'mp4')).toBe('Cherrypic.mp4');
  });
  it('filmul se apropie de fețe fără să le taie; durata e cea anunțată', () => {
    const crop = { sx: 0, sy: 0, sw: 900, sh: 1600 }, near = closeUp(crop, 1200, 1600, [[0.2, 0.3, 0.15, 0.1]]);
    expect(near.sw).toBeLessThan(900);
    expect(near.sx).toBeLessThanOrEqual(240); expect(near.sx + near.sw).toBeGreaterThanOrEqual(420);
    expect(closeUp(crop, 1200, 1600, [[0.02, 0.3, 0.15, 0.1], [0.55, 0.3, 0.18, 0.1]]).sw).toBe(900);
    expect(minuteSeconds(12, true)).toBe(27);
  });
});

describe('povestea copilului', () => {
  const rec = (o: Partial<AlbumRecord> = {}): AlbumRecord => ({ id: 'kid:1', kind: 'kid', title: '', pages: [], removed: [], updatedAt: 0, ...o });
  const b = { day: 13, month: 12, year: 2022 };
  it('la ziua de naștere, poza de acum un an stă alături; fără ea, la cerere', () => {
    const old = p(new Date(2025, 11, 13, 12)), now = dec(13), list = [old, now];
    const day = kidStory(list, 'Mia', rec(), b).find(x => x.key === 'b:2026')!;
    expect(day.before?.id).toBe(old.id);
    expect(day.photos.map(x => x.id)).toEqual([now.id]);
    expect(kidStory(list, 'Mia', withoutBefore(rec(), day, 1), b).find(x => x.key === 'b:2026')!.before).toBeUndefined();
    // Mai departe de trei săptămâni nu se poate spune „acum un an”.
    expect(kidStory([p(new Date(2025, 9, 1)), now], 'Mia', rec(), b).find(x => x.key === 'b:2026')!.before).toBeUndefined();
  });
  it('întrebarea lunii: o dată, doar pentru luna proaspătă, iar răspunsul e rândul paginii', () => {
    const list = [dec(5), dec(20)], ask = (r: AlbumRecord, at: number) => monthQuestion(kidStory(list, 'Mia', r), r, at);
    const q = ask(rec(), NOW)!;
    expect(q.key).toBe('m:2026-12');
    expect(ask(rec(), new Date(2027, 0, 20).getTime())).toBeNull();
    expect(ask(kidLine(rec(), q.key, 'A spus „fulg”.', 1), NOW)).toBeNull();
    expect(ask(skipQuestion(rec(), q, 1), NOW)).toBeNull();
    expect(ask(confirmFirst(rec(), 'snow', list[0].id, 1), NOW)?.kind).toBe('month');
  });
});
