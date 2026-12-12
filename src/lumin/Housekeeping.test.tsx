import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { db } from '../core/db';
import { Housekeeping, splitJunkRows } from './Housekeeping';
import { useLx } from './lxStore';

/**
 * Housekeeping după compunerea B2+B3 (integrare val 4): acțiunile sunt
 * separate și poarta de certitudine se aplică peste ele.
 * - „Duplicate exacte”: DOAR grupurile dovedite identice (SHA-256 egal) —
 *   acțiunea lor trimite la coș doar copiile identice.
 * - „De verificat”: copiile fără dovadă + copiile apropiate (WhatsApp) —
 *   placa deschide vizualizatorul, nu trimite nimic la coș.
 * - „Capturi de ecran vechi”: capturile care nu sunt copii ale nimănui.
 * O poză care e și copie, și captură apare într-un singur loc (copiile au
 * întâietate). Titlurile sunt textele reale din dicționar (cheile au intrat
 * la integrare).
 * Redesign C+D (etapa 0, P4): Duplicatele și Capturile sunt PLĂCI (.rc-tile,
 * placa întreagă e butonul); mulțimile trimise la coș sunt aceleași.
 * Etapa 0b: placa NU mai trimite direct la coș — deschide foaia de
 * previzualizare a categoriei, iar butonul „Mută în coș" din foaie e
 * singurul care apelează trashPhotos, cu exact aceleași mulțimi.
 * „De verificat" a devenit și el placă (înainte era rând).
 */
const data = vi.hoisted(() => ({ photos: [] as PhotoView[] }));

vi.mock('../core/nativeMediaLibrary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../core/nativeMediaLibrary')>();
  return { ...actual, isNativeMediaLibraryAvailable: () => true };
});
vi.mock('./useLxPhotos', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useLxPhotos')>();
  return { ...actual, useLxPhotos: () => data.photos };
});
vi.mock('./BulkClean', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./BulkClean')>();
  return { ...actual, BulkCleanButton: () => null };
});

const DAY = 86_400_000;
const NOW = Date.now();
const OLD = NOW - 40 * DAY;
const RECENT = NOW - DAY;
const SHA = 'b'.repeat(64);

const photo = (id: string, o: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'pending', mediaUri: `content://${id}`, sizeBytes: 1_000_000,
  capturedAt: RECENT, importedAt: NOW, fileName: `${id}.jpg`, ...o
} as unknown as PhotoView);

/** Aceeași galerie pentru toate testele de randare: 9 poze. */
function gallery() {
  const photos = [
    // Capturi vechi simple (nu sunt copii ale nimănui).
    photo('shotA', { aside: 'screenshot', capturedAt: OLD, sizeBytes: 2_000_000, fileName: 'Screenshot_A.png' }),
    photo('shotB', { aside: 'screenshot', capturedAt: OLD, sizeBytes: 3_000_000, fileName: 'Screenshot_B.png' }),
    // Suprapunerea: aceeași captură salvată de două ori, cu aceeași amprentă
    // SHA-256 (identice dovedit). Păstrata rămâne captură; copia stă la Duplicate.
    photo('ovKeep', { aside: 'screenshot', capturedAt: OLD, sizeBytes: 4_000_000, fileName: 'Screenshot_keep.png' }),
    photo('ovCopy', { aside: 'screenshot', capturedAt: OLD + 60_000, sizeBytes: 4_000_000, fileName: 'Screenshot_copy.png' }),
    // Duplicate identice obișnuite (SHA-256 egal): una păstrată + două copii.
    photo('dupKeep', { capturedAt: RECENT - 120_000, sizeBytes: 5_000_000, fileName: 'IMG_0001.jpg' }),
    photo('dupCopy1', { capturedAt: RECENT - 60_000, sizeBytes: 5_000_000, fileName: 'IMG_0002.jpg' }),
    photo('dupCopy2', { capturedAt: RECENT, sizeBytes: 5_000_000, fileName: 'IMG_0003.jpg' }),
    // Copie WhatsApp (recomprimată, fără amprentă) a unui original mare.
    photo('chatOrig', { sizeBytes: 8_000_000, fileName: 'IMG_1000.jpg' }),
    photo('chatCopy', { sizeBytes: 1_000_000, fileName: 'IMG-20260101-WA0007.jpg' })
  ];
  const hashes: Record<string, string> = {
    shotA: 'hash-shot-a', shotB: 'hash-shot-b',
    ovKeep: 'hash-ov', ovCopy: 'hash-ov',
    dupKeep: 'hash-dup', dupCopy1: 'hash-dup', dupCopy2: 'hash-dup',
    chatOrig: 'a'.repeat(64), chatCopy: `${'a'.repeat(63)}b`
  };
  const shas: Record<string, string> = {
    ovKeep: SHA, ovCopy: SHA, dupKeep: SHA, dupCopy1: SHA, dupCopy2: SHA
  };
  return { photos, rows: photos.map(p => ({ id: p.id, dHash: hashes[p.id], sha256: shas[p.id] })) };
}

const trashPhotos = vi.fn(async (ids: string[]) => ({ cancelled: false, deleted: ids.length }));

async function setup() {
  const { photos, rows } = gallery();
  data.photos = photos;
  await db.photos.clear();
  await db.photos.bulkPut(rows as never);
  useStore.setState({
    locale: 'ro',
    trashPhotos,
    deleteRejectedPhotos: vi.fn(async () => undefined),
    gatePremium: () => false
  } as never);
  useLx.setState({ viewer: null } as never);
  render(<Housekeeping />);
  // Rândurile apar după citirea amprentelor din bază (efect asincron).
  await screen.findByText('Duplicate exacte');
  await screen.findByText('Capturi de ecran vechi');
}

const tileOf = (title: string) => screen.getByText(title).closest('.rc-tile') as HTMLElement;
/** Placa „De verificat" se găsește după subtext (eticheta ei e o cheie nouă,
 * cerută în raportul etapei 0b — până intră în dicționar, tr() întoarce cheia). */
const reviewTile = () => screen.getByText(/fără amprentă completă/).closest('.rc-tile') as HTMLElement;
const idsOf = (call: number) => new Set(trashPhotos.mock.calls[call][0] as string[]);
/** Butonul „Mută în coș" din foaia de previzualizare deschisă. */
const trashButton = () => within(screen.getByRole('dialog')).getByRole('button', { name: /în coș/ });

beforeEach(() => { trashPhotos.mockClear(); });

describe('Housekeeping — plăci separate + poarta de certitudine', () => {
  it('arată plăcile, fiecare cu numărul și mărimea categoriei lui', async () => {
    await setup();
    const dupTile = tileOf('Duplicate exacte');
    expect(dupTile.textContent).toContain('3 copii identice');
    expect(dupTile.textContent).not.toContain('WhatsApp');
    expect(dupTile.textContent).toContain('14 MB');
    const shotTile = tileOf('Capturi de ecran vechi');
    expect(shotTile.textContent).toContain('3 capturi de ecran mai vechi de 30 de zile');
    expect(shotTile.textContent).toContain('9 MB');
    // A treia placă: „De verificat", cu numărul copiei WhatsApp.
    expect(reviewTile().textContent).toContain('1');
    expect(reviewTile().textContent).toContain('aproape identice');
  });

  it('placa Duplicate deschide previzualizarea; abia „Mută în coș" din foaie atinge DOAR copiile dovedite identice', async () => {
    await setup();
    fireEvent.click(tileOf('Duplicate exacte'));
    const dialog = await screen.findByRole('dialog');
    expect(trashPhotos).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain('3 poze');
    expect(dialog.textContent).toContain('14 MB');
    fireEvent.click(trashButton());
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(1));
    expect(idsOf(0)).toEqual(new Set(['dupCopy1', 'dupCopy2', 'ovCopy']));
  });

  it('închiderea previzualizării (Renunț) nu trimite nimic la coș', async () => {
    await setup();
    fireEvent.click(tileOf('Duplicate exacte'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Renunț' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trashPhotos).not.toHaveBeenCalled();
  });

  it('copia WhatsApp e la „De verificat": placa deschide vizualizatorul, nu coșul', async () => {
    await setup();
    fireEvent.click(reviewTile());
    await waitFor(() => expect(useLx.getState().viewer?.ids).toEqual(['chatCopy']));
    expect(trashPhotos).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('placa Capturi deschide previzualizarea; „Mută în coș" atinge DOAR capturile care nu sunt copii', async () => {
    await setup();
    fireEvent.click(tileOf('Capturi de ecran vechi'));
    const dialog = await screen.findByRole('dialog');
    expect(trashPhotos).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain('3 poze');
    expect(dialog.textContent).toContain('9 MB');
    fireEvent.click(trashButton());
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(1));
    expect(idsOf(0)).toEqual(new Set(['shotA', 'shotB', 'ovKeep']));
  });

  it('acțiunile de coș sunt disjuncte; copia WhatsApp nu e în niciuna', async () => {
    await setup();
    fireEvent.click(tileOf('Duplicate exacte'));
    await screen.findByRole('dialog');
    fireEvent.click(trashButton());
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(1));
    fireEvent.click(tileOf('Capturi de ecran vechi'));
    await screen.findByRole('dialog');
    fireEvent.click(trashButton());
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(2));
    const a = idsOf(0), b = idsOf(1);
    expect([...a].filter(id => b.has(id))).toEqual([]);
    expect(new Set([...a, ...b])).toEqual(new Set(['shotA', 'shotB', 'ovKeep', 'ovCopy', 'dupCopy1', 'dupCopy2']));
  });
});

describe('splitJunkRows — regula de apartenență', () => {
  it('o poză și copie, și captură apare într-un singur rând: la Duplicate', () => {
    const { dupeRow, shotRow } = splitJunkRows(['s1', 'x'], ['x', 'd1'], ['c1']);
    expect(dupeRow).toEqual(['x', 'd1', 'c1']);
    expect(shotRow).toEqual(['s1']);
  });

  it('fără suprapuneri, rândurile sunt exact categoriile de intrare', () => {
    const { dupeRow, shotRow } = splitJunkRows(['s1', 's2'], ['d1'], []);
    expect(dupeRow).toEqual(['d1']);
    expect(shotRow).toEqual(['s1', 's2']);
  });
});
