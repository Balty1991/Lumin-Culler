import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoView } from '../state/store';

const h = vi.hoisted(() => ({ find: vi.fn(), share: vi.fn(async () => {}), saved: undefined as unknown }));
vi.mock('../core/nativeFaceMesh', () => ({ isNativeFaceMeshAvailable: () => true, findAllFaces: h.find }));
vi.mock('./sharp', () => ({ loadEditable: async () => { const img = new Image(); Object.defineProperties(img, { naturalWidth: { value: 100 }, naturalHeight: { value: 100 } }); return { img, low: false }; }, originalUri: async () => 'content://x' }));
vi.mock('./collage', () => ({ shareCollage: h.share }));
vi.mock('./useHoldAnalysis', () => ({ useHoldAnalysis: () => {} }));
vi.mock('../core/db', () => ({ db: { analyses: { get: async () => h.saved } } }));
vi.mock('./context', () => ({ useTr: () => (k: string) => k }));

import { ShareShield } from './ShareShield';

type First = (l: number[][]) => void;
const flush = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); });
const send = () => screen.queryByRole('button', { name: /lx\.shield\.send/ }) as HTMLButtonElement | null;
const open = () => render(<ShareShield photo={{ id: 'a' } as PhotoView} onClose={() => {}} onOriginal={() => {}} />);

beforeEach(() => { h.find.mockReset(); h.share.mockClear(); h.saved = undefined; });
afterEach(cleanup);

describe('„Trimite protejat”: când se poate trimite', () => {
  it('butonul se deschide după prima căutare, iar fețele de departe se adaugă fără să-l închidă', async () => {
    let first: First = () => {}, end: (l: number[][]) => void = () => {};
    h.find.mockImplementation((_s: unknown, f: First) => { first = f; return new Promise(r => { end = r; }); });
    open(); await flush();
    expect(send()!.disabled).toBe(true);
    await act(async () => first([[.1, .1, .2, .2]]));
    expect(send()!.disabled).toBe(false);
    expect(document.querySelectorAll('.lx-shield-face')).toHaveLength(1);
    await act(async () => end([[.1, .1, .2, .2], [.7, .7, .05, .05]])); await flush();
    expect(document.querySelectorAll('.lx-shield-face')).toHaveLength(2);
    expect(send()!.disabled).toBe(false);
  });
  it('și după analiză se așteaptă căutarea fețelor din profil, ca un copil să nu plece neacoperit', async () => {
    let first: First = () => {};
    h.saved = { faces: [{ box: [.1, .1, .2, .2], personName: 'Mia' }], facesSearched: 2 };
    h.find.mockImplementation((_s: unknown, f: First) => { first = f; return new Promise(() => {}); });
    open(); await flush();
    expect(send()!.disabled).toBe(true);
    expect(h.find.mock.calls[0][2]).toBe(2);
    await act(async () => first([[.7, .7, .05, .05]]));
    expect(send()!.disabled).toBe(false);
    expect(document.querySelectorAll('.lx-shield-face.on')).toHaveLength(1);
  });
  it('fără căutarea nouă rămân fețele din analiză, iar trimiterea merge', async () => {
    h.saved = { faces: [{ box: [.1, .1, .2, .2] }], facesSearched: 2 };
    h.find.mockRejectedValue(new Error('x'));
    open(); await flush();
    expect(send()!.disabled).toBe(false);
  });
  it('o căutare care nu reușește nu lasă trimiterea să plece; se reia', async () => {
    h.find.mockRejectedValueOnce(new Error('x')).mockImplementationOnce(async (_s: unknown, f: First) => { f([]); return []; });
    open(); await flush();
    expect(send()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'v401.shield.again' })); await flush();
    expect(send()!.disabled).toBe(false);
  });
});
