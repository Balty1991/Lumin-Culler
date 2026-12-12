import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { TastePairs } from './SampleFlow';
import { readPairs } from '../core/learning/pairs';

/**
 * Perechile de gust din ecranul de lucru: „Amândouă”/„Niciuna” trec mai departe,
 * dar nu sunt alegeri — mesajul de final nu are voie să spună că AI-ul a învățat
 * din ele, iar în perechile notate nu intră nimic.
 */
const photo = (id: string): PhotoView => ({
  id, status: 'review', aiScore: 60, groupId: 'g1', aiDecided: true, faceCount: 0, personNames: [], sceneTags: [], aiFactors: [], createdAt: 1_700_000_000_000
} as unknown as PhotoView);
const pool = ['a', 'b', 'c', 'd', 'e', 'f'].map(photo);

beforeEach(() => {
  try { localStorage.clear(); } catch { /* */ }
  useStore.setState({ photos: pool, locale: 'ro' } as never);
});

describe('perechile de gust', () => {
  it('trei săriri: nicio pereche notată și niciun „am învățat” mincinos', async () => {
    render(<TastePairs pool={pool} />);
    for (let i = 0; i < 3; i++) {
      fireEvent.click(await screen.findByText('Amândouă', undefined, { timeout: 6000 }));
    }
    expect(await screen.findByText(/Nicio alegere între perechi/)).toBeTruthy();
    expect(readPairs()).toEqual([]);
  }, 30000);

  it('trei alegeri reale: mesajul numără 3 și perechile se notează', async () => {
    render(<TastePairs pool={pool} />);
    for (let i = 0; i < 3; i++) {
      fireEvent.click(await screen.findByLabelText('Prima poză', undefined, { timeout: 6000 }));
    }
    expect(await screen.findByText(/Am învățat din 3 alegeri/)).toBeTruthy();
    expect(readPairs()).toHaveLength(3);
  }, 30000);
});
