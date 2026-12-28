import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../core/nativeMediaLibrary', async orig => ({ ...(await orig<object>()), isNativeMediaLibraryAvailable: () => true }));

import { useStore, type PhotoView } from '../state/store';
import { RitualDone } from './RitualDone';

const photo = (id: string, status: string): PhotoView => ({
  id, status, mediaUri: `content://${id}`, aiScore: 80, faceCount: 1, personNames: [], sceneTags: [], aiFactors: [], createdAt: 1
} as unknown as PhotoView);

describe('„Trimite celor dragi” la finalul sortării', () => {
  it('trimite doar pozele păstrate acum, dintr-o atingere', () => {
    const exportSelection = vi.fn(async () => 2);
    useStore.setState({ photos: [photo('a', 'selected'), photo('b', 'selected'), photo('c', 'rejected')], exportSelection, locale: 'ro' } as never);
    render(<RitualDone ids={['a', 'b', 'c']} decided={3} />);
    fireEvent.click(screen.getByText('Trimite celor dragi cele 2 poze păstrate'));
    expect(exportSelection).toHaveBeenCalledWith('apps', ['a', 'b']);
  });

  it('fără nimic păstrat, butonul nu apare', () => {
    useStore.setState({ photos: [photo('c', 'rejected')], locale: 'ro' } as never);
    render(<RitualDone ids={['c']} decided={1} />);
    expect(screen.queryByText(/Trimite celor dragi/)).toBeNull();
  });

  it('„Am făcut 4. A rămas una.” apare doar la o serie hotărâtă de om, cu restul scoase', () => {
    const g = (id: string, status: string, over = {}) => ({ ...photo(id, status), groupId: 'g', aiDecided: false, ...over }) as unknown as PhotoView;
    useStore.setState({ photos: [g('a', 'selected'), g('b', 'rejected'), g('c', 'rejected'), g('d', 'rejected')], locale: 'ro' } as never);
    const { unmount } = render(<RitualDone ids={['a']} decided={4} />);
    expect(screen.getByText('Trimite cardul „Din 4, a rămas una”')).toBeTruthy();
    unmount();
    // aleasă de AI, nu de om: nu ne lăudăm cu alegerea lui
    useStore.setState({ photos: [g('a', 'selected', { aiDecided: true }), g('b', 'rejected'), g('c', 'rejected')] } as never);
    const again = render(<RitualDone ids={['a']} decided={3} />);
    expect(screen.queryByText(/a rămas una/)).toBeNull();
    again.unmount();
    // o dublură simplă (două cadre) nu e o poveste
    useStore.setState({ photos: [g('a', 'selected'), g('b', 'rejected')] } as never);
    render(<RitualDone ids={['a']} decided={2} />);
    expect(screen.queryByText(/a rămas una/)).toBeNull();
  });

  it('un singur pas principal: coșul întâi, „Gata” ca link; fără nimic de aruncat, „Gata”', () => {
    const done = vi.fn();
    useStore.setState({ photos: [photo('a', 'selected'), photo('c', 'rejected')], locale: 'ro' } as never);
    const { container, unmount } = render(<RitualDone ids={['a', 'c']} decided={2} onFinish={done} />);
    expect([...container.querySelectorAll('.v38s-cta')].map(b => b.textContent)).toEqual(['Mută în coș poza scoasă acum']);
    fireEvent.click(screen.getByText('Gata'));
    expect(done).toHaveBeenCalled();
    unmount();
    useStore.setState({ photos: [photo('a', 'selected')] } as never);
    const only = render(<RitualDone ids={['a']} decided={1} onFinish={done} />);
    expect([...only.container.querySelectorAll('.v38s-cta')].map(b => b.textContent)).toEqual(['Gata']);
  });
});
