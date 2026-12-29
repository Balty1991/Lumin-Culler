import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { monthStart } from './coverage';
import { useLx } from './lxStore';

/** Ecranul „Ordine”: starea, un singur buton roșu și harta lunilor, exact cât e adevărat. */
let native = false;
let onPhone = new Map<number, number>();
vi.mock('../core/nativeMediaLibrary', async orig => ({ ...(await orig<typeof import('../core/nativeMediaLibrary')>()), isNativeMediaLibraryAvailable: () => native }));
vi.mock('./coverage', async orig => ({ ...(await orig<typeof import('./coverage')>()), useGalleryMonths: () => onPhone }));
import { CleanScreen } from './CleanScreen';

const NOW = new Date(2026, 10, 12, 12).getTime();
const lot = (n: number, y: number, m: number, o: Partial<PhotoView> = {}) => Array.from({ length: n }, (_, i) => ({
  id: `${y}-${m}-${o.status ?? 's'}-${i}`, fileName: `${i}.jpg`, status: 'selected', aiDecided: true, aiScore: 60, sharpness: 60, exposure: 60, faceCount: 0, personNames: [], sceneTags: [], importedAt: 1,
  capturedAt: new Date(y, m, 1 + (i % 27), 12).getTime(), ...o
}) as unknown as PhotoView);
const gallery = () => [...lot(20, 2025, 6), ...lot(20, 2026, 4), ...lot(4, 2026, 8), ...lot(6, 2026, 8, { status: 'review' })];
const counted = (list: readonly PhotoView[]) => { const out = new Map<number, number>(); for (const p of list) { const m = monthStart(p.capturedAt!); out.set(m, (out.get(m) ?? 0) + 1); } return out; };
const red = (c: HTMLElement) => c.querySelectorAll('.v38-main');

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lumin-gallery-read-started', '1');
  native = false; onPhone = new Map();
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
  useStore.setState({ locale: 'ro', collections: [], progress: null, premiumLocked: true, photos: gallery() } as never);
  useLx.setState({ reader: null, sortIds: null, sortMonth: null, viewer: null, tab: 'clean' });
  return () => vi.useRealTimers();
});

describe('Ordine', () => {
  it('spune câte luni sunt în ordine și ce urmează; butonul deschide întrebările lunii', () => {
    const { container } = render(<CleanScreen />);
    expect(screen.getByText('2 din 3 luni sunt în ordine')).toBeTruthy();
    expect(screen.getByText('Urmează septembrie 2026: 6 poze de ales.')).toBeTruthy();
    expect(red(container)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Începem cu septembrie' }));
    expect(useLx.getState().sortIds).toHaveLength(6);
    expect(useLx.getState().sortMonth).toBe(new Date(2026, 8, 1).getTime());
  });

  it('pe hartă, luna deschisă duce la întrebări, cea gata la pozele ei, iar anii se desfac pe rând', () => {
    render(<CleanScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Septembrie 2026, 6 poze de ales' }));
    expect(useLx.getState().sortIds).toHaveLength(6);
    useLx.setState({ sortIds: null });
    fireEvent.click(screen.getByRole('button', { name: 'Mai 2026, în ordine' }));
    expect(useLx.getState().viewer?.ids).toHaveLength(20);
    expect(screen.queryByRole('button', { name: 'Iulie 2025, în ordine' })).toBeNull();
    fireEvent.click(screen.getByText('2025').closest('button')!);
    expect(screen.getByRole('button', { name: 'Iulie 2025, în ordine' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mai 2026, în ordine' })).toBeNull();
  });

  it('ce a hotărât AI-ul singur stă la vedere și duce la AI-ul tău', () => {
    render(<CleanScreen />);
    fireEvent.click(screen.getByText('Am hotărât singur la 44 de poze'));
    expect(useLx.getState().tab).toBe('ai');
  });

  it('galeria citită pe sfert: nicio lună în ordine, iar primul lucru e citirea', () => {
    native = true;
    onPhone = counted(gallery()); onPhone.set(new Date(2024, 2, 1).getTime(), 150);
    const { container } = render(<CleanScreen />);
    expect(screen.getByText('Am citit 50 din 200 de poze')).toBeTruthy();
    expect(red(container)[0].textContent).toBe('Analizează toată galeria');
    expect(container.textContent).not.toMatch(/sunt în ordine|\d în ordine/);
    expect(container.querySelector('.v41o-month.done')).toBeNull();
  });

  it('cât se citește, spune cât a citit și duce la citire', () => {
    native = true;
    onPhone = counted(gallery()); onPhone.set(new Date(2024, 2, 1).getTime(), 150);
    useLx.setState({ reader: { done: 50, total: 200 } });
    render(<CleanScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Vezi citirea' }));
    expect(useLx.getState().tab).toBe('today');
  });

  it('numărătoarea telefonului n-a mers: titlul e ce urmează, nu o socoteală', () => {
    native = true;
    const { container } = render(<CleanScreen />);
    expect(within(container.querySelector('.v38-clean-ov') as HTMLElement).getByText('Punem în ordine septembrie 2026?')).toBeTruthy();
    expect(container.querySelector('.v41o-month.done')).toBeNull();
  });

  it('o galerie mică, toată hotărâtă: nimic de ales, fără vorbe despre luni', () => {
    useStore.setState({ photos: lot(3, 2026, 4) } as never);
    const { container } = render(<CleanScreen />);
    expect(screen.getByText('Nimic de ales acum')).toBeTruthy();
    expect(red(container)).toHaveLength(0);
    expect(container.textContent).not.toMatch(/în ordine$|luni sunt/);
  });

  it('peste 4.000 de poze, socoteala vine pe bucăți, apoi spune același lucru', async () => {
    useStore.setState({ photos: [...gallery(), ...lot(4500, 2022, 3)] } as never);
    render(<CleanScreen />);
    expect(await screen.findByText('3 din 4 luni sunt în ordine')).toBeTruthy();
  });
});
