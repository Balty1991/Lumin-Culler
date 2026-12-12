import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Santinele împotriva suprascrierii din copii vechi.
 *
 * De trei ori, integrarea unui val de agenți a pornit de la o copie locală
 * veche a unui fișier și a șters tacit reparații deja publicate (ultima dată:
 * „Nu e X” nu mai scotea fețele asemănătoare). Testele unitare ale funcțiilor
 * treceau în continuare — se pierduse doar LEGĂTURA din ecran. Fiecare rând de
 * aici spune ce reparație ține locul și unde; dacă pică, întâi verifică dacă
 * schimbarea e voită (și atunci mută santinela), nu o șterge din reflex.
 */
const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('reparații care trebuie să rămână legate', () => {
  it('„Nu e X” scoate și fețele asemănătoare puse de aplicație (albumul Ami)', () => {
    expect(src('./lumin/DaysScreen.tsx')).toContain('photosLikeRejected(');
  });
  it('analiza completă a pozelor singure cedează cât omul atinge ecranul (T4)', () => {
    expect(src('./core/importPipeline.ts')).toContain('await waitForUserIdle()');
  });
  it('o poză editată nu rămâne cu miniatura veche (forget anulează citirea în zbor)', () => {
    for (const f of ['./core/thumbUrlCache.ts', './core/previewUrlCache.ts']) {
      expect(src(f)).toMatch(/export function forget\w+\(photoId: string\): void \{\n\s+inflight\.delete\(photoId\);/);
    }
  });
  it('butonul „înapoi” închide întâi foaia „Mai mult”', () => {
    expect(src('./lumin/LuminApp.tsx')).toContain('if (moreOpenRef.current) { setMoreOpen(false); return; }');
  });
  it('raportul curatorului are singular („o poză”, „1 photo”)', () => {
    expect(src('./lumin/CuratorHero.tsx')).toContain("'lx.curator.sorted.one'");
    for (const f of ['./i18n/ro.ts', './i18n/en.ts']) expect(src(f)).toContain('"lx.curator.sorted.one"');
  });
  it('ecranul de plată nu vinde stiluri avansate până nu există editorul lor', () => {
    expect(src('./ui/PremiumPanel.tsx')).not.toContain("tr('premium.cp.styles.title')");
  });
  it('plata în curs (PENDING) nu e arătată ca eșec', () => {
    expect(src('./ui/PremiumPanel.tsx')).toContain("outcome === 'pending'");
    expect(src('./i18n/ro.ts')).toContain("'premium.pending'");
    expect(src('./i18n/en.ts')).toContain("'premium.pending'");
  });
});
