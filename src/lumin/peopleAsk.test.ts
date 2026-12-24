import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../core/db';
import { useStore } from '../state/store';
import { readBirthdays, writeBirthday } from './birthdays';
import { kidRecordId } from './kidStory';
import { joinPeople } from './PersonPage';
import { guessName } from './WhoIsThis';

const e = (...v: number[]) => v;
const cluster = (...embeddings: number[][]) => ({ members: embeddings.map((embedding, i) => ({ photoId: `p${i}`, fileName: '', faceIndex: 0, box: [0, 0, .2, .2] as [number, number, number, number], embedding })) });

describe('„E Mia?” în loc de „Cine e?”', () => {
  const persons = [{ name: 'Mia', embeddings: [e(1, 0, 0)] }, { name: 'Luca', embeddings: [e(0, 1, 0)] }];
  it('întreabă de omul care seamănă cel mai mult', () => expect(guessName(cluster(e(.5, .1, .8)), persons)).toBe('Mia'));
  it('fără asemănare, nu sugerează pe nimeni', () => expect(guessName(cluster(e(.1, .1, .99)), persons)).toBeNull());
  it('amprentele de alt fel nu se compară', () => expect(guessName(cluster(e(1, 0)), persons)).toBeNull());
});

describe('doi care sunt același om', () => {
  beforeEach(async () => { localStorage.clear(); await db.albums.clear(); });
  it('nu pierde ziua de naștere și povestea copilului de la numele dispărut', async () => {
    const [a, b] = [{ id: 'a', name: 'Miuța' }, { id: 'b', name: 'Mia' }].map(x => ({ ...x, embeddings: [], updatedAt: 1 }));
    const mergePersons = vi.fn(async (ids: string[], name: string) => { expect(ids.sort()).toEqual(['a', 'b']); useStore.setState({ persons: [{ ...a, name }] } as never); });
    useStore.setState({ persons: [a, b], mergePersons } as never);
    writeBirthday('Miuța', { day: 13, month: 12 });
    await db.albums.put({ id: kidRecordId('b'), kind: 'kid', title: 'x', pages: [], removed: [], updatedAt: 1 });
    await joinPeople('Mia', 'Miuța');
    expect(readBirthdays()).toEqual({ Mia: { day: 13, month: 12 } });
    expect((await db.albums.get(kidRecordId('a')))?.title).toBe('x');
    expect(await db.albums.get(kidRecordId('b'))).toBeUndefined();
  });
});
