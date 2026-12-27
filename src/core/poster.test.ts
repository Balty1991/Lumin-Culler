import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { cardPicks } from '../lumin/cards';
import { coverable, showable } from '../lumin/coverable';
import { maybePoster, posterText, type TextBlock } from './received';

const line = (text: string, y: number, w = 0.7): TextBlock => ({ text, box: { left: 100, top: y, width: 1080 * w, height: 60 } });

describe('afișul nu e poză', () => {
  it('lung ca un ecran și fără aparat: poate fi afiș, cu oricâte fețe; poza de telefon nu', () => {
    expect(maybePoster({}, 1080, 1920)).toBe(true);
    expect(maybePoster({ cameraMake: 'Xiaomi' }, 1080, 2340)).toBe(false);
    expect(maybePoster({}, 1536, 2048)).toBe(false);
    expect(maybePoster({}, 1920, 1080)).toBe(false);
  });
  it('textul hotărăște: multe rânduri late da, o tăbliță nu', () => {
    expect(posterText([line('Nu ia nimic', 100), line('Sortarea rămâne gratuită', 200), line('Decembrie 2026', 900, .4), line('Albumul lunii', 1200, .3), line('Primul album', 1300, .2)], 1080, 1920)).toBe(true);
    expect(posterText([line('Bine ați venit', 300), line('Cofetărie', 400, .3)], 1080, 1920)).toBe(false);
  });
  it('nu e copertă, nu stă pe tot ecranul și nu intră în felicitare', () => {
    const base = { fileName: 'a.jpg', status: 'selected', aiScore: 95, aesthetic: 9, faceCount: 3, allEyesOpen: true, sharpness: 90, exposure: 50, personNames: [], sceneTags: [], capturedAt: 1, importedAt: 1 };
    const ad = { ...base, id: 'ad', poster: 'maybe' } as unknown as PhotoView, mine = { ...base, id: 'mea', aiScore: 60, aesthetic: 4 } as unknown as PhotoView;
    expect(coverable(ad)).toBe(false); expect(showable(ad)).toBe(false); expect(coverable(mine)).toBe(true);
    expect(cardPicks([ad, mine], { occasion: 'newyear' } as Parameters<typeof cardPicks>[1])).toEqual(['mea']);
  });
});
