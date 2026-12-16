import { describe, expect, it } from 'vitest';
import { clearLastTrash, onLastTrash, passTrashGuard, setLastTrash, type LastTrash } from './lastTrash';

describe('lastTrash', () => {
  it('ține tipul lotului: implicit poză, explicit clip', () => {
    const seen: (LastTrash | null)[] = [];
    const off = onLastTrash(t => seen.push(t));
    setLastTrash(['u1']);
    setLastTrash(['u2'], 'video');
    off();
    expect(seen[0]).toMatchObject({ uris: ['u1'], kind: 'photo' });
    expect(seen[1]).toMatchObject({ uris: ['u2'], kind: 'video' });
  });

  it('un lot nou îl înlocuiește pe cel vechi, iar clearLastTrash notifică null', () => {
    const seen: (LastTrash | null)[] = [];
    const off = onLastTrash(t => seen.push(t));
    setLastTrash(['a']);
    setLastTrash(['b']);
    clearLastTrash();
    off();
    expect(seen.map(s => s?.uris[0] ?? null)).toEqual(['a', 'b', null]);
  });

  it('fără gardă înregistrată, passTrashGuard rezolvă true și cu always', async () => {
    await expect(passTrashGuard(['x'], { always: true })).resolves.toBe(true);
  });
});
