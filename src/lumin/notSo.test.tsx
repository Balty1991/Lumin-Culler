import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { loadNotSo } from '../core/notSo';
import { buildBackup, restoreBackup } from '../core/backupService';
import { toView, useStore } from '../state/store';
import { explainWhy } from './whyText';
import { claimsOf, fixClaim, fixCountsLine, readFixCounts, undoFix } from './notSoFix';
import { NotSoSheet } from './NotSoSheet';
import { t } from '../i18n';

const tr = (k: string, v?: Record<string, string | number>) => t('ro', k as never, v);
const face = { box: [.3, .2, .3, .3], faceScore: 1, smile: .1, eyesOpen: { left: .1, right: .1 }, isBlinking: true, mouthOpen: false, personId: null, personName: null, similarity: 0, eyeContact: .9 };
const analysis = (id: string, x: Partial<AnalysisRecord> = {}) => ({
  photoId: id, faces: [face], faceCount: 1, knownFaceCount: 0, strangerCount: 1, bestSmile: .1, allEyesOpen: false, sceneType: 'portrait', sharpness: 60, exposure: 50,
  faceEdge: .12, faceEdgeFine: .1, faceStreak: .6, frameEdge: .3, sceneTags: ['child'], aiScore: 40, analyzedAt: 1, ...x
}) as unknown as AnalysisRecord;
const photo = (id: string, x: Partial<PhotoRecord> = {}) => ({ id, fileName: `${id}.jpg`, importedAt: 1, capturedAt: 5, status: 'review', aiDecided: true, dHash: '0', groupId: '', thumb: new Blob(), preview: new Blob(), ...x }) as unknown as PhotoRecord;
const put = async (id: string, p?: Partial<PhotoRecord>, a?: Partial<AnalysisRecord>) => {
  await db.photos.put(photo(id, p)); await db.analyses.put(analysis(id, a));
  useStore.setState({ photos: [toView((await db.photos.get(id))!, await db.analyses.get(id))] });
};
const view = () => useStore.getState().photos[0];
const says = () => explainWhy(view(), { loved: [] }, tr).sentence;

beforeEach(async () => { localStorage.clear(); loadNotSo([]); await db.photos.clear(); await db.analyses.clear(); useStore.setState({ locale: 'ro', photos: [] } as never); });

describe('„Nu e așa”', () => {
  it('foaia arată doar ce s-a spus chiar despre poza asta', async () => {
    await put('a');
    expect(says()).toMatch(/clară|mișcată/);
    expect(claimsOf({ ...view(), sentence: says() }, 0, tr).map(c => c.kind).sort()).toEqual(['blurry', 'eyes']);
    expect(claimsOf({ status: 'review', personNames: [], sentence: 'Cred că n-ai păstra-o: nu zâmbește.' }, 0, tr)).toEqual([]);
  });

  it('afirmația dispare, nota urcă, iar o citire nouă nu o aduce înapoi', async () => {
    await put('a');
    const was = view().aiScore;
    await fixClaim('a', 'blurry'); await fixClaim('a', 'eyes');
    expect(says()).not.toMatch(/neclară|mișcată|închiși|în jos/);
    expect(view().aiScore).toBeGreaterThan(was);
    // Reanaliza scrie peste rând exact măsurile greșite de dinainte.
    await db.analyses.put(analysis('a'));
    const row = (await db.analyses.get('a'))!;
    expect([row.faceEdge, row.allEyesOpen, row.faces[0].isBlinking]).toEqual([undefined, true, false]);
    // Și după o repornire.
    loadNotSo(await db.photos.toArray());
    await db.analyses.put(analysis('a'));
    expect((await db.analyses.get('a'))!.allEyesOpen).toBe(true);
    expect(fixCountsLine()).toBe('blurry 1, eyes 1');
  });

  it('„Anulează” pune totul la loc', async () => {
    await put('a');
    const said = says(), before = await fixClaim('a', 'blurry');
    await undoFix('a', before!);
    expect(says()).toBe(said);
    expect((await db.photos.get('a'))!.notSo).toBeUndefined();
    expect((await db.analyses.get('a'))!.faceEdge).toBe(.12);
    expect(readFixCounts().blurry).toBe(0);
  });

  it('hotărârea omului nu se atinge, iar o corecție nu aruncă poza', async () => {
    await put('a', { status: 'rejected', aiDecided: false });
    await fixClaim('a', 'blurry');
    expect((await db.photos.get('a'))!).toMatchObject({ status: 'rejected', aiDecided: false });
    await put('b', { status: 'selected' }, { bestSmile: .9, faces: [{ ...face, smile: .9 }] as never, exposure: 5 });
    await fixClaim('b', 'smile');
    expect((await db.photos.get('b'))!.status).not.toBe('rejected');
  });

  it('„nu e o serie”: iese din ea', async () => {
    await put('a', { groupId: 'g1', status: 'rejected' });
    await fixClaim('a', 'series');
    expect((await db.photos.get('a'))!).toMatchObject({ groupId: '', notSo: ['series'] });
    expect(view().status).not.toBe('rejected');
  });

  it('intră în copia de rezervă și se întoarce pe alt telefon', async () => {
    await put('a'); await fixClaim('a', 'eyes');
    const copy = JSON.parse(JSON.stringify(await buildBackup()));
    await db.photos.clear(); await db.analyses.clear(); loadNotSo([]);
    await db.photos.put(photo('z', { fileName: 'a.jpg' })); await db.analyses.put(analysis('z'));
    await restoreBackup(copy);
    expect((await db.photos.get('z'))!.notSo).toEqual(['eyes']);
    expect((await db.analyses.get('z'))!.allEyesOpen).toBe(true);
  });
});

describe('foaia', () => {
  it('corectează la o atingere și lasă „Anulează”; „Poza e bună” e hotărârea obișnuită', async () => {
    await put('a');
    const verdict = vi.fn(), close = vi.fn();
    render(<NotSoSheet photo={view()} sentence={says()} onVerdict={verdict} onClose={close} />);
    fireEvent.click(screen.getByRole('button', { name: /Nu e așa: Ochii sunt închiși/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Anulează' })).toBeTruthy());
    expect(says()).not.toMatch(/închiși/);
    fireEvent.click(screen.getByRole('button', { name: 'Poza e bună' }));
    expect(verdict).toHaveBeenCalledWith(true);
    expect(close).toHaveBeenCalled();
  });
});
