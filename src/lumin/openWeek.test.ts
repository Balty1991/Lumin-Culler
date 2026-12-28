import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { openWeek } from './openWeek';

const SUNDAY = new Date(2026, 11, 27, 20, 40).getTime();
const p = (id: string, status: string) => ({ id, status, aiScore: 50, capturedAt: SUNDAY - 3_600_000, importedAt: 1, personNames: [], sceneTags: [] }) as unknown as PhotoView;
const week = [...Array.from({ length: 10 }, (_, i) => p(`k${i}`, 'selected')), p('x', 'review'), p('secret', 'review')];

describe('mesajul de duminică, atins', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(SUNDAY); useLx.setState({ sortIds: null, tab: 'days' }); });
  afterEach(() => { vi.useRealTimers(); useStore.setState({ photos: [], collections: [], booted: false } as never); });

  it('cu aplicația închisă: așteaptă pozele, apoi deschide cele de întrebat, fără „Poze private”', () => {
    useStore.setState({ photos: [], collections: [], booted: false, locale: 'ro' } as never);
    openWeek();
    expect(useLx.getState().tab).toBe('today');
    expect(useLx.getState().sortIds).toBeNull();
    useStore.setState({ photos: week, collections: [{ id: 'v', isPrivate: true, memberIds: ['secret'] }], booted: true } as never);
    expect(useLx.getState().sortIds).toEqual(['x']);
    // O singură dată: după ce omul a ieșit din sortare, o schimbare a pozelor n-o deschide iar.
    useLx.setState({ sortIds: null });
    useStore.setState({ photos: [...week] } as never);
    expect(useLx.getState().sortIds).toBeNull();
  });

  it('cu aplicația deja pornită: pe loc', () => {
    useStore.setState({ photos: week, collections: [], booted: true, locale: 'ro' } as never);
    openWeek();
    expect(useLx.getState().sortIds).toHaveLength(2);
  });
});
