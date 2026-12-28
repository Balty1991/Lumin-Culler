import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { EventCard } from './EventCard';
import { TodayScreen } from './TodayScreen';
import { MomentsView } from './MomentsView';
import type { EventOffer } from './eventOffer';

const photos = Array.from({ length: 8 }, (_, i) => ({
  id: `p${i}`, fileName: `p${i}.jpg`, importedAt: 1, capturedAt: new Date(2025, 11, 25, 12, i).getTime(), status: 'selected', aiScore: 70, sharpness: 80, faceCount: 1, personNames: ['Mia'], sceneTags: []
} as unknown as PhotoView));
const offer: EventOffer = { id: 'xmas-2025', kind: 'christmas', start: photos[0].capturedAt!, end: photos[7].capturedAt!, title: 'Crăciunul 2025', cover: photos[0], photos, total: 12 };

beforeEach(() => { localStorage.clear(); useStore.setState({ locale: 'ro', photos, collections: [], notice: null } as never); });

describe('cardul albumului propus', () => {
  it('„Da” păstrează, iar albumul apare în Momente, fără evenimentul din care s-a făcut', async () => {
    const done = vi.fn();
    const card = render(<EventCard offer={offer} onDone={done} />);
    expect(screen.getByText('Fac un album din 8 poze bune?')).toBeTruthy();
    fireEvent.click(screen.getByText('Da, păstrează albumul'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    card.unmount();
    render(<MomentsView />);
    expect(screen.getByText('Albumele tale')).toBeTruthy();
    expect(screen.getAllByText('Crăciunul 2025')).toHaveLength(1);
    fireEvent.click(screen.getByText('Crăciunul 2025'));
    expect(screen.getByText('Desfă albumul')).toBeTruthy();
  });

  it('„Alt nume” întreabă și păstrează cu numele omului; renunțarea nu face nimic', async () => {
    const done = vi.fn();
    const askPrompt = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('La bunici');
    useStore.setState({ askPrompt } as never);
    render(<EventCard offer={offer} onDone={done} />);
    fireEvent.click(screen.getByText('Alt nume'));
    await waitFor(() => expect(askPrompt).toHaveBeenCalledTimes(1));
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Alt nume'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(useStore.getState().collections.map(c => c.name)).toEqual(['La bunici']);
  });

  it('„Nu” ține minte și nu face album; din Momente se poate păstra totuși', async () => {
    const done = vi.fn();
    const card = render(<EventCard offer={offer} onDone={done} />);
    fireEvent.click(screen.getByText('Nu'));
    expect(done).toHaveBeenCalled();
    expect(useStore.getState().collections).toEqual([]);
    expect(localStorage.getItem('cherrypic.events.v1')).toContain('xmas-2025');
    card.unmount();
    render(<MomentsView />);
    fireEvent.click(screen.getByText('Crăciunul 2025'));
    fireEvent.click(screen.getByText('Păstrează albumul'));
    await waitFor(() => expect(useStore.getState().collections).toHaveLength(1));
  });

  it('pe Azi: un singur card, care pleacă după răspuns', async () => {
    localStorage.setItem('cp.guess.done', '1');
    const more = Array.from({ length: 30 }, (_, i) => ({ ...photos[0], id: `o${i}`, aiDecided: false, capturedAt: new Date(2025, 8, 1 + i, 12).getTime() }));
    useStore.setState({ photos: [...photos.map(p => ({ ...p, aiDecided: false })), ...more] } as never);
    render(<TodayScreen />);
    await waitFor(() => expect(screen.getAllByText('Da, păstrează albumul')).toHaveLength(1));
    fireEvent.click(screen.getByText('Nu'));
    await waitFor(() => expect(screen.queryByText('Da, păstrează albumul')).toBeNull());
  });
});
