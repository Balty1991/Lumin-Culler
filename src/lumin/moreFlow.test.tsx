// Întrebările de la Oameni pe baza reală: după un nume vine „Mai e … aici?”, iar grupul abia numit nu
// mai e întrebat nicio clipă (raportat cu filmare: „E Test?” despre grupul Test).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('./FaceThumb', () => ({ FaceThumb: ({ photoId }: { photoId: string }) => <i data-face={photoId} /> }));
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { PeopleGrid } from './People';

const at = (s: number, k = 1) => [s, k * Math.sqrt(1 - s * s), 0, 0];
const put = async (id: string, embedding: number[], extra: Record<string, unknown> = {}) => {
  const t = 1.7e12;
  await db.photos.put({ id, fileName: id, importedAt: t, capturedAt: t, status: 'selected', width: 4000, height: 3000 } as unknown as PhotoRecord);
  await db.analyses.put({ photoId: id, faces: [{ box: [.3, .3, .2, .3], personId: null, personName: null, similarity: undefined, embedding, embeddingModel: 'sface2', aligned: true, quality: { px: 300, turn: 0, sharp: 200 }, ...extra }], faceCount: 1, knownFaceCount: 0, strangerCount: 1 } as unknown as AnalysisRecord);
};
const names = async () => Object.fromEntries((await db.analyses.toArray()).map(a => [a.photoId, a.faces[0].personName]));
const load = async () => {
  const photos = (await db.photos.toArray()).map(p => ({ ...p, personNames: [], tags: [] }));
  useStore.setState({ photos, persons: [], locale: 'ro', notice: null } as never);
};

describe('Oameni, după un nume', () => {
  beforeEach(async () => { localStorage.clear(); await Promise.all([db.photos.clear(), db.analyses.clear(), db.persons.clear()]); useLx.setState({ reader: null, faceProgress: null } as never); });
  afterEach(cleanup);

  it('un grup numit nu mai e întrebat, iar „Mai e … aici?” scrie doar ce e bifat', async () => {
    await put('g1', [1, 0, 0, 0]); await put('g2', [.99, 0, 0, .1]);
    await put('s1', at(.415)); await put('s2', at(.39, -1)); await put('vag', [.34, 0, Math.sqrt(1 - .34 ** 2), 0]); await put('strain', [0, 0, 0, 1]);
    await load();
    const titles = new Set<string>();
    const { container } = render(<PeopleGrid />);
    const watch = new MutationObserver(() => { const h = container.querySelector('.v40-who h2')?.textContent; if (h) titles.add(h); });
    watch.observe(container, { childList: true, subtree: true, characterData: true });
    fireEvent.click(await screen.findByText('Mama', { selector: '.v40-who-names button' }));
    await screen.findByText('Mai e Mama aici?');
    const tiles = [...container.querySelectorAll<HTMLButtonElement>('.v40-more .v40-people button')];
    expect(tiles.map(b => b.querySelector('i')!.dataset.face).sort()).toEqual(['s1', 's2']);
    expect(tiles.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    fireEvent.click(tiles.find(b => b.querySelector('[data-face=s1]'))!);
    fireEvent.click(screen.getByText('Da, cele bifate'));
    await waitFor(async () => expect((await names()).s1).toBe('Mama'));
    await waitFor(() => expect(container.querySelector('.v40-more')).toBeNull());
    expect(await names()).toEqual({ g1: 'Mama', g2: 'Mama', s1: 'Mama', s2: null, vag: null, strain: null });
    watch.disconnect();
    expect([...titles]).not.toContain('E Mama?');
  });

  it('o față numită din „Alte fețe” întreabă imediat de cele care îi seamănă', async () => {
    await put('a', [1, 0, 0, 0]); await put('b', at(.435)); await put('c', [0, 0, 1, 0]);
    await load();
    const { container } = render(<PeopleGrid />);
    const tile = (id: string) => container.querySelector(`.v40-loose [data-face=${id}]`)?.closest('button');
    await waitFor(() => expect(tile('c')).toBeTruthy());
    fireEvent.click(tile('a')!);
    expect(tile('b')!.className).toBe('near');
    expect(tile('c')!.className).toBe('');
    fireEvent.click(screen.getByText('Cine e?', { selector: '.lx-pickbar button' }));
    fireEvent.change(screen.getByLabelText('Numele'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByText('Gata'));
    await screen.findByText('E Ana?');
    fireEvent.click(screen.getByText('Da'));
    await waitFor(async () => expect(await names()).toEqual({ a: 'Ana', b: 'Ana', c: null }));
  });

  it('„Nu e om” scoate fața de la Oameni', async () => {
    await put('a', [1, 0, 0, 0]); await put('pisica', [0, 1, 0, 0]);
    await load();
    const { container } = render(<PeopleGrid />);
    await waitFor(() => expect(container.querySelector('.v40-loose [data-face=pisica]')).toBeTruthy());
    fireEvent.click(container.querySelector('.v40-loose [data-face=pisica]')!.closest('button')!);
    fireEvent.click(screen.getByText('Nu e om'));
    await waitFor(() => expect(container.querySelector('[data-face=pisica]')).toBeNull());
    expect(container.querySelector('[data-face=a]')).toBeTruthy();
  });
});
