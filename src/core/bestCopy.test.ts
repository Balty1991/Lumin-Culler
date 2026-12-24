import { describe, expect, it } from 'vitest';
import type { SafCopyRecord } from './db';
import { chooseForCopy, copyRoot, monthKey, planCopy, reconcile, runBestCopy, safeFileName, COPY_BATCH, type CopyNative, type CopyPhoto, type StopReason, type TreeListing } from './bestCopy';

const names = { months: ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'], noDate: 'Fără dată' };
const dec = (day: number) => new Date(2026, 11, day, 12).getTime();
const photo = (id: string, over: Partial<CopyPhoto> = {}): CopyPhoto => ({ id, fileName: `${id}.jpg`, status: 'selected', mediaUri: `content://media/${id}`, capturedAt: dec(5), sizeBytes: 100, ...over });

/** Un card simulat: ține fișiere, pică atunci când îi spui. */
function fakeCard(opts: { name?: string; stopAt?: number; stop?: StopReason; broken?: string[] } = {}) {
  const disk = new Map<string, { size: number }>();
  const uriOf = (path: string) => `tree://card/document/${path}`;
  const card = {
    disk, opts, leftovers: [] as string[], deleted: [] as string[], batches: [] as number[], written: 0,
    native: {} as CopyNative
  };
  const list = (dir: string): TreeListing => {
    const dirs = new Map<string, string>(), files: TreeListing['files'] = [];
    const prefix = dir ? `${dir}/` : '';
    for (const [path, f] of disk) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length), cut = rest.indexOf('/');
      if (cut >= 0) dirs.set(rest.slice(0, cut), uriOf(prefix + rest.slice(0, cut)));
      else files.push({ name: rest, uri: uriOf(path), size: f.size });
    }
    return { found: dirs.size + files.length > 0, dirs: [...dirs].map(([name, uri]) => ({ name, uri })), files };
  };
  card.native = {
    checkTree: async () => ({ ok: true, name: opts.name ?? 'Poze', onPhone: false, leftovers: card.leftovers }),
    listTree: async o => list(o.docUri ? o.docUri.replace('tree://card/document/', '') : o.path ?? ''),
    deleteDocument: async ({ uri }) => { card.deleted.push(uri); return { deleted: disk.delete(uri.replace('tree://card/document/', '')) }; },
    copyToTree: async ({ items }) => {
      card.batches.push(items.length);
      const results = [];
      for (const it of items) {
        if (opts.stopAt !== undefined && card.written >= opts.stopAt) return { results, stopped: opts.stop ?? 'gone' };
        if (opts.broken?.includes(it.photoId)) { results.push({ photoId: it.photoId, error: 'source' as const }); continue; }
        const path = `${it.dir}/${it.name}`;
        if (disk.has(path)) throw new Error(`suprascris: ${path}`);
        disk.set(path, { size: 100 });
        card.written++;
        results.push({ photoId: it.photoId, uri: uriOf(path), size: 100, located: true });
      }
      return { results };
    }
  };
  return card;
}
function fakeLedger(rows: SafCopyRecord[] = []) {
  const map = new Map(rows.map(r => [`${r.dest}|${r.photoId}`, r]));
  return {
    map,
    read: async (dest: string) => [...map.values()].filter(r => r.dest === dest),
    put: async (list: SafCopyRecord[]) => { for (const r of list) map.set(`${r.dest}|${r.photoId}`, r); },
    remove: async (keys: [string, string][]) => { for (const [d, p] of keys) map.delete(`${d}|${p}`); }
  };
}
const start = (card: ReturnType<typeof fakeCard>, ledger: ReturnType<typeof fakeLedger>, photos: CopyPhoto[], over: Partial<Parameters<typeof runBestCopy>[0]> = {}) =>
  runBestCopy({ treeUri: 'card', photos, names, native: card.native, ledger, stopRequested: () => false, ...over });

describe('ce se copiază', () => {
  it('doar păstrate, fără documente și fără cele private', () => {
    const c = chooseForCopy([
      photo('a'), photo('b', { status: 'review' }), photo('c', { status: 'rejected' }),
      photo('act', { aside: 'document' }), photo('formular', { textCoverage: 0.9 }), photo('ascunsa'),
      photo('veche', { mediaUri: undefined }), photo('editata', { mediaUri: undefined, copyOf: 'a' })
    ], new Set(['ascunsa']));
    expect(c.photos.map(p => p.id)).toEqual(['a']);
    expect(c.documents).toBe(2);
    expect(c.unreachable).toBe(1);
  });
  it('un copil lângă un afiș plin de text nu e document', () => {
    expect(chooseForCopy([photo('serbare', { textCoverage: 0.9, faceCount: 1 })], new Set()).photos).toHaveLength(1);
  });
});

describe('căile', () => {
  it('an, lună cu nume, fișier', () => {
    const [i] = planCopy([photo('IMG')], new Set(), [], 'Cherrypic', names);
    expect(`${i.dir}/${i.name}`).toBe('Cherrypic/2026/12 Decembrie/IMG.jpg');
  });
  it('luna e cea din locul pozei: revelionul de la Tokyo rămâne în ianuarie', () => {
    expect(monthKey({ capturedAt: Date.UTC(2026, 11, 31, 15, 30), capturedOffsetMin: 540 })).toBe('2027/01');
  });
  it('fără dată, într-un folder al lor', () => {
    expect(planCopy([photo('x', { capturedAt: undefined })], new Set(), [], 'Cherrypic', names)[0].dir).toBe('Cherrypic/Fără dată');
  });
  it('numele duble primesc număr, și față de ce e deja în folder, indiferent de literele mari', () => {
    const files = [{ path: '2026/12 Decembrie/img.JPG', uri: 'u', size: 5 }];
    const plan = planCopy([photo('a', { fileName: 'IMG.jpg' }), photo('b', { fileName: 'IMG.jpg' })], new Set(), files, 'Cherrypic', names);
    expect(plan.map(i => i.name)).toEqual(['IMG (2).jpg', 'IMG (3).jpg']);
  });
  it('luna existentă se refolosește și după ce aplicația trece pe altă limbă', () => {
    const files = [{ path: '2026/12 December/x.jpg', uri: 'u', size: 5 }];
    expect(planCopy([photo('a')], new Set(), files, 'Cherrypic', names)[0].dir).toBe('Cherrypic/2026/12 December');
  });
  it('folderul ales chiar „Cherrypic” nu primește altul în el', () => {
    expect(copyRoot('cherrypic')).toBe('');
    expect(copyRoot('Poze')).toBe('Cherrypic');
  });
  it('nume care merg pe un card FAT, cu extensia păstrată', () => {
    expect(safeFileName('a/b:c?.jpg')).toBe('b_c_.jpg');
    expect(safeFileName('...')).toBe('poza.jpg');
    expect(safeFileName(`${'x'.repeat(300)}.heic`)).toMatch(/^x+\.heic$/);
    expect(safeFileName(`${'x'.repeat(300)}.heic`).length).toBeLessThanOrEqual(80);
  });
});

describe('copierea', () => {
  it('copiază pe loturi și verifică numărătoarea', async () => {
    const card = fakeCard(), ledger = fakeLedger(), seen: number[] = [];
    const photos = Array.from({ length: 45 }, (_, i) => photo(`p${i}`));
    const r = await start(card, ledger, photos, { onProgress: p => seen.push(p.done) });
    expect(r).toMatchObject({ stopped: null, safe: 45, copied: 45, left: 0 });
    expect(card.batches).toEqual([COPY_BATCH, COPY_BATCH, 5]);
    expect(seen).toEqual([0, 20, 40, 45]);
    expect([...ledger.map.values()].every(x => x.state === 'done')).toBe(true);
  });

  it('a doua oară nu mai copiază nimic; doar pozele noi', async () => {
    const card = fakeCard(), ledger = fakeLedger();
    const photos = [photo('a'), photo('b')];
    await start(card, ledger, photos);
    const r = await start(card, ledger, [...photos, photo('noua')]);
    expect(r).toMatchObject({ copied: 1, safe: 3, left: 0 });
    expect(card.disk.size).toBe(3);
  });

  it('cardul scos la mijloc: spune de ce, apoi continuă de unde a rămas, fără dubluri', async () => {
    const card = fakeCard({ stopAt: 7, stop: 'gone' }), ledger = fakeLedger();
    const photos = Array.from({ length: 30 }, (_, i) => photo(`p${i}`));
    expect(await start(card, ledger, photos)).toMatchObject({ stopped: 'gone', safe: 7, left: 23 });
    card.opts.stopAt = undefined;
    expect(await start(card, ledger, photos)).toMatchObject({ stopped: null, safe: 30, copied: 23 });
    expect(card.disk.size).toBe(30);
  });

  it('aplicația închisă în timpul lotului: ce a apucat să se scrie se recunoaște, neterminatul se șterge', async () => {
    const card = fakeCard(), ledger = fakeLedger([
      { dest: 'card', photoId: 'a', state: 'pending', at: 1 }, { dest: 'card', photoId: 'b', state: 'pending', at: 1 }
    ]);
    card.disk.set('Cherrypic/2026/12 Decembrie/a.jpg', { size: 100 });
    card.disk.set('Cherrypic/2026/12 Decembrie/b.jpg', { size: 40 });
    card.leftovers = ['tree://card/document/Cherrypic/2026/12 Decembrie/b.jpg'];
    const r = await start(card, ledger, [photo('a', { sizeBytes: undefined }), photo('b')]);
    expect(r).toMatchObject({ copied: 1, safe: 2 });
    expect(card.disk.size).toBe(2);
    expect(card.deleted).toEqual(card.leftovers);
  });

  it('după reinstalare (id-uri noi, evidență goală) potrivește după nume și mărime', async () => {
    const card = fakeCard(), first = fakeLedger();
    await start(card, first, [photo('v1', { fileName: 'IMG.jpg' }), photo('v2', { fileName: 'IMG.jpg', capturedAt: dec(6) })]);
    const fresh = fakeLedger();
    const r = await start(card, fresh, [photo('n1', { fileName: 'IMG.jpg' }), photo('n2', { fileName: 'IMG.jpg' }), photo('n3', { fileName: 'IMG.jpg' })]);
    // Două fișiere acoperă două poze; a treia, cu același nume, se copiază.
    expect(r).toMatchObject({ copied: 1, safe: 3 });
    expect(fresh.map.size).toBe(3);
  });

  it('același nume, altă mărime: e altă poză', () => {
    const files = [{ path: '2026/12 Decembrie/IMG.jpg', uri: 'u', size: 999 }];
    expect(reconcile([photo('a', { fileName: 'IMG.jpg' })], [], files, 'card').done.size).toBe(0);
  });

  it('ștearsă de pe card de om: nu mai scrie „copiată”', async () => {
    const card = fakeCard(), ledger = fakeLedger();
    await start(card, ledger, [photo('a'), photo('b')]);
    card.disk.delete('Cherrypic/2026/12 Decembrie/a.jpg');
    const r = reconcile([photo('a'), photo('b')], [...ledger.map.values()], [{ path: '2026/12 Decembrie/b.jpg', uri: 'tree://card/document/Cherrypic/2026/12 Decembrie/b.jpg', size: 100 }], 'card');
    expect(r.lost).toEqual(['a']);
    expect(await start(card, ledger, [photo('a'), photo('b')])).toMatchObject({ copied: 1, safe: 2 });
  });

  it('folderul care nu se lasă citit oprește totul: nimic nu se copiază de două ori', async () => {
    const card = fakeCard();
    card.native.listTree = async () => { throw new Error('listare'); };
    await expect(start(card, fakeLedger(), [photo('a')])).rejects.toThrow();
    expect(card.written).toBe(0);
  });

  it('oprit de om, ilizibile și ascunse între timp', async () => {
    const card = fakeCard({ broken: ['p1'] }), photos = Array.from({ length: 25 }, (_, i) => photo(`p${i}`));
    let stop = false;
    const r = await start(card, fakeLedger(), photos, { stillWanted: id => id !== 'p0', stopRequested: () => stop, onProgress: p => { if (p.done > 0) stop = true; } });
    expect(r).toMatchObject({ stopped: 'cancelled', safe: 18, unreadable: 1, left: 7 });
  });
});
