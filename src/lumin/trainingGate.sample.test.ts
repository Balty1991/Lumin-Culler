import { beforeEach, describe, expect, it } from 'vitest';
import { trainable } from './trainingGate';
import { markPostponed } from './postponed';
import type { PhotoView } from '../state/store';

const p = (id: string, status: string, aiDecided: boolean, aiScore = 50) => ({ id, status, aiDecided, aiScore }) as unknown as PhotoView;

describe('trainable', () => {
  beforeEach(() => { localStorage.clear(); });
  it('nu întreabă din nou de ce ai scos tu, nici de ce ai amânat azi', () => {
    markPostponed('later');
    const list = [p('mine', 'rejected', false), p('ai', 'rejected', true), p('open', 'review', true), p('later', 'candidate', false)];
    expect(trainable(list, 20).map(x => x.id)).toEqual(['ai', 'open']);
  });
  it('completează cu păstrate de AI, cele mai puțin sigure întâi', () => {
    const list = [p('open', 'review', true), p('sure', 'selected', true, 90), p('weak', 'selected', true, 55), p('yours', 'selected', false, 10)];
    expect(trainable(list, 2).map(x => x.id)).toEqual(['open', 'weak']);
  });
});
