/**
 * lumin/hiddenPeople.ts
 * „Nu-l arăta în amintiri”: un om (o fostă relație, cineva care nu mai e) nu mai apare în
 * poveștile de pe Azi, în amintirile „în ziua asta” și în filmele făcute singure. Pozele rămân
 * în galerie, neatinse. Cerut din cercetarea de piață (Google Photos are la fel la Recap).
 */
const KEY = 'cherrypic.hiddenPeople.v1';

export function hiddenPeople(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
export function setPersonHidden(name: string, hidden: boolean): void {
  const s = hiddenPeople();
  if (hidden) s.add(name); else s.delete(name);
  try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* fără stocare */ }
}
/** Pozele fără oamenii ascunși (pentru amintiri, povești, filme automate). */
export function withoutHidden<P extends { personNames?: readonly string[] }>(photos: readonly P[]): P[] {
  const h = hiddenPeople();
  if (!h.size) return photos as P[];
  return photos.filter(p => !(p.personNames ?? []).some(n => h.has(n)));
}
