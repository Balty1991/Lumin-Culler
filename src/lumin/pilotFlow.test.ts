import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PILOT, recentAiActivity, undoPilotEntry } from '../core/aiJournal';
import { db } from '../core/db';
import * as media from '../core/nativeMediaLibrary';
import { pilotRuleTold, pilotToday, readPilotLog, readPilotSkip, recordPilotVerdicts } from '../core/pilot';
import { useStore, type PhotoView } from '../state/store';
import { decideRestIfAllowed, notePilotCheck, pilotRules } from './autoSort';
import { syncPhotoStatuses } from './photoStatusSync';
import { writeAutonomy } from './twin';

/** Pilotul Pro cap-coadă: magazinul, baza, jurnalul și anularea. */
const H = '00ff00ff00ff00ff';
const today = Date.now();
type Seed = Partial<PhotoView> & { dHash?: string; sha256?: string };
async function seed(list: ({ id: string } & Seed)[]) {
  const photos = list.map(o => ({ status: 'review', aiDecided: true, aiScore: 50, faceCount: 0, sceneTags: [], personNames: [], capturedAt: today, importedAt: today, fileName: `${o.id}.jpg`, rating: 0, ...o })) as unknown as PhotoView[];
  await db.photos.bulkPut(photos as never);
  useStore.setState({ photos, collections: [] } as never);
}
const status = (id: string) => useStore.getState().photos.find(p => p.id === id)!.status;
const checks = (keepWrong = 0) => recordPilotVerdicts([
  ...Array.from({ length: 8 }, (_, i) => ({ id: `u${i}`, score: 64 - i, keep: i >= keepWrong, via: 'check' as const })),
  ...Array.from({ length: 8 }, (_, i) => ({ id: `d${i}`, score: 36 + i, keep: false, via: 'check' as const }))
]);

beforeEach(async () => {
  localStorage.clear(); vi.restoreAllMocks();
  await Promise.all([db.photos.clear(), db.aiJournal.clear(), db.collections.clear(), db.analyses.clear()]);
  useStore.setState({ locale: 'ro', premiumLocked: false, premiumOpen: false } as never);
});

describe('Pilotul Pro', () => {
  const pair = [{ id: 'K', groupId: 'g', status: 'selected' as const, dHash: H }, { id: 'd', groupId: 'g', dHash: H }];

  it('oprit sau fără Pro nu atinge nimic', async () => {
    await seed(pair);
    expect(await decideRestIfAllowed()).toBe(0);
    writeAutonomy('all');
    useStore.setState({ premiumLocked: true } as never);
    expect(await decideRestIfAllowed()).toBe(0);
    expect(status('d')).toBe('review');
  });

  it('din prima zi, fără nicio verificare, scoate dublura; pozele nesigure rămân', async () => {
    await seed([...pair, { id: 'nesigura', aiScore: 36 }]);
    writeAutonomy('all');
    expect(await decideRestIfAllowed()).toBe(1);
    expect([status('K'), status('d'), status('nesigura')]).toEqual(['selected', 'rejected', 'review']);
    expect(pilotToday()).toBe(1);
    const [entry] = await recentAiActivity();
    expect(entry).toMatchObject({ kind: 'auto', category: PILOT, autoUndo: [{ id: 'd', prev: 'review', to: 'rejected', why: 'dup', keptId: 'K' }] });
  });

  it('nu atinge favoritele și pozele din albume; când favoritele nu se pot citi, nu atinge nimic', async () => {
    await seed([...pair.map(p => ({ ...p, mediaUri: `content://${p.id}` })), { id: 'e', groupId: 'g', dHash: H, mediaUri: 'content://e' }]);
    writeAutonomy('all');
    await db.collections.put({ id: 'c', name: 'Bunica', createdAt: 1, memberIds: ['d'] });
    const fav = vi.spyOn(media, 'favoriteNativePhotosChecked').mockResolvedValue(null);
    expect(await decideRestIfAllowed()).toBe(0);
    fav.mockResolvedValue(['content://e']);
    expect(await decideRestIfAllowed()).toBe(0);
    fav.mockResolvedValue([]);
    expect(await decideRestIfAllowed()).toBe(1);
    expect([status('d'), status('e')]).toEqual(['review', 'rejected']);
  });

  it('după verificări, hotărăște ziua în ambele sensuri și lasă mijlocul', async () => {
    await seed([{ id: 'sus', aiScore: 62 }, { id: 'jos', aiScore: 37 }, { id: 'mijloc', aiScore: 50 }, { id: 'copil', aiScore: 36, sceneTags: ['child'] }, { id: 'veche', aiScore: 37, capturedAt: today - 9 * 86_400_000 }]);
    writeAutonomy('all'); checks();
    expect(await decideRestIfAllowed()).toBe(2);
    expect(['sus', 'jos', 'mijloc', 'copil', 'veche'].map(status)).toEqual(['selected', 'rejected', 'review', 'review', 'review']);
  });

  it('și pozele de ieri, aduse azi: tot ce promite ecranul Pro, pe ultimele 7 zile', async () => {
    const DAY = 86_400_000;
    await seed([{ id: 'ieri', aiScore: 62, capturedAt: today - DAY }, { id: 'acum-6', aiScore: 37, capturedAt: today - 6 * DAY }, { id: 'acum-8', aiScore: 37, capturedAt: today - 8 * DAY }]);
    writeAutonomy('all'); checks();
    expect(await decideRestIfAllowed()).toBe(2);
    expect(['ieri', 'acum-6', 'acum-8'].map(status)).toEqual(['selected', 'rejected', 'review']);
  });

  it('pe toată galeria cere confirmarea cu cifre; refuzată, rămân doar dublurile', async () => {
    await seed([...pair, { id: 'veche', aiScore: 37, capturedAt: 5 }]);
    writeAutonomy('all'); checks();
    const ask = vi.fn(async () => false);
    useStore.setState({ askConfirm: ask } as never);
    expect(await decideRestIfAllowed('library')).toBe(1);
    expect((ask.mock.calls[0] as unknown as [string])[0]).toContain('din galerie: scot 1.');
    expect(status('veche')).toBe('review');
  });

  it('„Pune totul înapoi” readuce starea exactă, e dezacord și nu le mai atinge', async () => {
    await seed([...pair, { id: 'jos', aiScore: 37 }]);
    writeAutonomy('all'); checks();
    expect(await decideRestIfAllowed()).toBe(2);
    const [entry] = await recentAiActivity();
    await syncPhotoStatuses(await undoPilotEntry(entry.id!));
    expect([status('d'), status('jos')]).toEqual(['review', 'review']);
    expect(useStore.getState().photos.find(p => p.id === 'd')!.aiDecided).toBe(true);
    expect([...readPilotSkip()].sort()).toEqual(['d', 'jos']);
    expect(readPilotLog().find(e => e.id === 'jos')).toMatchObject({ keep: true, via: 'undo' });
    expect(pilotToday()).toBe(0);
    expect(await undoPilotEntry(entry.id!)).toEqual([]);
    expect(await decideRestIfAllowed()).toBe(0);
  });

  it('o poză corectată de om rămâne cum a lăsat-o el și se socotește dezacord', async () => {
    await seed([{ id: 'jos', aiScore: 37 }, { id: 'jos2', aiScore: 38 }]);
    writeAutonomy('all'); checks();
    await decideRestIfAllowed();
    await db.photos.update('jos', { status: 'selected', aiDecided: false });
    await syncPhotoStatuses(['jos']);
    await decideRestIfAllowed();
    expect(readPilotLog().find(e => e.id === 'jos')).toMatchObject({ keep: true, via: 'undo' });
    const [entry] = await recentAiActivity();
    expect(await undoPilotEntry(entry.id!)).toEqual(['jos2']);
    expect((await db.photos.get('jos'))!.status).toBe('selected');
  });

  it('cine îl avea pornit pe regula veche rămâne pe etapa A și află regula nouă', async () => {
    localStorage.setItem('lumin-autonomy', 'all');
    localStorage.setItem('lumin-twin-log', JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ t: i, same: true, firm: true, aiKeep: false, userKeep: false }))));
    await seed([...pair, { id: 'nesigura', aiScore: 36 }]);
    expect(pilotRuleTold()).toBe(false);
    expect(pilotRules()).toMatchObject({ missing: 15, ready: false });
    expect(await decideRestIfAllowed()).toBe(1);
    expect(status('nesigura')).toBe('review');
    writeAutonomy('all');
    expect(pilotRuleTold()).toBe(true);
  });

  it('învață din alegerile la poze cu oameni și le păstrează singur; înapoi = dezacord la ei, nu la celelalte', async () => {
    const mia = { faceCount: 1, personNames: ['Mia'] };
    await seed([{ id: 'bună', aiScore: 62, ...mia }, { id: 'slabă', aiScore: 36, ...mia }]);
    writeAutonomy('all');
    for (let i = 0; i < 10; i++) notePilotCheck({ ...useStore.getState().photos[0], id: `v${i}`, aiScore: 64 - i }, true);
    expect(await decideRestIfAllowed()).toBe(1);
    expect(['bună', 'slabă'].map(status)).toEqual(['selected', 'review']);
    const [entry] = await recentAiActivity();
    await undoPilotEntry(entry.id!);
    expect(readPilotLog().find(e => e.id === 'bună')).toMatchObject({ keep: false, via: 'undo', life: true });
  });

  it('nici cu un plan greșit, o poză cu oameni nu poate fi scoasă ca nesigură', async () => {
    await seed([{ id: 'copil', aiScore: 36, faceCount: 1 }]);
    writeAutonomy('all');
    expect(await useStore.getState().acceptDayPicks([{ id: 'copil', to: 'rejected', why: 'drop', life: true }])).toBe(0);
    expect(status('copil')).toBe('review');
  });

  it('frâna veche rămâne: respingeri ferme greșite opresc etapa B', () => {
    checks();
    expect(pilotRules().ready).toBe(true);
    localStorage.setItem('lumin-twin-log', JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ t: i, same: i > 9, firm: true, aiKeep: false, userKeep: i <= 9 }))));
    expect(pilotRules()).toMatchObject({ braked: true, ready: false });
  });
});
