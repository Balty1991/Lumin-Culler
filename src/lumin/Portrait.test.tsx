import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { db } from '../core/db';
import { rulesOff } from '../core/learning/reasons';
import { useStore, type PhotoView } from '../state/store';
import { AiJournal } from './AiJournal';
import { useArchive } from './archive';
import { BrainScreen } from './BrainScreen';
import { useLx } from './lxStore';

const DAY = 86_400_000;
const photo = (i: number, o: Partial<PhotoView> = {}): PhotoView => ({
  id: `p${i}`, fileName: `IMG_${i}.jpg`, importedAt: 1, capturedAt: i * DAY, status: 'selected', aiDecided: false, aiScore: 80, faceCount: 1, personNames: ['Mia'],
  sharpness: 90, exposure: 50, bestSmile: 0, allEyesOpen: true, sceneTags: [], ...o
} as PhotoView);
const show = async (photos: PhotoView[], taste = {}, collections: unknown[] = []) => {
  await db.corrections.bulkAdd(photos.filter(p => p.aiDecided === false).map(p => ({ photoId: p.id, contextKey: 'x', features: {}, aiDecision: true, userDecision: p.status === 'selected', ts: 1 })));
  localStorage.setItem('lumin-person-taste', JSON.stringify(taste));
  useStore.setState({ photos, collections } as never);
  return render(<BrainScreen />);
};
const seen = (c: HTMLElement) => new Set([...c.querySelectorAll('[data-photo-id]')].map(x => x.getAttribute('data-photo-id')));

beforeEach(async () => {
  localStorage.clear();
  await Promise.all([db.corrections.clear(), db.tagMemory.clear(), db.contextModels.clear(), db.aiJournal.clear()]);
  useArchive.setState({ ids: new Set() });
  useStore.setState({ locale: 'ro', photos: [], collections: [], persons: [], booted: true } as never);
  useLx.setState({ sortIds: null, viewer: null });
});
afterEach(cleanup);

it('tiparul: pozele omului, câte alegeri are în spate, și „Nu e așa” prin sortarea obișnuită', async () => {
  const open = [10, 11, 12].map(i => photo(i, { aiDecided: true, status: 'review' }));
  const { container } = await show([...[1, 2, 3, 4, 5].map(i => photo(i)), photo(6, { status: 'rejected' }), ...open], { Mia: { kept: 5, rejected: 1 } });
  await screen.findByText('Ce păstrezi');
  expect(container.textContent).toContain('Din 6 alegeri, ai păstrat 5.');
  fireEvent.click(screen.getByRole('button', { name: 'Nu e așa: Mia' }));
  expect(useLx.getState().sortIds).toEqual(['p10', 'p11', 'p12']);
  expect(useLx.getState().sortTitle).toBe('Arată-mi cum alegi: Mia');
  fireEvent.click(screen.getByRole('button', { name: 'Vezi pozele: Mia' }));
  expect(useLx.getState().viewer?.ids).toHaveLength(3);
});

it('pozele private, cele din arhivă și cele puse deoparte nu apar nicăieri pe pagină', async () => {
  const photos = [1, 2, 3, 4, 5, 6, 7, 8].map(i => photo(i, i === 8 ? { aside: 'document' } : {}));
  useArchive.setState({ ids: new Set(['p2']) });
  await db.aiJournal.bulkAdd([1, 2, 8].map(i => ({ at: i, kind: 'redecide', photoId: `p${i}`, from: 'review', to: 'selected' }) as never));
  const { container } = await show(photos, { Mia: { kept: 8, rejected: 0 } }, [{ id: 'v', name: 'x', isPrivate: true, memberIds: ['p1'] }]);
  await screen.findByText('Ce păstrezi');
  await waitFor(() => expect(container.querySelectorAll('.lx-journal-row')).toHaveLength(2));
  for (const id of ['p1', 'p2', 'p8']) expect(seen(container)).not.toContain(id);
  // Numărate sunt tot doar cele care se văd.
  expect(container.textContent).toContain('Din 5 alegeri, ai păstrat 5.');
  expect(container.querySelectorAll('.lx-journal-thumb:not(.none)')).toHaveLength(0);
});

it('din jurnal nu se deschide o poză privată; restul faptelor vin la „Vezi tot”', async () => {
  await db.aiJournal.bulkAdd([1, 2, 3, 4].map(i => ({ at: i, kind: 'redecide', photoId: `p${i}`, from: 'review', to: 'selected' }) as never));
  useStore.setState({ photos: [1, 2, 3, 4].map(i => photo(i)), collections: [{ id: 'v', name: 'x', isPrivate: true, memberIds: ['p4'] }] } as never);
  const { container } = render(<AiJournal />);
  await waitFor(() => expect(container.querySelectorAll('.lx-journal-row')).toHaveLength(2));
  fireEvent.click(container.querySelectorAll('.lx-journal-row')[0]);
  expect(useLx.getState().viewer).toBeNull();
  fireEvent.click(container.querySelectorAll('.lx-journal-row')[1]);
  expect(useLx.getState().viewer?.ids).toEqual(['p3']);
  fireEvent.click(screen.getByText('Vezi tot'));
  expect(container.querySelectorAll('.lx-journal-row')).toHaveLength(4);
  expect(container.querySelector('.lx-safety')).not.toBeNull();
});

it('o regulă din motive se oprește cu „Nu e așa” și se pornește la loc', async () => {
  const f = { aiScore: 40, faceCount: 1, sharpness: 20, bestSmile: 0, people: 1, factors: [] };
  localStorage.setItem('cp.reasons.v1', JSON.stringify([1, 2, 3].map(i => ({ id: `p${i}`, r: 'person', kept: true, f, t: i }))));
  await show([1, 2, 3].map(i => photo(i)));
  const no = await screen.findByRole('button', { name: 'Nu e așa: Cei dragi, înaintea clarității' });
  expect(document.body.textContent).toContain('Mi-ai spus de 3 ori.');
  fireEvent.click(no);
  expect([...rulesOff()]).toEqual(['loved']);
  fireEvent.click(screen.getByRole('button', { name: 'Ține cont din nou: Cei dragi, înaintea clarității' }));
  expect([...rulesOff()]).toEqual([]);
});

it('omul nou: niciun tipar, doar ce ar trebui să facă; oamenii și memoria rămân la o atingere', async () => {
  const { container } = await show([photo(1, { aiDecided: true, status: 'review', personNames: [] })]);
  await screen.findByText('Ce păstrezi, ce lași');
  expect(screen.queryByText('Ce păstrezi')).toBeNull();
  expect(container.textContent).toContain('Încă n-am un tipar sigur.');
  const people = screen.getByText('Oamenii tăi').closest('details')!;
  act(() => { people.open = true; people.dispatchEvent(new Event('toggle')); });
  await waitFor(() => expect(people.textContent).toContain('Când apar fețe în poze'));
  expect(screen.getByText('Uită ce a învățat')).toBeTruthy();
});
