import { buildTasteModel, type TasteModel, type TastePair, type TasteSample } from './personalTaste';

const TIMEOUT_MS = 120_000;

/**
 * Antrenează gustul într-un worker; același cod, aceleași numere. Fără worker (sau dacă pică), pe firul
 * principal, ca până acum: mai bine un ecran încet o dată decât un AI care nu învață.
 */
export async function trainTaste(samples: TasteSample[], pairs: TastePair[], now = Date.now()): Promise<TasteModel | null> {
  const here = () => buildTasteModel(samples, now, pairs);
  if (typeof Worker === 'undefined' || import.meta.env.MODE === 'test') return here();
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL('./tasteTrain.worker.ts', import.meta.url), { type: 'module' });
    const w = worker;
    return await new Promise<TasteModel | null>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('antrenarea a durat prea mult')), TIMEOUT_MS);
      w.onmessage = (e: MessageEvent<TasteModel | null>) => { clearTimeout(timer); resolve(e.data); };
      w.onerror = e => { clearTimeout(timer); reject(new Error(e.message || 'worker')); };
      w.postMessage({ samples, pairs, now });
    });
  } catch {
    return here();
  } finally {
    worker?.terminate();
  }
}
