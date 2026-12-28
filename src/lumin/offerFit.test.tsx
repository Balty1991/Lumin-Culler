import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { db } from '../core/db';
import { recordPilotVerdicts } from '../core/pilot';
import * as entitlement from '../core/entitlement';
import { t } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { PremiumPanel } from '../ui/PremiumPanel';
import { pilotWeek } from './autoSort';
import { kidsInPhotos, readPilotDone, weekDoneLine, weekLine } from './offerFit';
import { usePilotUi } from './pilotUi';

const DAY = 86_400_000;
const p = (id: string, o: Partial<PhotoView> = {}) => ({ id, fileName: id, status: 'review', aiDecided: true, aiScore: 50, rating: 0, importedAt: Date.now(), capturedAt: Date.now() - DAY, faceCount: 0, personNames: [], sceneTags: [], aiFactors: [], ...o }) as unknown as PhotoView;
const many = (n: number, id: string, o: Partial<PhotoView> = {}) => Array.from({ length: n }, (_, i) => p(`${id}${i}`, o));
const tr = (k: string, v?: Record<string, string | number>) => t('ro', k, v);
/** Omul a verificat 15 poze și a ales la fel: păstrează de la 52 în sus, scoate de la 45 în jos. */
const proof = () => recordPilotVerdicts([...Array.from({ length: 8 }, (_, i) => ({ id: `h${i}`, score: 60 - i, keep: true, via: 'check' as const })), ...Array.from({ length: 8 }, (_, i) => ({ id: `l${i}`, score: 38 + i, keep: false, via: 'check' as const }))]);
const week = () => [...many(4, 'sus', { aiScore: 64 }), ...many(3, 'jos', { aiScore: 37 }), p('mijloc'), p('Mia', { faceCount: 1, personNames: ['Mia'], aiScore: 64 }), p('veche', { aiScore: 64, capturedAt: Date.now() - 9 * DAY }), p('captura', { aside: 'screenshot', aiScore: 64 } as Partial<PhotoView>)];

beforeEach(async () => {
  localStorage.clear();
  await db.aiJournal.clear();
  vi.spyOn(entitlement, 'refreshEntitlement').mockResolvedValue(false);
  useStore.setState({ locale: 'ro', persons: [], photos: [], premium: false, premiumLocked: true, premiumReason: null, premiumOpen: true } as never);
});

describe('ce ar lua Pilotul din ultimele 7 zile', () => {
  it('fără verificări nu pretinde nimic; cu ele, doar unde s-a ales la fel, fără Mia și fără pozele vechi', async () => {
    expect(await pilotWeek(week())).toEqual({ waiting: 9, alone: 0 });
    proof();
    expect(await pilotWeek(week())).toEqual({ waiting: 9, alone: 7 });
  });

  it('copii în poze: anul scris de om sau etichete dovedite; cu puține poze citite, încă nu știm', () => {
    expect(kidsInPhotos(many(5, 'x', { sceneTags: ['cup'] }))).toBeNull();
    expect(kidsInPhotos(many(25, 'x', { sceneTags: ['mountain'] }))).toBe(false);
    expect(kidsInPhotos([...many(25, 'x', { sceneTags: ['mountain'] }), ...many(3, 'Luca', { sceneTags: ['child'], faceCount: 1 })])).toBe(true);
    // O jucărie sau un desen nu e un copil, iar Ana are 34 de ani.
    localStorage.setItem('lumin-birthdays', JSON.stringify({ Ana: { month: 3, day: 2, year: new Date().getFullYear() - 34 } }));
    expect(kidsInPhotos(many(25, 'x', { sceneTags: ['Baby'], faceCount: 1 }))).toBe(false);
    localStorage.setItem('lumin-birthdays', JSON.stringify({ Mia: { month: 1, day: 1, year: new Date().getFullYear() - 4 } }));
    expect(kidsInPhotos([])).toBe(true);
  });

  it('rândul de sub titlu: una, niciuna și „de” la 20 în sus', () => {
    expect(weekLine({ waiting: 23, alone: 18 }, false, tr)).toBe('Acum 23 te așteaptă pe tine. Cu Pro, te întreb doar de 5. Pe oricare o poți pune înapoi.');
    expect(weekLine({ waiting: 8, alone: 7 }, true, tr)).toBe('Acum 8 te așteaptă pe tine. Cu Pro, te întreb doar de una. Din ce păstrezi fac și albumul lunii.');
    expect(weekLine({ waiting: 7, alone: 7 }, false, tr)).toContain('nu te mai întreb de niciuna');
    expect(tr('v41.offer.week', { count: 21 })).toBe('21 de poze din ultimele 7 zile le pot hotărî eu, în locul tău.');
  });
});

describe('ecranul Pro spune întâi ce face în locul omului', () => {
  const cards = () => screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent);
  it('fără copii: cifra săptămânii, Pilotul înaintea albumului, fără povestea copilului', async () => {
    proof();
    useStore.setState({ photos: [...week(), ...many(20, 'munte', { sceneTags: ['mountain'], status: 'selected', capturedAt: Date.now() - 40 * DAY })] } as never);
    render(<PremiumPanel />);
    expect(await screen.findByText('7 poze din ultimele 7 zile le pot hotărî eu, în locul tău.')).toBeInTheDocument();
    expect(cards().slice(0, 2)).toEqual([tr('v39.pro.pilot.title'), tr('v39.pro.album.title')]);
    expect(screen.queryByText(tr('v39.pro.kid'))).toBeNull();
  });

  it('cu copii și fără nimic de luat încă: albumul întâi, cu povestea copilului', async () => {
    useStore.setState({ photos: many(8, 'Luca', { sceneTags: ['child'], faceCount: 1, status: 'selected' }) } as never);
    render(<PremiumPanel />);
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(tr('v39.pro.hero.album'));
    expect(cards()[0]).toBe(tr('v39.pro.album.title'));
    expect(screen.getByText(tr('v39.pro.kid'))).toBeInTheDocument();
  });

  it('prima zi: nicio cifră inventată, ci câte mai are de verificat', () => {
    recordPilotVerdicts(Array.from({ length: 14 }, (_, i) => ({ id: `v${i}`, score: 60, keep: true, via: 'check' as const })));
    useStore.setState({ photos: many(6, 'n') } as never);
    render(<PremiumPanel />);
    expect(screen.getByText('Aleg eu în locul tău, acolo unde alegem la fel.')).toBeInTheDocument();
    expect(screen.getByText(/^6 poze fără oameni sau animale așteaptă\. Verifici una cu mine/)).toBeInTheDocument();
  });
});

describe('abonatul vede ce a primit în ultimele 7 zile', () => {
  const item = (id: string, to: 'selected' | 'rejected', back = false) => ({ id, prev: 'review', to, why: 'keep' as const, ...(back ? { back } : {}) });
  const add = (at: number, autoUndo: object[], o = {}) => db.aiJournal.add({ kind: 'auto', category: 'pilot', at, count: autoUndo.length, autoUndo, ...o } as never);

  it('numără din jurnal, fără ce a pus înapoi și fără ce e mai vechi', async () => {
    await add(Date.now() - DAY, [item('a', 'selected'), item('b', 'rejected'), item('c', 'rejected'), item('d', 'rejected', true)]);
    await add(Date.now() - 9 * DAY, [item('e', 'rejected')]);
    await add(Date.now(), [item('f', 'selected')], { undoneAt: Date.now() });
    const d = await readPilotDone();
    expect(d).toEqual({ keep: 1, drop: 2, back: 2, read: true });
    expect(weekDoneLine(d, tr)).toBe('Am păstrat una și am scos 2. Nimic nu a ajuns în coș.');
    useStore.setState({ premium: true, premiumLocked: false } as never);
    render(<PremiumPanel />);
    expect(await screen.findByText('În ultimele 7 zile am hotărât eu 3 poze.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vezi ce și de ce' }));
    expect(usePilotUi.getState()).toMatchObject({ open: 'report', entryId: 'week' });
    usePilotUi.getState().close();
  });

  it('o săptămână fără nimic se spune pe față, doar cu Pilotul pornit', async () => {
    useStore.setState({ premium: true, premiumLocked: false } as never);
    const off = render(<PremiumPanel />);
    await new Promise(r => setTimeout(r, 30));
    expect(screen.queryByText(tr('v41.offer.didNone'))).toBeNull();
    off.unmount();
    localStorage.setItem('lumin-autonomy', 'all');
    render(<PremiumPanel />);
    expect(await screen.findByText(tr('v41.offer.didNone'))).toBeInTheDocument();
  });
});
