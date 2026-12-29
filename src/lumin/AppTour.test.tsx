import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useStore } from '../state/store';
import { AppTour } from './AppTour';

/**
 * Turul aplicației: gaura de lumină trebuie să cadă peste butonul despre care
 * vorbește pasul. După redesign-ul v2, bara e: Azi, Galerie, ✦ Asistent,
 * Oameni, Mai mult; în v4 (12 dec.): Azi, Galerie, ✦, Curățenie (acum Ordine), Mai mult —
 * Ea are iar buton (3), iar Creațiile se deschid din „Mai mult” (4).
 */
const BTN_W = 60;
const BTN_TOP = 800;

function fakeDock(): HTMLElement {
  const nav = document.createElement('nav');
  nav.className = 'lx-dock';
  for (let i = 0; i < 5; i++) {
    const b = document.createElement('button');
    const left = i * 80;
    b.getBoundingClientRect = () => ({
      left, top: BTN_TOP, width: BTN_W, height: 50,
      right: left + BTN_W, bottom: BTN_TOP + 50, x: left, y: BTN_TOP,
      toJSON: () => ({})
    } as DOMRect);
    nav.appendChild(b);
  }
  document.body.appendChild(nav);
  return nav;
}

describe('turul aplicației', () => {
  let dock: HTMLElement | null = null;

  afterEach(() => {
    dock?.remove();
    dock = null;
  });

  it('luminează doar butoanele care există în bara v2, la pașii lor', () => {
    dock = fakeDock();
    useStore.setState({ locale: 'ro' } as never);
    const { container } = render(<AppTour onClose={vi.fn()} />);
    const hole = () => container.querySelector<HTMLElement>('.lx-tour-hole');
    const next = () => fireEvent.click(screen.getByText('Mai departe'));

    // Bun venit: fără gaură, doar întunecare.
    expect(hole()).toBeNull();
    expect(container.querySelector('.lx-tour-dim')).toBeTruthy();

    next(); // Azi → butonul 0
    expect(hole()?.style.left).toBe(`${0 * 80 - 6}px`);
    expect(hole()?.style.top).toBe(`${BTN_TOP - 6}px`);

    next(); // Sortarea: pas ilustrat, fără buton de bară
    expect(hole()).toBeNull();

    next(); // Galerie → butonul 1
    expect(hole()?.style.left).toBe(`${1 * 80 - 6}px`);

    next(); // Asistentul → globul din mijloc (2)
    expect(hole()?.style.left).toBe(`${2 * 80 - 6}px`);

    next(); // Ordine: în bara v4 e butonul 3
    expect(screen.getByText('Ordine')).toBeTruthy();
    expect(hole()?.style.left).toBe(`${3 * 80 - 6}px`);

    next(); // Creații: se deschid din „Mai mult” (butonul 4)
    expect(screen.getByText('Creații')).toBeTruthy();
    expect(hole()?.style.left).toBe(`${4 * 80 - 6}px`);

    next(); // AI-ul tău: fără buton de bară
    expect(hole()).toBeNull();

    next(); // Setări: ultimul pas, fără gaură, cu butonul de încheiere
    expect(hole()).toBeNull();
    expect(screen.getByText('Am înțeles')).toBeTruthy();
  });
});
