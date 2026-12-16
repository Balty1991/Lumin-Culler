import 'fake-indexeddb/auto';
import { describe, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { writeFileSync } from 'node:fs';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { CleanPreviewSheet } from './CleanPreviewSheet';
import { SwipeSort } from './SwipeSort';
import { db } from '../core/db';
import { getCachedThumbUrl, peekThumbUrl, clearThumbUrlCache } from '../core/thumbUrlCache';
import { getCachedPreviewUrl, clearPreviewUrlCache } from '../core/previewUrlCache';
import { recordTwinDecision } from './twin';
import { recordDailyGuess } from '../core/tasteScore';
import { recordPersonDecision } from '../core/personTaste';

/**
 * BANC DE MĂSURĂ — Muse val 11, Partea A2 (K2). NU e test de produs: măsoară, nu afirmă.
 * Rulează cu: npx vitest run src/lumin/__k2_measure.test.tsx
 */
const photo = (id: string, o: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'rejected', aiScore: 30, aiDecided: true, faceCount: 0, personNames: [], sharpness: 5,
  exposure: 50, allEyesOpen: true, bestSmile: 0, sceneTags: [], aiFactors: [], sizeBytes: 2_000_000,
  createdAt: 1_700_000_000_000, ...o
} as unknown as PhotoView);

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const wait = (ms: number) => act(async () => { await new Promise(r => setTimeout(r, ms)); });

beforeEach(() => { try { localStorage.clear(); } catch { /* */ } });

describe('K2 · grila de curățenie (CleanPreviewSheet + TrashReasonGrid)', () => {
  for (const n of [50, 300, 1000]) {
    it(`deschidere + cruțare la ${n} poze`, async () => {
      const list = Array.from({ length: n }, (_, i) => photo(`g${i}`));
      useStore.setState({ photos: list, locale: 'ro', setStatus: vi.fn(async () => undefined) } as never);
      const times: number[] = [];
      let nodes = 0;
      for (let run = 0; run < 3; run++) {
        const t0 = performance.now();
        const r = render(<CleanPreviewSheet title="Test" list={list} onClose={() => {}} onTrash={() => {}} />);
        times.push(performance.now() - t0);
        if (run === 0) nodes = document.querySelectorAll('.lx-sheet *').length;
        if (n === 1000 && run === 0) writeFileSync('/tmp/k2-grid1000.html', document.body.innerHTML);
        if (n === 300 && run === 0) writeFileSync('/tmp/k2-grid300.html', document.body.innerHTML);
        r.unmount();
        document.body.innerHTML = '';
      }
      // cruțarea unei poze: timpul de re-randare după un clic pe o celulă
      const r = render(<CleanPreviewSheet title="Test" list={list} onClose={() => {}} onTrash={() => {}} />);
      const cells = screen.getAllByRole('button', { name: 'Păstreaz-o pe asta' });
      const toggles: number[] = [];
      for (let k = 0; k < 5; k++) {
        const t0 = performance.now();
        fireEvent.click(cells[k * 7 % cells.length]);
        toggles.push(performance.now() - t0);
      }
      r.unmount();
      console.log(`K2GRID n=${n} deschidere_ms=[${times.map(x => x.toFixed(1)).join(', ')}] median=${median(times).toFixed(1)} noduriDOM=${nodes} celule=${cells.length} crutare_ms_median=${median(toggles).toFixed(1)} toggles=[${toggles.map(x => x.toFixed(1)).join(', ')}]`);
    }, 180000);
  }
});

describe('K2 · sortarea: costul unei decizii', () => {
  it('record* sincron per decizie (100 de apeluri)', () => {
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) {
      recordTwinDecision(true, false, { firm: true, people: false });
      recordDailyGuess({ personal: true, generic: false }, false);
      recordPersonDecision(['Mama'], false);
    }
    console.log(`K2SORT record*_per_decizie_ms=${((performance.now() - t0) / 100).toFixed(3)}`);
  });

  for (const n of [2000, 10000, 30000]) {
    it(`setStatus complet la bibliotecă de ${n}`, async () => {
      const photos = Array.from({ length: n }, (_, i) => photo(`s${i}`, { status: 'review' }));
      useStore.setState({ photos, locale: 'ro' } as never);
      // prefixul sincron din setStatus: două find + un map peste tot tabloul
      const maps: number[] = [];
      for (let k = 0; k < 9; k++) {
        const t0 = performance.now();
        useStore.setState(state => ({ photos: state.photos.map(p => (p.id === 's7' ? { ...p, status: 'selected' as const } : p)) }));
        maps.push(performance.now() - t0);
      }
      const full: number[] = [];
      for (let k = 0; k < 7; k++) {
        const t0 = performance.now();
        await useStore.getState().setStatus(`s${100 + k}`, k % 2 ? 'selected' : 'rejected');
        full.push(performance.now() - t0);
      }
      console.log(`K2SORT n=${n} map+set_ms_median=${median(maps).toFixed(2)} setStatus_complet_ms_median=${median(full).toFixed(2)} full=[${full.map(x => x.toFixed(1)).join(', ')}]`);
    }, 120000);
  }

  it('decizie cap-coadă: ultima decizie dintr-un lot de 6 (sfârșitul sesiunii)', async () => {
    const ids = Array.from({ length: 6 }, (_, i) => `d${i}`);
    const photos = ids.map(id => photo(id, { status: 'review', aiScore: 90 }));
    useStore.setState({ photos, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(ids); });
    const r = render(<SwipeSort />);
    await screen.findByText('1 / 6');
    const totals: number[] = [];
    for (let d = 0; d < 5; d++) {
      const t0 = performance.now();
      fireEvent.click(r.container.querySelector('.lx-round.keep') as HTMLElement);
      for (let w = 0; w < 200 && !screen.queryByText(`${d + 2} / 6`); w++) await wait(10);
      totals.push(performance.now() - t0);
    }
    const t0 = performance.now();
    fireEvent.click(r.container.querySelector('.lx-round.keep') as HTMLElement);
    await wait(400);
    totals.push(performance.now() - t0);
    r.unmount();
    console.log(`K2SORT swipe_lot6 decizii_ms=[${totals.map(x => x.toFixed(0)).join(', ')}] (ultima = sfârșitul sesiunii, fără contor următor)`);
  }, 120000);

  for (const spec of [{ label: 'serie3', ids: ['a1', 'a2', 'a3'], group: true }, { label: 'serie20', ids: Array.from({ length: 20 }, (_, i) => `b${i}`), group: true }, { label: 'simplu20', ids: Array.from({ length: 20 }, (_, i) => `c${i}`), group: false }]) {
    it(`decizie cap-coadă în SwipeSort: ${spec.label}`, async () => {
      const photos = spec.ids.map(id => photo(id, { status: 'review', aiScore: 90, ...(spec.group ? { groupId: 'g1' } : {}) }));
      useStore.setState({ photos, locale: 'ro' } as never);
      act(() => { useLx.getState().openSort(spec.ids); });
      const r = render(<SwipeSort />);
      await screen.findByText(`1 / ${spec.ids.length}`);
      const totals: number[] = [];
      for (let d = 0; d < 3; d++) {
        const t0 = performance.now();
        fireEvent.click(r.container.querySelector('.lx-round.keep') as HTMLElement);
        // așteaptă avansarea: contorul trece la d+2
        for (let w = 0; w < 200 && !screen.queryByText(`${d + 2} / ${spec.ids.length}`); w++) await wait(10);
        totals.push(performance.now() - t0);
      }
      r.unmount();
      console.log(`K2SORT swipe_${spec.label} decizie→următoarea_ms=[${totals.map(x => x.toFixed(0)).join(', ')}] (include FLY_MS=220 proiectat)`);
    }, 120000);
  }
});

describe('K2 · cache-urile de URL-uri (plafonare reală)', () => {
  it('miniaturi: 1000 de poze distincte prin getCachedThumbUrl', async () => {
    let created = 0, revoked = 0;
    const realCreate = URL.createObjectURL, realRevoke = URL.revokeObjectURL;
    URL.createObjectURL = (() => `blob:k2-${++created}`) as never;
    URL.revokeObjectURL = (() => { revoked++; }) as never;
    try {
      await db.thumbnails.clear();
      await db.thumbnails.bulkPut(Array.from({ length: 1000 }, (_, i) => ({ photoId: `t${i}`, blob: new Blob(['x'.repeat(64)]) })) as never);
      clearThumbUrlCache(); created = 0; revoked = 0;
      for (let i = 0; i < 1000; i++) await getCachedThumbUrl(`t${i}`);
      let alive = 0;
      for (let i = 0; i < 1000; i++) if (peekThumbUrl(`t${i}`)) alive++;
      console.log(`K2URL thumb create=${created} revoke=${revoked} vii=${created - revoked} peek=${alive}`);
    } finally { URL.createObjectURL = realCreate; URL.revokeObjectURL = realRevoke; }
  }, 120000);

  it('preview-uri: 200 de poze distincte prin getCachedPreviewUrl', async () => {
    let created = 0, revoked = 0;
    const realCreate = URL.createObjectURL, realRevoke = URL.revokeObjectURL;
    URL.createObjectURL = (() => `blob:k2p-${++created}`) as never;
    URL.revokeObjectURL = (() => { revoked++; }) as never;
    try {
      await db.previews.clear();
      await db.previews.bulkPut(Array.from({ length: 200 }, (_, i) => ({ photoId: `p${i}`, blob: new Blob(['y'.repeat(64)]) })) as never);
      clearPreviewUrlCache(); created = 0; revoked = 0;
      for (let i = 0; i < 200; i++) await getCachedPreviewUrl(`p${i}`);
      console.log(`K2URL preview create=${created} revoke=${revoked} vii=${created - revoked}`);
    } finally { URL.createObjectURL = realCreate; URL.revokeObjectURL = realRevoke; }
  }, 120000);
});
