import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COVER_SIDE, lensCover } from './lensCover';
import { decidePhotoStatus } from './photoVerdict';
import { coverable } from '../lumin/coverable';
import { explainWhy, reasonOnly } from '../lumin/whyText';
import { t } from '../i18n';

/** Pătrate gri de 8 px la întâmplare, cu un disc peste ele; doar întregi, ca în LensCoverTest.kt. */
function pattern([cx, cy, radius, soft, ...color]: number[]): Uint8Array {
  const out = new Uint8Array(COVER_SIDE * COVER_SIDE * 3);
  for (let y = 0; y < COVER_SIDE; y++) for (let x = 0; x < COVER_SIDE; x++) {
    const under = 30 + ((Math.floor(x / 8) * 7919 + Math.floor(y / 8) * 104729) % 1009) % 60;
    const far = Math.floor(Math.sqrt((x - cx) ** 2 + (y - cy) ** 2)) - radius;
    const share = soft ? Math.max(0, Math.min(soft, soft - far)) : far <= 0 ? 1 : 0, all = soft || 1;
    for (let b = 0; b < 3; b++) out[(y * COVER_SIDE + x) * 3 + b] = Math.floor((color[b] * share + under * (all - share)) / all);
  }
  return out;
}
const cases = readFileSync('src/core/lensCover.parity.txt', 'utf8').split('\n').filter(l => l && !l.startsWith('#')).map(line => {
  const p = line.split('|').map(x => x.trim());
  return { line, spec: p.slice(0, 4).join(' ').split(' ').map(Number), want: p[4] === '-' ? undefined : Number(p[4]) };
});

describe('un deget peste obiectiv', () => {
  it.each(cases)('paritate cu Kotlin: $line', ({ spec, want }) => { expect(lensCover(pattern(spec))).toBe(want); });

  // Raportat: degetul de pe jumătate de poză, „păstrată”, nota 82, dală mare, „E clară.”
  const photo = { faceCount: 0, knownFaceCount: 0, sharpness: 90, exposure: 45, highlightClipping: 0, shadowClipping: 0, allEyesOpen: true, bestSmile: 0, subjectInFocus: undefined, sceneTags: ['Room'], frameEdge: .56, lensCover: .45 };
  const tr = (k: string, v?: Record<string, string | number>) => t('ro', k, v);
  it('se întreabă, nu ajunge copertă, iar motivul o spune', () => {
    expect(decidePhotoStatus(82, photo)).toBe('review');
    expect(decidePhotoStatus(82, { ...photo, lensCover: undefined })).toBe('selected');
    expect(coverable({ ...photo, aiScore: 82 })).toBe(false);
    const why = explainWhy({ ...photo, status: 'review', aiDecided: true, aiScore: 82, personNames: [] }, { loved: [] }, tr);
    expect(reasonOnly(why.sentence, tr, true)).toBe('Un deget acoperă o parte din poză.');
  });
  it('cu un om în cadru tace: poate fi mâna sau obrazul lui', () => {
    expect(coverable({ ...photo, aiScore: 82, sceneTags: ['baby'] })).toBe(true);
    expect(coverable({ ...photo, aiScore: 82, faceCount: 1 })).toBe(true);
  });
});
