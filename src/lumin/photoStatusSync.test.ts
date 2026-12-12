import { describe, expect, it, vi } from 'vitest';

const rows = new Map<string, { id: string; status: string; aiDecided?: boolean }>();
vi.mock('../core/db', () => ({
  db: { photos: { bulkGet: async (ids: string[]) => ids.map(id => rows.get(id)) } }
}));

const { useStore } = await import('../state/store');
const { syncPhotoStatuses } = await import('./photoStatusSync');

describe('syncPhotoStatuses', () => {
  it('aduce în store starea scrisă în bază de autonomie, doar pentru pozele date', async () => {
    useStore.setState({ photos: [
      { id: 'a', status: 'pending' }, { id: 'b', status: 'pending' }, { id: 'c', status: 'selected' }
    ] as never });
    rows.set('a', { id: 'a', status: 'rejected', aiDecided: true });
    rows.set('c', { id: 'c', status: 'rejected', aiDecided: true }); // schimbată în bază, dar necerută
    await syncPhotoStatuses(['a']);
    const byId = new Map(useStore.getState().photos.map(p => [p.id, p]));
    expect(byId.get('a')?.status).toBe('rejected');
    expect(byId.get('a')?.aiDecided).toBe(true);
    expect(byId.get('b')?.status).toBe('pending');
    expect(byId.get('c')?.status).toBe('selected');
  });
});
