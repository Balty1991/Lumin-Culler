import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { seriesPairs, tasteActions, tasteSignature, type TastePhoto } from './tasteApply';

describe('seriesPairs', () => {
  it('perechi doar din alegerile omului, în aceeași serie', () => {
    const pairs = seriesPairs([
      { id: 'a', groupId: 'g', status: 'selected', aiDecided: false },
      { id: 'b', groupId: 'g', status: 'rejected', aiDecided: false },
      { id: 'c', groupId: 'g', status: 'rejected', aiDecided: true },
      { id: 'd', groupId: 'h', status: 'rejected', aiDecided: false },
      { id: 'e', status: 'selected', aiDecided: false }
    ]);
    expect(pairs).toEqual([{ w: 'a', l: 'b' }]);
  });
});

describe('tasteActions: gustul nu păstrează singur ce un om n-ar păstra', () => {
  const ph = (o: Partial<TastePhoto> & { id: string }): TastePhoto => ({
    status: 'review', aiDecided: true, faceCount: 1, allEyesOpen: true, aiScore: 50, sharpness: 70, exposure: 50, groupEyesOpenRatio: 1, ...o
  });
  const loved = () => 0.95;

  it('păstrează o poză nehotărâtă, reușită, pe gustul tău', () => {
    expect(tasteActions([ph({ id: 'a' })], loved).keep).toEqual(['a']);
  });

  it('nu păstrează o poză mișcată sau cu ochii închiși, oricât ar semăna cu ce păstrezi', () => {
    const r = tasteActions([ph({ id: 'miscata', sharpness: 20 }), ph({ id: 'clipit', allEyesOpen: false, groupEyesOpenRatio: 0 })], loved);
    expect(r.keep).toEqual([]);
  });

  it('regulile din motive: neclară cu un om drag, da; ochii închiși sau un necunoscut, nu', () => {
    const learned = { rules: new Set(['loved', 'strangers'] as const), loved: new Set(['Mia']) };
    const list = [ph({ id: 'Mia', sharpness: 20, personNames: ['Mia'] }), ph({ id: 'Luca', sharpness: 20, personNames: ['Luca'] }),
      ph({ id: 'clipit', sharpness: 20, personNames: ['Mia'], allEyesOpen: false }), ph({ id: 'necunoscut' }), ph({ id: 'peisaj', faceCount: 0 })];
    expect(tasteActions(list, loved, undefined, learned).keep).toEqual(['Mia', 'peisaj']);
    expect(tasteActions(list, loved).keep).toEqual(['necunoscut', 'peisaj']);
  });

  it('nu scoate de la „Nu păstrez” dublura mai slabă dintr-o serie', () => {
    const r = tasteActions([
      ph({ id: 'pastrata', groupId: 'g', status: 'selected' }),
      ph({ id: 'dublura', groupId: 'g', status: 'rejected' }),
      ph({ id: 'alta', groupId: 'g', status: 'review' })
    ], loved);
    expect(r.keep).toEqual([]);
  });

  it('dintr-o serie fără nimic păstrat, păstrează cel mult un cadru', () => {
    const r = tasteActions([ph({ id: 'x', groupId: 'h' }), ph({ id: 'y', groupId: 'h' })], loved);
    expect(r.keep).toEqual(['x']);
  });

  it('nu atinge ce a hotărât omul; fără oameni, „n-ai păstra-o” coboară un pas', () => {
    const r = tasteActions([
      ph({ id: 'om', aiDecided: false, status: 'review' }),
      ph({ id: 'peisaj', faceCount: 0, status: 'selected' }),
      ph({ id: 'peisaj2', faceCount: 0, status: 'review' }),
      ph({ id: 'copil', faceCount: 1, status: 'selected' })
    ], () => 0.05);
    expect(r).toEqual({ keep: [], toReview: ['peisaj'], drop: ['peisaj2'] });
  });

  it('păstrată de AI, dar sub mijloc: te întreabă; cei din poze rămân păstrați', () => {
    const list = [ph({ id: 'peisaj', faceCount: 0, status: 'selected' }), ph({ id: 'ana', status: 'selected' }), ph({ id: 'rex', faceCount: 0, status: 'selected', petNames: ['Rex'] })];
    expect(tasteActions(list, () => 0.49)).toEqual({ keep: [], toReview: ['peisaj'], drop: [] });
    expect(tasteActions(list, () => 0.51).toReview).toEqual([]);
  });

  it('regula „cei dragi” își are pragul ei: nota mică a unei poze neclare n-o mai ține pe loc', () => {
    const learned = { rules: new Set(['loved'] as const), loved: new Set(['Mia']) };
    const list = [ph({ id: 'mia', sharpness: 20, personNames: ['Mia'] }), ph({ id: 'ana', personNames: ['Ana'] })];
    expect(tasteActions(list, () => 0.65, undefined, learned).keep).toEqual(['mia']);
    expect(tasteActions(list, () => 0.65).keep).toEqual([]);
    expect(tasteActions(list, () => 0.55, undefined, learned).keep).toEqual([]);
  });

  it('nu scoate niciodată o poză cu un animal, numit sau doar recunoscut', () => {
    const r = tasteActions([
      ph({ id: 'caine', faceCount: 0, status: 'review', sceneTags: ['dog'] }),
      ph({ id: 'rex', faceCount: 0, status: 'review', petNames: ['Rex'] })
    ], () => 0.05);
    expect(r.drop).toEqual([]);
  });
});

describe('tasteActions: plasa de siguranță pentru oameni', () => {
  const ph = (o: Partial<TastePhoto> & { id: string }): TastePhoto => ({
    status: 'review', aiDecided: true, faceCount: 0, allEyesOpen: true, aiScore: 30, sharpness: 70, exposure: 50, groupEyesOpenRatio: 1, ...o
  });
  const unloved = () => 0.05;
  it('nu scoate un peisaj protejat, dar scoate un peisaj care nu-ți place (comportamentul vechi)', () => {
    expect(tasteActions([ph({ id: 'peisaj' })], unloved).drop).toEqual(['peisaj']);
  });
  it('nu scoate poza cu oameni fără față: etichete, motivul „oamenii sunt departe” sau CLIP', () => {
    const r = tasteActions([
      ph({ id: 'eticheta', sceneTags: ['child'] }),
      ph({ id: 'nota', contentNotes: ['peopleFar'] }),
      ph({ id: 'clip' })
    ], unloved, p => p.id === 'clip');
    expect(r.drop).toEqual([]);
    expect(r.toReview).toEqual([]);
  });
});

describe('tasteSignature: fără decizii noi, gustul nu se mai antrenează', () => {
  const a = [{ id: 'p1', y: 1 as const }, { id: 'p2', y: 0 as const }];
  it('aceleași alegeri, în orice ordine = aceeași amprentă; orice schimbare = alta', () => {
    const sig = tasteSignature(a, [{ w: 'p1', l: 'p2' }]);
    expect(tasteSignature([...a].reverse(), [{ w: 'p1', l: 'p2' }])).toBe(sig);
    expect(tasteSignature([a[0], { id: 'p2', y: 1 }], [{ w: 'p1', l: 'p2' }])).not.toBe(sig);
    expect(tasteSignature(a, [])).not.toBe(sig);
    expect(tasteSignature([...a, { id: 'p3', y: 0 }], [{ w: 'p1', l: 'p2' }])).not.toBe(sig);
  });
});
