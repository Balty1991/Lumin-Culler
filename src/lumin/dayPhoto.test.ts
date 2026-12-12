import { describe, expect, it } from 'vitest';
import { pickDayPhoto, type DayPhotoInput } from './dayPhoto';

// O miercuri la prânz, ora locală: ferestrele de zi sunt deterministe.
const NOW = new Date(2026, 11, 9, 12, 0, 0).getTime();
const DAY = 86_400_000;
const at = (daysAgo: number, hour = 10) => NOW - daysAgo * DAY + (hour - 12) * 3_600_000;

function photo(over: Partial<DayPhotoInput> & { id: string }): DayPhotoInput {
  return { importedAt: at(0), status: 'selected', aiScore: 60, ...over };
}

describe('pickDayPhoto', () => {
  it('alege cea mai bună poză păstrată de azi, nu una mai slabă', () => {
    const weak = photo({ id: 'weak', capturedAt: at(0, 9), aesthetic: 4 });
    const best = photo({ id: 'best', capturedAt: at(0, 8), aesthetic: 8.5 });
    const pick = pickDayPhoto([weak, best], NOW);
    expect(pick?.photo.id).toBe('best');
    expect(pick?.scope).toBe('today');
    expect(pick?.list.map(p => p.id)).toEqual(['best', 'weak']);
  });

  it('azi câștigă în fața săptămânii, chiar dacă poza din săptămână e mai bună', () => {
    const today = photo({ id: 'today', capturedAt: at(0), aesthetic: 5 });
    const weekStar = photo({ id: 'week', capturedAt: at(3), aesthetic: 9.5 });
    const pick = pickDayPhoto([weekStar, today], NOW);
    expect(pick?.photo.id).toBe('today');
    expect(pick?.scope).toBe('today');
  });

  it('fără nimic păstrat azi, cade pe cea mai bună din ultimele 7 zile', () => {
    const older = photo({ id: 'd5', capturedAt: at(5), aesthetic: 6 });
    const newer = photo({ id: 'd2', capturedAt: at(2), aesthetic: 7 });
    const pick = pickDayPhoto([older, newer], NOW);
    expect(pick?.photo.id).toBe('d2');
    expect(pick?.scope).toBe('week');
  });

  it('fereastra de 7 zile include ziua de acum 6 zile, nu și pe cea de acum 7 zile', () => {
    const edge = photo({ id: 'edge', capturedAt: at(6, 23), aesthetic: 7 });
    const outside = photo({ id: 'out', capturedAt: at(7, 23), aesthetic: 9 });
    expect(pickDayPhoto([edge], NOW)?.photo.id).toBe('edge');
    expect(pickDayPhoto([outside], NOW)).toBeNull();
  });

  it('nimic păstrat în 7 zile → null (rezerva cu plăci)', () => {
    const old = photo({ id: 'old', capturedAt: at(20), aesthetic: 9 });
    expect(pickDayPhoto([old], NOW)).toBeNull();
    expect(pickDayPhoto([], NOW)).toBeNull();
  });

  it('pozele nepăstrate (în așteptare / respinse) nu sunt candidate', () => {
    const waiting = photo({ id: 'w', capturedAt: at(0), aesthetic: 9, status: 'review' });
    const rejected = photo({ id: 'r', capturedAt: at(0), aesthetic: 9, status: 'rejected' });
    expect(pickDayPhoto([waiting, rejected], NOW)).toBeNull();
  });

  it('o poză păstrată care nu poate fi copertă (captură) e sărită, chiar dacă e singura de azi', () => {
    const shot = photo({ id: 'shot', capturedAt: at(0), aesthetic: 9, fileName: 'Screenshot_2026.png' });
    const week = photo({ id: 'week', capturedAt: at(4), aesthetic: 5 });
    const pick = pickDayPhoto([shot, week], NOW);
    expect(pick?.photo.id).toBe('week');
    expect(pick?.scope).toBe('week');
    expect(pickDayPhoto([shot], NOW)).toBeNull();
  });

  it('bonusul pentru oameni numiți poate întoarce câștigătorul (criteriul existent)', () => {
    const plain = photo({ id: 'plain', capturedAt: at(0), aesthetic: 5.5 });
    const withPerson = photo({ id: 'person', capturedAt: at(0), aesthetic: 5, personNames: ['Ami'] });
    expect(pickDayPhoto([plain, withPerson], NOW)?.photo.id).toBe('person');
  });

  it('egalitate de scor: câștigă cea mai recentă; egalitate totală: ordine deterministă după id', () => {
    const early = photo({ id: 'b', capturedAt: at(0, 8), aesthetic: 7 });
    const late = photo({ id: 'a', capturedAt: at(0, 15), aesthetic: 7 });
    expect(pickDayPhoto([early, late], NOW)?.photo.id).toBe('a');
    const sameTime = at(0, 10);
    const p1 = photo({ id: 'zz', capturedAt: sameTime, aesthetic: 7 });
    const p2 = photo({ id: 'aa', capturedAt: sameTime, aesthetic: 7 });
    expect(pickDayPhoto([p1, p2], NOW)?.photo.id).toBe('aa');
    expect(pickDayPhoto([p2, p1], NOW)?.photo.id).toBe('aa');
  });

  it('fără capturedAt, folosește importedAt (photoTime, ca restul aplicației)', () => {
    const importedToday = photo({ id: 'imp', importedAt: at(0), capturedAt: undefined, aesthetic: 7 });
    expect(pickDayPhoto([importedToday], NOW)?.photo.id).toBe('imp');
  });
});
