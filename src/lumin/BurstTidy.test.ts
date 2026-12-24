import { describe, expect, it } from 'vitest';
import { tidyGroups } from './BurstTidy';
import type { PhotoView } from '../state/store';

const p = (id: string, status: string, aiDecided: boolean) => ({ id, status, aiDecided, groupId: 'g' }) as unknown as PhotoView;

describe('tidyGroups', () => {
  it('seria în care omul a păstrat toate cadrele nu se mai cere în Curățenie', () => {
    expect(tidyGroups([p('a', 'selected', false), p('b', 'selected', false)])).toHaveLength(0);
  });
  it('cât AI-ul a păstrat măcar un cadru, seria rămâne de ales', () => {
    expect(tidyGroups([p('a', 'selected', false), p('b', 'selected', true)])).toHaveLength(1);
    expect(tidyGroups([p('a', 'selected', false), p('b', 'review', true)])).toHaveLength(1);
  });
});
