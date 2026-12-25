import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyboardState, revealBy, watchKeyboard, writable } from './keyboard';

describe('tastatura', () => {
  it('pagina micșorată: deschisă, fără nimic acoperit (măsurile din filmare: 866 → 550)', () => {
    expect(keyboardState({ base: 866, inner: 550, visible: 550, typing: true, ime: 316, windowHeight: 866 })).toEqual({ open: true, cover: 0 });
  });
  it('tastatura peste pagină: tot ce acoperă se scade o singură dată', () => {
    expect(keyboardState({ base: 866, inner: 866, visible: 866, typing: true, ime: 316, windowHeight: 866 })).toEqual({ open: true, cover: 316 });
    expect(keyboardState({ base: 866, inner: 866, visible: 550, typing: true })).toEqual({ open: true, cover: 316 });
  });
  it('fără scris sau doar bara browserului: închisă', () => {
    expect(keyboardState({ base: 866, inner: 550, visible: 550, typing: false }).open).toBe(false);
    expect(keyboardState({ base: 866, inner: 810, visible: 810, typing: true }).open).toBe(false);
    expect(keyboardState({ base: 866, inner: 866, visible: 866, typing: true, ime: 0, windowHeight: 866 })).toEqual({ open: false, cover: 0 });
  });
  it('aduce la vedere câmpul cu butonul lui; dacă nu încap, câmpul', () => {
    expect(revealBy({ top: 600, bottom: 720 }, { top: 600, bottom: 656 }, 56, 536)).toBe(184);
    expect(revealBy({ top: 0, bottom: 900 }, { top: 600, bottom: 656 }, 56, 536)).toBe(120);
    expect(revealBy({ top: 200, bottom: 300 }, { top: 200, bottom: 256 }, 56, 536)).toBe(0);
  });
  it('doar câmpurile de text deschid tastatura', () => {
    const range = Object.assign(document.createElement('input'), { type: 'range' });
    expect(writable(range)).toBe(false);
    expect(writable(document.createElement('textarea'))).toBe(true);
  });
});

describe('pe pagină', () => {
  let stop = () => {};
  beforeEach(() => { vi.useFakeTimers(); stop = watchKeyboard(); });
  afterEach(() => { stop(); vi.useRealTimers(); });
  it('vestea de la Android pune clasa și o scoate la închidere', () => {
    const say = (ime: number) => { window.dispatchEvent(new CustomEvent('cp-ime', { detail: { ime, windowHeight: window.innerHeight } })); vi.advanceTimersByTime(600); };
    say(300);
    expect(document.documentElement.classList.contains('kb-over')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--kb')).toBe('300px');
    say(0);
    expect(document.documentElement.className).toBe('');
  });
});
