import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { TrainingCard } from './TrainingCard';

/**
 * L1-8 (val 13 C): cardul de antrenament de pe Azi vede și perechile alese
 * (ecranul de lucru, „Care e mai bună?”), separat de alegeri — pragul rămâne pe corecții.
 */
const data = vi.hoisted(() => ({ photos: [] as PhotoView[], lessons: 4 }));

vi.mock('./useLxPhotos', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useLxPhotos')>();
  return { ...actual, useLxPhotos: () => data.photos };
});
vi.mock('./trainingGate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./trainingGate')>();
  return { ...actual, countLessons: async () => data.lessons, redecideIfJustTrained: async () => false };
});

const seedPairs = (n: number) => localStorage.setItem('cp.pairs.v1', JSON.stringify(
  Array.from({ length: n }, (_, i) => ({ w: `a${i}`, l: `b${i}`, t: i }))));

describe('TrainingCard — perechile se văd în contor', () => {
  beforeEach(() => {
    data.photos = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, status: 'pending' } as unknown as PhotoView));
    localStorage.clear();
    useStore.setState({ locale: 'ro' } as never);
  });

  it('cu 3 perechi arată alegerile și perechile', async () => {
    seedPairs(3);
    render(<TrainingCard />);
    expect(await screen.findByText(/Ai dat 4 alegeri și 3 perechi alese\. Încă 26/)).toBeTruthy();
  });

  it('cu o pereche folosește forma de singular', async () => {
    seedPairs(1);
    render(<TrainingCard />);
    expect(await screen.findByText(/Ai dat 4 alegeri și o pereche aleasă/)).toBeTruthy();
  });

  it('fără perechi rândul rămâne cel vechi', async () => {
    render(<TrainingCard />);
    expect(await screen.findByText(/^Ai dat 4\. Încă 26/)).toBeTruthy();
  });
});
