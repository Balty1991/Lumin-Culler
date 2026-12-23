import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../core/nativeMediaLibrary', async orig => ({ ...(await orig<object>()), isNativeMediaLibraryAvailable: () => true }));

import { useStore, type PhotoView } from '../state/store';
import { RitualDone } from './RitualDone';

const photo = (id: string, status: string): PhotoView => ({
  id, status, mediaUri: `content://${id}`, aiScore: 80, faceCount: 1, personNames: [], sceneTags: [], aiFactors: [], createdAt: 1
} as unknown as PhotoView);

describe('„Trimite familiei” la finalul sortării', () => {
  it('trimite doar pozele păstrate acum, dintr-o atingere', () => {
    const exportSelection = vi.fn(async () => 2);
    useStore.setState({ photos: [photo('a', 'selected'), photo('b', 'selected'), photo('c', 'rejected')], exportSelection, locale: 'ro' } as never);
    render(<RitualDone ids={['a', 'b', 'c']} decided={3} />);
    fireEvent.click(screen.getByText('Trimite familiei cele 2 poze păstrate'));
    expect(exportSelection).toHaveBeenCalledWith('apps', ['a', 'b']);
  });

  it('fără nimic păstrat, butonul nu apare', () => {
    useStore.setState({ photos: [photo('c', 'rejected')], locale: 'ro' } as never);
    render(<RitualDone ids={['c']} decided={1} />);
    expect(screen.queryByText(/Trimite familiei/)).toBeNull();
  });
});
