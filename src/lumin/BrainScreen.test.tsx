import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { db } from '../core/db';
import { useStore } from '../state/store';
import { BrainScreen } from './BrainScreen';

const lesson = (i: number) => ({ photoId: `p${i}`, at: i } as never);

beforeEach(async () => {
  localStorage.clear();
  await db.corrections.clear();
  useStore.setState({ locale: 'ro', collections: [], photos: [], booted: true } as never);
});

it('„Am învățat din N alegeri” ține pasul cu alegerile făcute cu ecranul deschis (proba oarbă)', async () => {
  await db.corrections.bulkAdd([0, 1].map(lesson));
  const { container } = render(<BrainScreen />);
  await waitFor(() => expect(container.querySelector('.v38-ai-count')!.textContent).toContain('din 2 alegeri'));
  await db.corrections.bulkAdd([2, 3, 4].map(lesson));
  act(() => useStore.setState({ photos: [] }));
  await waitFor(() => expect(container.querySelector('.v38-ai-count')!.textContent).toContain('din 5 alegeri'), { timeout: 3000 });
});

it('„Uită ce a învățat” șterge și modelul de gust, perechile, bifele și dovada Pilotului', async () => {
  const keys = ['cp.taste.model.v1', 'cp.pairs.v1', 'cp.likes.v1', 'cp.pilot.log.v1', 'lumin-person-taste'];
  useStore.setState({ askConfirm: async () => true } as never);
  render(<BrainScreen />);
  for (const k of keys) localStorage.setItem(k, '[]');
  fireEvent.click(screen.getByText('Uită ce a învățat'));
  await waitFor(() => expect(keys.filter(k => localStorage.getItem(k) !== null)).toEqual([]));
});
