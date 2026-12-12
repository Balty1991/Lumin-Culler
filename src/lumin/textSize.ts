/**
 * lumin/textSize.ts
 * „Text mare”: toată aplicația mărită (text și butoane), pentru cine citește greu
 * de pe telefon. Telefonul plafonează mărimea fontului la 130% (MainActivity),
 * iar o mare parte din textele aplicației erau sub 13 px (auditul pe persoane).
 *
 * ATENȚIE, cele două măriri se ADUNĂ (măsurat din cod, valul 2, 11 dec.):
 * MainActivity pune `setTextZoom(fontScale plafonat la 130%)` — mărește doar
 * textul — iar zoom-ul CSS de aici mărește tot (așezare + text). Un om cu
 * fontul telefonului la maximum ȘI „Foarte mare” aici primește text de
 * ~1,3 × 1,3 ≈ 1,69×, dar butoane de doar 1,3×: textul poate ieși din butoane
 * exact la publicul pentru care există setarea. Nicio coordonare între cele
 * două nu există azi în cod. Repararea cere ca MainActivity să publice
 * fontScale-ul plafonat spre JS (atribut pe <html> sau variabilă CSS), iar
 * aici scala efectivă să țină cont de el — în afara acestui fișier.
 */
const KEY = 'cp.textScale';
export const TEXT_SCALES = [1, 1.15, 1.3] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

export function readTextScale(): TextScale {
  try {
    const v = Number(localStorage.getItem(KEY));
    return (TEXT_SCALES as readonly number[]).includes(v) ? (v as TextScale) : 1;
  } catch { return 1; }
}

export function applyTextScale(scale: TextScale = readTextScale()): void {
  if (typeof document === 'undefined') return;
  // `zoom` mărește și butoanele, nu doar literele: ecranul rămâne proporționat.
  document.documentElement.style.setProperty('zoom', scale === 1 ? '' : String(scale));
  // Pentru CSS: bara de jos se mărește mai puțin (pe 360–440 px ieșea „Creații” din ecran).
  if (scale === 1) delete document.documentElement.dataset.textScale;
  else document.documentElement.dataset.textScale = String(scale);
}

export function setTextScale(scale: TextScale): void {
  try { localStorage.setItem(KEY, String(scale)); } catch { /* fără stocare: rămâne până la repornire */ }
  applyTextScale(scale);
}
