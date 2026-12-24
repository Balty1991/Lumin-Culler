/// <reference lib="webworker" />
/** Antrenarea gustului (personalTaste.ts), în afara firului principal: secunde întregi de calcul la mii de alegeri. */
import { buildTasteModel, type TastePair, type TasteSample } from './personalTaste';

self.onmessage = (e: MessageEvent<{ samples: TasteSample[]; pairs: TastePair[]; now: number }>) => {
  self.postMessage(buildTasteModel(e.data.samples, e.data.now, e.data.pairs));
};
