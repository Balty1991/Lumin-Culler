import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { Assistant } from './Assistant';
import { FirstRun } from '../ui/FirstRun';

// jsdom nu implementează scrollIntoView; asistentul îl cheamă la fiecare mesaj.
Element.prototype.scrollIntoView = () => {};

/**
 * Accesibilitate (val 4, G1): butoanele care conțin doar o poză n-au niciun text —
 * fără aria-label, un cititor de ecran le anunță ca „buton”, fără nume. Tiparul e cel
 * al dalei din Galerie: ziua pozei + starea ei, din cheile existente lx.wall.state.*.
 * Testele de aici pică fără etichete: getByRole cu nume nu găsește butoanele.
 */
const base = { importedAt: 0, personNames: [], faceCount: 0, aiScore: 50, status: 'selected' } as unknown as PhotoView;
const p = (id: string, extra: Partial<PhotoView>): PhotoView => ({ ...base, id, ...extra } as PhotoView);
const photos = [
  p('mare', { sceneTags: ['beach'], personNames: ['Mia'], capturedAt: Date.UTC(2025, 6, 19), aiScore: 90 }),
  p('mia2', { personNames: ['Mia'], capturedAt: Date.UTC(2026, 9, 11), aiScore: 60, status: 'review' })
];

function ask(q: string) {
  // Asistentul se randează printr-un portal, în document, nu în containerul testului.
  const input = document.querySelector<HTMLInputElement>('.lx-ask-input input')!;
  fireEvent.change(input, { target: { value: q } });
  fireEvent.submit(document.querySelector('.lx-ask-input')!);
}

describe('butoanele doar cu poză au nume accesibil (zi + stare)', () => {
  it('în rezultatele asistentului (calea results)', () => {
    useStore.setState({ photos, locale: 'ro' } as never);
    render(<Assistant onClose={vi.fn()} />);
    ask('Arată-mi pozele cu Mia la mare');
    // Fără aria-label, butonul cu poza nu are niciun nume: căutarea după nume pică.
    const btn = screen.getByRole('button', { name: /\d{1,2} [a-zăâîșț]+ · Păstrată/ });
    expect(btn).toBeTruthy();
  });

  it('în grila asistentului (calea grid, „Cine apare cel mai des?")', () => {
    useStore.setState({ photos, locale: 'ro' } as never);
    render(<Assistant onClose={vi.fn()} />);
    ask('Cine apare cel mai des?');
    expect(screen.getByRole('button', { name: /· Păstrată/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /· Așteaptă decizia ta/ })).toBeTruthy();
  });
});

describe('pictogramele decorative sunt ascunse cititorului de ecran', () => {
  // 3.8: rândul de beneficii și săgeata butonului au dispărut; pe primul ecran rămân cadrele-exemplu.
  it('prima rulare: cadrele-exemplu și bifa lor nu ajung la cititorul de ecran', () => {
    useStore.setState({ welcomeSeen: false, photos: [], progress: null, locale: 'ro' } as never);
    const { container } = render(<FirstRun onPickManually={vi.fn()} />);
    const frames = container.querySelector('.v38p-frames');
    expect(frames?.querySelectorAll('img').length).toBe(4);
    expect(frames?.getAttribute('aria-hidden')).toBe('true');
    for (const img of container.querySelectorAll('img')) expect(img.getAttribute('alt')).toBe('');
  });
});
