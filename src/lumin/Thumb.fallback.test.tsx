import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ preview: 'blob:preview' as string | null }));
vi.mock('../core/previewUrlCache', () => ({ getCachedPreviewUrl: async () => h.preview, getDisplayUrl: async () => 'content://lipsa.jpg' }));
vi.mock('../core/thumbUrlCache', () => ({ getCachedThumbUrl: async () => 'blob:thumb', peekThumbUrl: () => null }));
vi.mock('./sharp', () => ({ canSharpen: () => false, peekSharpUrl: () => null, sharpUrl: async () => null, sizeFor: () => 0, SCREEN_SIZE: 1, TILE_SIZE: 1 }));

import { Thumb } from './Thumb';

const flush = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
const img = () => document.querySelector('img');
afterEach(cleanup);

describe('poza care nu se mai poate afișa', () => {
  it('coboară la previzualizare, la miniatură, apoi la amprenta mică; niciodată o imagine ruptă', async () => {
    render(<Thumb id="a" lqip="data:lqip" full />);
    await flush();
    expect(img()?.getAttribute('src')).toBe('content://lipsa.jpg');
    fireEvent.error(img()!); await flush();
    expect(img()?.getAttribute('src')).toBe('blob:preview');
    fireEvent.error(img()!); await flush();
    expect(img()?.getAttribute('src')).toBe('blob:thumb');
    fireEvent.error(img()!); await flush();
    expect(img()?.getAttribute('src')).toBe('data:lqip');
  });
});
