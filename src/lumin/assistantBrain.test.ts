import { describe, it, expect } from 'vitest';
import { answer } from './assistantBrain';
import type { PhotoView } from '../state/store';

const base = { importedAt: 0, personNames: [], faceCount: 0, aiScore: 50, status: 'selected' } as unknown as PhotoView;
const p = (id: string, extra: Partial<PhotoView>): PhotoView => ({ ...base, id, ...extra } as PhotoView);
const photos = [
  p('mare', { sceneTags: ['beach'], personNames: ['Mia'], capturedAt: Date.UTC(2025, 6, 19), aiScore: 90 }),
  p('pisica', { sceneTags: ['cat'], capturedAt: Date.UTC(2026, 2, 21), aiScore: 70 }),
  p('mia2', { personNames: ['Mia'], capturedAt: Date.UTC(2026, 9, 11), aiScore: 60 }),
  p('s1', { groupId: 'g', status: 'selected', mediaUri: 'u1' }),
  p('s2', { groupId: 'g', status: 'rejected', mediaUri: 'u2' }),
  p('w', { status: 'review' })
];

describe('asistentul galeriei', () => {
  it('găsește pozele cerute în cuvinte, fără umplutură', () => {
    const r = answer('Arată-mi pozele cu Mia la mare', photos);
    expect(r.kind).toBe('results');
    if (r.kind === 'results') expect(r.photos.map(x => x.id)).toEqual(['mare']);
  });
  it('„cele mai bune poze cu Mia” le ordonează după cât de reușite sunt', () => {
    const r = answer('cele mai bune poze cu Mia', photos);
    expect(r.kind === 'results' && r.best && r.photos.map(x => x.id)).toEqual(['mare', 'mia2']);
  });
  it('răspunde la întrebările despre confidențialitate, fără să strice adăugarea și căutarea', () => {
    for (const q of ['Ce faci cu pozele mele?', 'Le trimiți pe internet?', 'Do you upload my photos?', 'what do you do with my data', 'Unde pleacă pozele?']) {
      expect(answer(q, photos).kind, q).toBe('privacy');
    }
    expect(answer('găsește dublurile', photos).kind).toBe('cleanup');
    expect(answer('Adaugă poze', photos).kind).toBe('add');
    expect(answer('Mia la mare', photos).kind).toBe('results');
  });
  it('întrebările unui om obișnuit primesc răspunsul lor (testul 4.0)', () => {
    expect(answer('cum recuperez o poză ștearsă?', photos).kind).toBe('recover');
    expect(answer('how do I restore a photo', photos).kind).toBe('recover');
    const own = [...photos, p('neclara', { sharpness: 10, status: 'review' }), p('copil', { sharpness: 10, status: 'review', faceCount: 1 })];
    const b = answer('șterge pozele neclare', own);
    expect(b.kind === 'cleanBlurry' && b.photos.map(x => x.id)).toContain('neclara');
    expect(b.kind === 'cleanBlurry' && b.photos.map(x => x.id)).not.toContain('copil');
    const one = answer('care e cea mai frumoasă poză cu Mia?', photos);
    expect(one.kind === 'results' && one.photos.map(x => x.id)).toEqual(['mare']);
    const album = answer('fă un album cu Mia', photos);
    expect(album.kind === 'results' && album.photos.length).toBe(2);
    expect(answer('fă un album', photos).kind).toBe('studio');
  });
  it('o captură nu dovedește că ai fost undeva', () => {
    const own = [...photos, p('harta', { aside: 'screenshot', ocrText: 'Sibiu Piața Mare 280 km', capturedAt: Date.UTC(2026, 11, 21) })];
    expect(answer('când am fost ultima dată la Sibiu?', own).kind).toBe('none');
  });
  it('„ordine” și „curățenie” duc amândouă undeva; sortarea și WhatsApp rămân ale lor', () => {
    for (const q of ['ordine', 'fă ordine în galerie', 'pune-mi pozele în ordine', 'tidy up my gallery', 'put my photos in order']) expect(answer(q, photos).kind, q).toBe('order');
    for (const q of ['curățenie', 'fă curățenie', 'cleanup']) expect(answer(q, photos).kind, q).toBe('cleanup');
    expect(answer('fă ordine în WhatsApp', photos).kind).toBe('cleanFolders');
    expect(answer('sortează ce așteaptă', photos).kind).toBe('waiting');
  });
  it('înțelege curățenia, statisticile, antrenamentul și adăugarea', () => {
    const c = answer('șterge duplicatele', photos);
    expect(c.kind === 'cleanup' && c.photos.map(x => x.id)).toEqual(['s2']);
    const s = answer('câte poze am?', photos);
    expect(s.kind === 'stats' && [s.total, s.waiting, s.people]).toEqual([6, 1, 1]);
    expect(answer('antrenează-te', photos).kind).toBe('train');
    expect(answer('adaugă poze', photos).kind).toBe('add');
    expect(answer('fă-mi un film', photos).kind).toBe('reel');
    expect(answer('fă-mi un colaj', photos).kind).toBe('collage');
    expect(answer('deschide studio', photos).kind).toBe('studio');
  });
  it('spune cinstit când nu găsește nimic', () => {
    expect(answer('elefant roz', photos)).toMatchObject({ kind: 'none', query: 'elefant roz', found: { exact: [] } });
  });
  it('„Ce mă așteaptă?” deschide sortarea, nu o căutare', () => {
    expect(answer('Ce mă așteaptă?', []).kind).toBe('waiting');
  });
});

import { searchPhotos, termOptions } from './textSearch';
describe('căutarea după ce se vede', () => {
  const cat = p('pisica', { sceneTags: ['cat'], capturedAt: Date.UTC(2026, 2, 21) });
  const bon = p('bon', { sceneTags: ['receipt'], ocrText: 'WHISKAS hrana pisici 12,99', capturedAt: Date.UTC(2026, 3, 2) } as Partial<PhotoView>);
  it('pluralul românesc ajunge la cuvântul de bază', () => {
    expect(termOptions('pisici')).toContain('cat');
    expect(termOptions('caini')).toContain('dog');
    expect(termOptions('torturi')).toContain('cake');
    expect(termOptions('masinile')).toContain('car');
  });
  it('„pisici” găsește pisica, nu bonul pe care scrie „pisici”', () => {
    expect(searchPhotos([cat, bon], 'pisici').map(x => x.id)).toEqual(['pisica']);
  });
  it('când nimic nu se vede în poze, textul citit de pe ele rămâne de folos', () => {
    expect(searchPhotos([cat, bon], 'whiskas').map(x => x.id)).toEqual(['bon']);
  });
});

describe('pisicile nu aduc câinii', () => {
  it('„pisici” nu găsește un câine etichetat și „pet”', () => {
    const dog = p('caine', { sceneTags: ['dog', 'pet'], capturedAt: Date.UTC(2026, 4, 1) });
    const cat = p('pisica', { sceneTags: ['cat', 'pet'], capturedAt: Date.UTC(2026, 4, 2) });
    expect(searchPhotos([dog, cat], 'pisici').map(x => x.id)).toEqual(['pisica']);
    expect(searchPhotos([dog, cat], 'caini').map(x => x.id)).toEqual(['caine']);
  });
});

describe('asistentul: cereri noi din auditul pe persoane', () => {
  it('„șterge pozele de pe WhatsApp” duce la curățenia pe dosare, nu la serii', () => {
    expect(answer('șterge pozele de pe WhatsApp', photos).kind).toBe('cleanFolders');
  });
  it('„fă-mi un colaj cu Mia” pregătește pozele ei pentru colaj', () => {
    const r = answer('fă-mi un colaj cu Mia', photos);
    expect(r.kind === 'collage' && r.photos.map(x => x.id).sort()).toEqual(['mare', 'mia2']);
  });
  it('„bonurile” arată documentele puse deoparte', () => {
    const docs = [...photos, p('bon1', { aside: 'document' as PhotoView['aside'], capturedAt: 5 })];
    const r = answer('arată-mi bonurile', docs);
    expect(r.kind === 'results' && r.photos.map(x => x.id)).toEqual(['bon1']);
  });
});

describe('întrebări, nu doar căutări', () => {
  const D = (s: string) => Date.parse(s);
  const lib = [
    p('m1', { capturedAt: D('2025-07-10'), sceneTags: ['beach', 'sea'], personNames: ['Ana'] }),
    p('m2', { capturedAt: D('2026-08-02'), sceneTags: ['beach'], personNames: ['Ana', 'Dan'] }),
    p('c1', { capturedAt: D('2026-09-01'), sceneTags: ['cake'], personNames: ['Ana'] }),
    p('x1', { capturedAt: D('2026-09-05'), sceneTags: ['car'], personNames: ['Dan'] }),
  ];
  const now = D('2026-11-25');
  it('„când a fost ultima dată la mare?” dă data celei mai noi poze', () => {
    const r = answer('Când a fost ultima dată la mare?', lib, now);
    expect(r.kind).toBe('when');
    if (r.kind === 'when') { expect(r.first).toBe(false); expect(r.at).toBe(D('2026-08-02')); expect(r.photos[0].id).toBe('m2'); }
  });
  it('„prima dată la mare” dă cea mai veche', () => {
    const r = answer('prima dată la mare', lib, now);
    expect(r.kind === 'when' && r.first && r.at === D('2025-07-10')).toBe(true);
  });
  it('„câte poze am cu Ana?” dă un număr', () => {
    const r = answer('Câte poze am cu Ana?', lib, now);
    expect(r.kind).toBe('count');
    if (r.kind === 'count') expect(r.photos.length).toBe(3);
  });
  it('„câte poze am?” rămâne statistica', () => {
    expect(answer('câte poze am?', lib, now).kind).toBe('stats');
  });
  it('„cine apare cel mai des?” numără oamenii', () => {
    const r = answer('Cine apare cel mai des?', lib, now);
    expect(r.kind).toBe('people');
    if (r.kind === 'people') expect(r.top[0]).toEqual({ name: 'Ana', count: 3 });
  });
});

describe('„Ce am făcut pe 23 decembrie?”: întâi oamenii lui', () => {
  const at = (h: number) => new Date(2026, 11, 23, h).getTime();
  const lib = [
    p('strada', { capturedAt: at(8), sceneTags: ['Street', 'Building'], aesthetic: 9 }), p('felicitare', { capturedAt: at(9), sceneTags: ['Font', 'Text'], aesthetic: 9 }),
    p('strain', { capturedAt: at(10), faceCount: 2 }), p('mia-miscata', { capturedAt: at(11), faceCount: 1, personNames: ['Mia'], sharpness: 5 }),
    p('mia1', { capturedAt: at(12), faceCount: 1, personNames: ['Mia'], sharpness: 80, allEyesOpen: true }), p('mia2', { capturedAt: at(15), faceCount: 1, personNames: ['Mia'], sharpness: 80, allEyesOpen: true })
  ].map(x => ({ ...x, sharpness: x.sharpness ?? 80, allEyesOpen: true }) as PhotoView);
  it('oamenii numiți în ordinea zilei, apoi alții, strada goală, imaginea primită și pozele stricate la urmă', () => {
    const r = answer('Ce am făcut pe 23 decembrie?', lib, at(23));
    expect(r.kind === 'results' && r.photos.map(x => x.id)).toEqual(['mia1', 'mia2', 'strain', 'strada', 'felicitare', 'mia-miscata']);
  });
  it('și la o zi scrisă simplu, în Galerie, prima e cu oameni', () => {
    const r = answer('23 decembrie', lib, at(23));
    expect(r.kind === 'results' && r.photos[0].personNames).toEqual(['Mia']);
  });
  it('când ceri un lucru, el hotărăște', () => {
    const r = answer('strada 23 decembrie', lib, at(23));
    expect(r.kind === 'results' && r.photos.map(x => x.id)).toEqual(['strada']);
  });
});
