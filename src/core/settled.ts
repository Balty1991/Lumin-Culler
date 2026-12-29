/**
 * core/settled.ts
 * Clipa primei deschideri cu 4.1 peste o galerie citită de o versiune mai veche. Regulile noi (gustul sub mijloc,
 * câte poze păstrezi dintr-un moment) judecă pozele de după; ce păstrase AI-ul până atunci nu se mută singur la prima
 * deschidere, altfel omul ar găsi „Păstrate” mai puține fără să fi făcut nimic. Instalare nouă: 0.
 */
const KEY = 'cp.v41.from';

/** La pornire, după ce galeria s-a citit cu adevărat din bază. O singură dată. */
export function noteSettled(hasPhotos: boolean, now = Date.now()): void {
  try { if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, hasPhotos ? String(now) : '0'); } catch { /* fără stocare */ }
}
export function settledAt(): number {
  try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; }
}
