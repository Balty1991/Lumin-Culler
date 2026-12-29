import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { PersonPage } from './PersonPage';

vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollTo ??= () => undefined;

/** Câte o poză bună cu Mia pe lună, din ianuarie 2024. */
const photos = Array.from({ length: 14 }, (_, i) => ({
  id: `m${i}`, fileName: `m${i}.jpg`, status: 'selected', aiScore: 60, aesthetic: 6 + i / 100, faceCount: 1, personNames: ['Mia'], personMatches: [], sharpness: 80, exposure: 50,
  allEyesOpen: true, bestSmile: .5, rating: 0, aiDecided: true, sceneTags: [], aiFactors: [], capturedAt: new Date(2024, i, 5, 12).getTime(), importedAt: 1
}) as unknown as PhotoView);
const page = (list = photos) => <PersonPage name="Mia" list={list} people={[]} onBack={() => undefined} onRenamed={() => undefined} />;
const row = () => within(screen.getByRole('region', { name: 'Cele mai bune cu Mia' }));
const shown = () => row().getAllByRole('button').filter(b => /202\d/.test(b.getAttribute('aria-label') ?? '')).map(b => b.getAttribute('aria-label'));

beforeEach(() => { localStorage.clear(); useStore.setState({ locale: 'ro', photos, persons: [] } as never); useLx.setState({ viewer: null }); });

describe('„Cele mai bune cu Mia” pe pagina ei', () => {
  it('scoți una și nu mai revine, fixezi alta și rămâne; galeria nu se schimbă', async () => {
    const { unmount } = render(page());
    expect(shown()).toHaveLength(12);
    expect(shown()).not.toContain('5 ianuarie 2024');
    fireEvent.click(row().getByRole('button', { name: 'Schimbă' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Cele mai bune cu Mia' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Scoate de aici · 5 februarie 2025' }));
    expect(sheet.queryByRole('button', { name: 'Scoate de aici · 5 februarie 2025' })).toBeNull();
    // Locul e luat de următoarea; focusul rămâne în foaie.
    expect(sheet.getAllByRole('button', { name: /^Scoate de aici/ })).toHaveLength(12);
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    const pin = sheet.getByRole('button', { name: 'Rămâne · 5 martie 2024' });
    fireEvent.click(pin);
    expect(pin.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(sheet.getByRole('button', { name: 'Închide' }));
    unmount();

    // Vin poze noi, mai frumoase: selecția se schimbă singură, alegerile omului rămân.
    const fresh = Array.from({ length: 12 }, (_, i) => ({ ...photos[0], id: `n${i}`, aesthetic: 9, capturedAt: new Date(2025, 3 + i, 9, 12).getTime() }) as PhotoView);
    render(page([...photos, ...fresh]));
    expect(shown()).toHaveLength(12);
    expect(shown()).toContain('5 martie 2024 · Rămâne');
    expect(shown()).toContain('9 martie 2026');
    expect(shown()).not.toContain('5 februarie 2025');
    expect(useStore.getState().photos).toBe(photos);

    // Și se poate pune la loc.
    fireEvent.click(row().getByRole('button', { name: 'Schimbă' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pune la loc · 5 februarie 2025' }));
    expect(screen.queryByText('Scoase de tine')).toBeNull();
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
  });

  it('se deschide în poza mare, iar sub trei poze bune nu apare deloc', async () => {
    const { unmount } = render(page());
    fireEvent.click(row().getByRole('button', { name: '5 februarie 2025' }));
    await waitFor(() => expect(useLx.getState().viewer?.ids).toHaveLength(12));
    unmount();
    render(page([photos[0], photos[1], { ...photos[2], status: 'review' }]));
    expect(screen.queryByText('Cele mai bune cu Mia')).toBeNull();
  });
});
