import { beforeEach, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { db, type PhotoRecord } from '../core/db';
import { skipRuleMigrationsIfNew } from './modernPhone';

const KEYS = ['cp.mig.rescore1113c', 'cp.mig.rescore40'];
beforeEach(async () => { localStorage.clear(); await db.photos.clear(); });

it('instalare nouă: trecerile la regulile noi sunt socotite făcute, nu rulează la a doua pornire', async () => {
  expect(await skipRuleMigrationsIfNew()).toBe(true);
  expect(KEYS.map(k => localStorage.getItem(k))).toEqual(['1', '1']);
});
it('o galerie de dinainte rămâne de recalculat', async () => {
  await db.photos.put({ id: 'veche', projectId: 'p' } as unknown as PhotoRecord);
  expect(await skipRuleMigrationsIfNew()).toBe(false);
  expect(KEYS.map(k => localStorage.getItem(k))).toEqual([null, null]);
});
