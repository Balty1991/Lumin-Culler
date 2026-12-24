// Doar numele: pe telefon, amprenta fețelor e nativă; în browser le lipim pe fețele găsite de aplicație, ca omul care scrie „Mia”.
const { open, map, list } = require('./lib');
const N = { A1: { 0: 'Mia' }, A3: null, B05: { 0: 'Mia' }, B06: { 0: 'Mia' }, B07: { 0: 'Luca' }, B08: { 0: 'Mia' }, B09: { 1: 'Mia', 3: 'Luca' }, B10: { 0: 'Mia' }, B11: { 0: 'Mia' }, B12: { 0: 'Luca' }, B14: { 0: 'Mia' }, B15: { 2: 'Mia', 3: 'Luca' }, B16: { 0: 'Mia' }, C30: { 0: 'Mia' }, A4: { 0: 'Mia' }, A2: { 2: 'Mia', 3: 'Luca' }, A2d: { 1: 'Mia', 3: 'Luca' }, A3a: { 0: 'Mia', 1: 'Luca' }, A3b: { 0: 'Mia', 1: 'Luca' }, A3c: { 1: 'Mia', 0: 'Luca' }, A3d: { 0: 'Mia', 1: 'Luca' } };
(async () => { const { ctx, p } = await open({ dsf: 1, prof: process.argv[2] || 'prof', at: null });
  await p.evaluate(async ({ N, map }) => { const { db } = await import('/src/core/db.ts');
    await db.persons.bulkPut(['Mia', 'Luca'].map(n => ({ id: 'per-' + n.toLowerCase(), name: n, embeddings: [], descriptors: [], createdAt: Date.now(), updatedAt: Date.now() })));
    for (const x of await db.photos.toArray()) { const f = map[x.fileName], n = N[f.slice(0, 3)] || N[f.slice(0, 2)]; if (!n) continue; const a = await db.analyses.get(x.id);
      await db.analyses.update(x.id, { faces: a.faces.map((q, i) => n[i] ? { ...q, personId: 'per-' + n[i].toLowerCase(), personName: n[i], isKnown: true, similarity: .92 } : q) }); }
  }, { N, map });
  await p.reload(); await p.waitForTimeout(4000); for (const x of await list(p)) if (x.n.length) console.log(map[x.f], x.s, x.n.join()); await ctx.close(); })();
