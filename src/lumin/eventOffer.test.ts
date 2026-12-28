import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore, type PhotoView } from '../state/store';
import { parsePlaceIndex } from '../core/placeNames';
import { birthdayOf, writeBirthday } from './birthdays';
import { answerEvent, eventOfToday, goodPhotos, markEventShown, saveEvent, savedAlbums, savedEvents, tripTitle } from './eventOffer';
import { setPersonHidden } from './hiddenPeople';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const photo = (id: string, capturedAt: number, extra: Partial<PhotoView> = {}): PhotoView => ({
  id, fileName: `${id}.jpg`, importedAt: capturedAt, capturedAt, status: 'selected', aiScore: 70, sharpness: 80, exposure: 50, faceCount: 1, personNames: [], sceneTags: [], ...extra
} as unknown as PhotoView);
const many = (n: number, prefix: string, y: number, m: number, d: number, extra: Partial<PhotoView> = {}) =>
  Array.from({ length: n }, (_, i) => photo(`${prefix}${i}`, at(y, m, d, 10 + (i % 8), i % 60), extra));
const ask = (photos: PhotoView[], now: number, collections: { id: string; name: string; createdAt: number; memberIds: string[]; isPrivate?: boolean }[] = [], locale: 'ro' | 'en' = 'ro') =>
  eventOfToday({ photos, collections, locale, now });

const xmas = () => [...many(5, 'x', 2026, 12, 24), ...many(5, 'y', 2026, 12, 25)];
const NOW = at(2026, 12, 28, 9);

beforeEach(() => { localStorage.clear(); useStore.setState({ locale: 'ro', photos: [], collections: [], notice: null } as never); });

describe('birthdayOf', () => {
  it('genitivul numelor', () => {
    expect(['Mia', 'Ana', 'Luca', 'Bianca', 'Olga', 'Andreea', 'Matei', 'Bunica', 'Ana Maria', 'Mama'].map(n => birthdayOf(n, 'ro')))
      .toEqual(['Ziua Miei', 'Ziua Anei', 'Ziua lui Luca', 'Ziua Biancăi', 'Ziua Olgăi', 'Ziua Andreei', 'Ziua lui Matei', 'Ziua Bunicii', 'Ziua Anei Maria', 'Ziua Mamei']);
    expect(birthdayOf('Mia', 'en')).toBe('Mia’s birthday');
  });
});

describe('propunerea de eveniment', () => {
  it('Crăciunul, abia după ce s-a terminat', () => {
    expect(ask(xmas(), at(2026, 12, 25, 22))).toBeNull();
    expect(ask(xmas(), NOW)).toMatchObject({ title: 'Crăciunul 2026', kind: 'christmas', total: 10 });
  });

  it('doar data nu ajunge: fără oameni și fără semne de sărbătoare, tace', () => {
    const bare = xmas().map(p => ({ ...p, faceCount: 0 }));
    expect(ask(bare, NOW)).toBeNull();
    expect(ask(bare.map((p, i) => (i < 2 ? { ...p, sceneTags: ['Christmas tree'] } : p)), NOW)).not.toBeNull();
  });

  it('nu intră pozele scoase, reclamele, capturile, documentele, oamenii ascunși', () => {
    setPersonHidden('Ana', true);
    const bad = [
      photo('no', at(2026, 12, 25), { status: 'rejected' }), photo('ad', at(2026, 12, 25), { poster: 'yes' }), photo('shot', at(2026, 12, 25), { aside: 'screenshot' }),
      photo('named-shot', at(2026, 12, 25), { fileName: 'Screenshot_1.png' }), photo('doc', at(2026, 12, 25), { sceneTags: ['receipt'] }), photo('ana', at(2026, 12, 25), { personNames: ['Mia', 'Ana'] })
    ];
    expect(ask([...xmas(), ...bad], NOW)!.photos.map(p => p.id).sort()).toEqual(xmas().map(p => p.id).sort());
  });

  it('așteaptă cât pozele se mai citesc și cere cel puțin șase bune', () => {
    expect(ask(xmas().map((p, i) => (i < 4 ? { ...p, status: 'pending' as const } : p)), NOW)).toBeNull();
    expect(ask(xmas().map((p, i) => (i < 5 ? { ...p, status: 'rejected' as const } : p)), NOW)).toBeNull();
  });

  it('refuzul se ține minte, iar azi nu mai întreabă nimic', () => {
    const all = [...many(8, 'b', 2026, 3, 3, { personNames: ['Mia'], sceneTags: ['cake', 'candle'] }), ...xmas()];
    const first = ask(all, NOW)!;
    expect(first.kind).toBe('christmas');
    answerEvent(first, undefined, NOW);
    expect(ask(all, NOW)).toBeNull();
    const tomorrow = ask(all, NOW + 86_400_000)!;
    expect(tomorrow.kind).toBe('birthday');
    answerEvent(tomorrow, undefined, NOW + 86_400_000);
    expect(ask(all, NOW + 2 * 86_400_000)).toBeNull();
  });

  it('aceeași propunere toată ziua; după trei zile fără răspuns, tace', () => {
    const old = many(8, 'b', 2026, 3, 3, { sceneTags: ['cake', 'candle'] });
    const id = ask(old, NOW)!.id;
    markEventShown(id, NOW);
    expect(ask([...old, ...xmas()], NOW)!.id).toBe(id);
    markEventShown(id, NOW + 86_400_000);
    markEventShown(id, NOW + 2 * 86_400_000);
    expect(ask(old, NOW + 2 * 86_400_000)!.id).toBe(id);
    expect(ask(old, NOW + 3 * 86_400_000)).toBeNull();
  });

  it('un album care le are deja nu se mai propune; dosarul privat nu contează', () => {
    const memberIds = xmas().slice(0, 7).map(p => p.id);
    expect(ask(xmas(), NOW, [{ id: 'c', name: 'Familie', createdAt: 1, memberIds }])).toBeNull();
    expect(ask(xmas(), NOW, [{ id: 'c', name: 'x', createdAt: 1, memberIds, isPrivate: true }])).not.toBeNull();
  });
});

describe('zilele de naștere', () => {
  it('ziua știută, chiar fără tort, cu vârsta copilului', () => {
    writeBirthday('Mia', { month: 6, day: 10, year: 2021 });
    expect(ask(many(8, 'm', 2026, 6, 10, { personNames: ['Mia'] }), NOW)!.title).toBe('Ziua Miei, 5 ani');
    localStorage.removeItem('cherrypic.events.v1');
    expect(ask(many(8, 'm', 2026, 6, 10, { personNames: ['Mia'] }), NOW, [], 'en')!.title).toBe('Mia’s birthday, age 5');
  });

  it('petrecerea din weekend e tot ziua ei, chiar dacă tata apare mai des, și nu se cere de două ori', () => {
    writeBirthday('Mia', { month: 6, day: 10, year: 2021 });
    const party = [...many(8, 'p', 2026, 6, 13, { personNames: ['Luca'], sceneTags: ['cake', 'balloon'] }), ...many(3, 'q', 2026, 6, 13, { personNames: ['Mia'] })];
    const all = [...party, ...many(8, 'm', 2026, 6, 10, { personNames: ['Mia'] })];
    const o = ask(all, NOW)!;
    expect([o.title, o.photos.length]).toEqual(['Ziua Miei, 5 ani', 11]);
    answerEvent(o, undefined, NOW);
    expect(ask(all, NOW + 86_400_000)).toBeNull();
  });

  it('nu ghicește al cui e tortul și nu ia un tort de la cofetărie drept petrecere', () => {
    const mixed = many(8, 'b', 2026, 3, 3, { personNames: ['Ana', 'Luca'], sceneTags: ['cake', 'candle'] });
    expect(ask(mixed, NOW)!.title).toBe('Zi de naștere · 3 martie 2026');
    expect(ask(many(8, 'c', 2026, 3, 3, { sceneTags: ['cake'] }), NOW)).toBeNull();
  });
});

describe('ieșirile', () => {
  const usual = (geo: Partial<PhotoView>) => Array.from({ length: 12 }, (_, i) => photo(`h${i}`, at(2026, 9, 1 + 2 * i), geo));
  const home = { gpsLatitude: 44.43, gpsLongitude: 26.1 };
  const places = parsePlaceIndex('București\t44.43\t26.10\tRO\t1800000\nSinaia\t45.35\t25.55\tRO\t10000\nParalia\t40.27\t22.6\tGR\t3000');

  it('weekendul la munte, cu numele locului când lista e pe telefon', () => {
    const away = { gpsLatitude: 45.35, gpsLongitude: 25.55, sceneTags: ['Mountain'] };
    const o = ask([...usual(home), ...many(12, 's', 2026, 12, 5, away), ...many(12, 'd', 2026, 12, 6, away)], NOW)!;
    expect(o.title).toBe('Weekend la munte, decembrie 2026');
    expect(tripTitle(o, 'ro', places)).toBe('Weekend la Sinaia, decembrie 2026');
  });

  it('în altă țară, țara', () => {
    const away = { gpsLatitude: 40.27, gpsLongitude: 22.6 };
    const o = ask([...usual(home), ...[3, 4, 5, 6].flatMap(d => many(10, `g${d}-`, 2026, 8, d, away))], NOW)!;
    expect(o.title).toBe('Vacanță, august 2026');
    expect(tripTitle(o, 'ro', places)).toBe('Vacanță în Grecia, august 2026');
  });

  it('două zile pline acasă nu sunt o vacanță', () => {
    expect(ask([...usual(home), ...many(14, 's', 2026, 12, 5, home), ...many(14, 'd', 2026, 12, 6, home)], NOW)).toBeNull();
    expect(ask([...usual({}), ...many(14, 's', 2026, 12, 5), ...many(14, 'd', 2026, 12, 6)], NOW)).toBeNull();
  });

  it('o vacanță refuzată nu revine când i se schimbă prima zi', () => {
    const day = (d: number) => many(12, `v${d}-`, 2026, 7, d, { sceneTags: ['beach'] });
    const o = ask([...usual({}), ...day(11), ...day(12), ...day(13)], NOW)!;
    expect(o.title).toBe('Vacanță la mare, iulie 2026');
    answerEvent(o, undefined, NOW);
    expect(ask([...usual({}), ...day(10), ...day(11), ...day(12), ...day(13)], NOW + 86_400_000)).toBeNull();
  });
});

describe('școala', () => {
  it('„prima zi” doar lunea, la început de septembrie', () => {
    const kid = { personNames: ['Luca'], sceneTags: ['school', 'flower'] };
    expect(ask(many(7, 's', 2026, 9, 14, kid), NOW)!.title).toBe('Prima zi de școală 2026');
    expect(ask(many(7, 's', 2026, 9, 9, kid), NOW)!.title).toBe('Început de școală 2026');
    // Un rucsac pe munte, în septembrie, nu e școala.
    expect(ask(many(7, 's', 2026, 9, 7, { personNames: ['Luca'], sceneTags: ['backpack'] }), NOW)).toBeNull();
  });
});

describe('albumul', () => {
  it('goodPhotos: cele păstrate; din nehotărâte, câte una pe serie', () => {
    expect(goodPhotos(xmas())).toHaveLength(10);
    const list = [photo('k', 1), ...['a', 'b', 'c'].map((id, i) => photo(id, 2 + i, { status: 'review', groupId: 'g', aiScore: 50 + i })), photo('out', 9, { status: 'rejected' })];
    expect(goodPhotos(list).map(p => p.id)).toEqual(['k', 'c']);
  });

  it('„Da” face o colecție obișnuită, cu nume și copertă; pozele rămân cum erau', async () => {
    const photos = xmas();
    useStore.setState({ photos } as never);
    const o = ask(photos, NOW)!;
    expect(await saveEvent(o, o.title, o.photos)).toBe(true);
    const { collections, notice } = useStore.getState();
    expect(collections.map(c => [c.name, c.memberIds.length])).toEqual([['Crăciunul 2026', 10]]);
    expect(notice).toContain('Crăciunul 2026');
    expect(useStore.getState().photos).toBe(photos);
    expect(savedEvents(collections)(o)).toBe(true);
    expect(savedEvents([])(o)).toBe(false);
    const [album] = savedAlbums(collections, photos);
    expect(album).toMatchObject({ title: 'Crăciunul 2026', album: collections[0].id });
    expect(album.cover).toBeTruthy();
    // Același nume propus a doua oară primește data; scris de om, pozele intră în același album.
    await saveEvent({ ...o, id: 'z' }, 'Crăciunul 2026', [photos[0]]);
    expect(useStore.getState().collections).toHaveLength(2);
    await saveEvent({ ...o, id: 'w' }, 'Crăciunul 2026', [photos[0]], true);
    expect(useStore.getState().collections).toHaveLength(2);
  });
});

describe('viteza', () => {
  it('30.000 de poze', () => {
    writeBirthday('Mia', { month: 6, day: 10, year: 2018 });
    const from = at(2016, 1, 1);
    const photos = Array.from({ length: 30_000 }, (_, i) => photo(`p${i}`, from + i * 11_400_000 + (i % 7) * 60_000, { gpsLatitude: 44.43, gpsLongitude: 26.1, sceneTags: i % 40 ? ['person'] : ['cake'], personNames: i % 3 ? [] : ['Mia'] }));
    const t0 = performance.now();
    eventOfToday({ photos, collections: [], locale: 'ro', now: NOW });
    const ms = performance.now() - t0;
    console.info(`eventOfToday: ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});
