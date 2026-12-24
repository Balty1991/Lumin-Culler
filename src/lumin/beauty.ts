/**
 * lumin/beauty.ts
 * „Cât de frumoasă e poza pentru omul ăsta”, pe scara 1–10: scorul estetic din CLIP, mutat de
 * gustul personal când modelul lui e validat (±1,5). Folosit oriunde aplicația alege
 * „cele mai frumoase” (amintiri, colaje, raportul de dimineață, anul).
 */
export interface BeautyInput { aesthetic?: number; aiScore: number; tasteP?: number; facesPending?: boolean }

export function beautyScore(p: BeautyInput): number {
  const base = p.aesthetic ?? p.aiScore / 12;
  // Citită doar pe miniatură: nota ei nu vede mișcarea (raportat la test: coperta era o fetiță mișcată).
  const read = p.facesPending ? base - 6 : base;
  return p.tasteP === undefined ? read : read + 3 * (p.tasteP - 0.5);
}
