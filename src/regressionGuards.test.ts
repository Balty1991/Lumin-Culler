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
  it('analizele nu se citesc prin cursor: cursoarele nu primesc vectorii (S9-1, core/vectorStore.ts)', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = join(process.cwd(), 'src') + '/';
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) { walk(full); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\./.test(name)) continue;
        if (/(photoVectors|vectorStore)\.ts$/.test(name)) continue; // descriu regula, nu o încalcă
        const text = readFileSync(full, 'utf8');
        if (/db\.analyses\.(each|filter|toCollection\(\)\.(each|filter))\(/.test(text)) bad.push(full.slice(root.length));
      }
    };
    walk(root);
    expect(bad).toEqual([]);
    expect(src('./core/db.ts')).toContain('db.use(photoVectorMiddleware);');
    expect(src('./ui/ClipLabPanel.tsx')).not.toContain('db.clipEmbeddings.clear()');
  });
  it('butoanele cresc cu textul și există clasa comună de rânduri de acțiuni (Muse val 12, L4-13)', () => {
    const css = src('./lumin/redesign-c.css');
    expect(css).toMatch(/\.rc \.lx-btn \{ height: auto; min-height: 50px;/);
    expect(css).toContain('.rc .lx-actions {');
    expect(css).toContain('.lx .lx-pickbar { flex-wrap: wrap;');
  });
  it('pozele nesigure nu se mută în bloc la „Nu păstrez” (raportat: „Pro la Nu păstrez, nu are logică”)', () => {
    expect(src('./lumin/TodayScreen.tsx')).not.toContain("tr('lx.today.acceptAll')");
    expect(src('./lumin/SampleFlow.tsx')).not.toContain("tr('lx.today.acceptAll')");
  });
  it('chestionarul de gust e pe designul nou, nu pe v3 (val 9, Y6-1)', () => {
    const quiz = src('./ui/TasteQuiz.tsx');
    expect(quiz).not.toContain('v3-');
    expect(quiz).toContain('"rc tq"');
    expect(src('./lumin/redesign-c.css')).toContain('.rc.tq ');
  });
  it('liniile de semnătură duc la poarta filmului, doar pentru neabonați (val 9, Y1-1, Y1-8)', () => {
    expect(src('./lumin/Story.tsx')).toContain("gatePremium('film')");
    expect(src('./lumin/CollageCreator.tsx')).toMatch(/premiumLocked && imgs\.length > 0[\s\S]{0,200}gatePremium\('film'\)/);
  });
  it('ideile din flux care șterg trec mereu prin previzualizare (val 9, Y3-2)', () => {
    expect(src('./lumin/LumiFeed.tsx').match(/previewAlways: true/g)?.length).toBe(3);
  });
  it('ecranul de permisiune nu dă ordine și nu marchează o opțiune ca recomandată (val 9, Y3-10)', () => {
    for (const f of ['./i18n/ro.ts', './i18n/en.ts']) {
      const d = src(f);
      expect(d).not.toMatch(/welcome\.permission\.(title|body)/);
      const line = d.split('\n').find(l => l.includes('"fr.photos.permission"')) ?? '';
      expect(line).not.toMatch(/alege „Permite|choose \\?"Allow/);
    }
    expect(src('./ui/FirstRun.tsx')).not.toContain('className="recommended"');
  });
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
  it('ecranul de plată nu vinde stiluri avansate până nu există editorul lor', () => {
    expect(src('./ui/PremiumPanel.tsx')).not.toContain("tr('premium.cp.styles.title')");
  });
  it('autonomia nu șterge și nu mută în coș niciodată (doar „Nu păstrez”), iar ecranul se sincronizează', () => {
    const auto = src('./core/autonomy.ts');
    for (const forbidden of ['trashPhotos', 'deletePhotos', 'createTrashRequest', 'photos.delete', 'bulkDelete']) expect(auto).not.toContain(forbidden);
    expect(src('./lumin/ShadowMode.tsx')).toContain('syncPhotoStatuses(ids)');
  });
  it('plata în curs (PENDING) nu e arătată ca eșec', () => {
    expect(src('./ui/PremiumPanel.tsx')).toContain("outcome === 'pending'");
    expect(src('./i18n/ro.ts')).toContain("'premium.pending'");
    expect(src('./i18n/en.ts')).toContain("'premium.pending'");
  });
  it('Galeria simplificată (redesign C) n-a pierdut nicio comandă: toate sunt în „Filtre” sau în „⋯”', () => {
    const wall = src('./lumin/GalleryWall.tsx');
    for (const k of ["'lx.wall.asideBtn'", "'lx.wall.density'", "'lx.wall.blurry'", "'lx.wall.blinks'", 'periodControl', "'cherrypic-gal-filters'", "'cherrypic-gal-search'"]) expect(wall).toContain(k);
    const days = src('./lumin/DaysScreen.tsx');
    for (const k of ["tr('lx.addPhotos')", '<SortAllButton menu ', "'cherrypic-open-3d'", "setTab('settings')"]) expect(days).toContain(k);
  });
  it('valul 13: rădăcinile suprafețelor târzii poartă scopul noului sistem', () => {
    expect(src('./ui/FirstRun.tsx')).toContain('className="v3-screen fr rc"');
    expect(src('./ui/HowItWorks.tsx')).toContain('className="hiw rc"');
    expect(src('./ui/PremiumPanel.tsx')).toContain('className="detail premium-layer"');
    // Capcana: `rc` gol pe o rădăcină .detail ar face vălul opac.
    expect(src('./ui/PremiumPanel.tsx')).not.toContain('className="detail rc"');
    expect(src('./ui/ConfirmDialog.tsx')).toContain('className="detail confirm-layer"');
  });
  it('valul 14 (N2): iconițe desenate, nu emoji sau glife, pe butoanele vii', () => {
    const wall = src('./lumin/GalleryWall.tsx');
    expect(wall).not.toMatch(/🧩|🎬/);
    expect(wall).toContain('<Icon name="live" />');
    const days = src('./lumin/DaysScreen.tsx');
    expect(days).not.toContain('SEARCH_ICON');
    expect(days).not.toContain('FILTER_ICON');
    expect(days).not.toContain('>⋯</button>');
    expect(days).not.toContain('≈ {tr');
    expect(days).toContain('tabIndex={-1}');
    for (const f of ['BulkClean', 'CleanPreviewSheet', 'VideoCleanup', 'LocalBadge', 'PrivatePhotos', 'SettingsScreen', 'AsideView']) {
      expect(src(`./lumin/${f}.tsx`), f).not.toMatch(/🗑|🔒|🧹|📁|🛠|💌|📊|📜/);
    }
    for (const f of ['SwipeSort', 'Assistant', 'Story', 'Studio', 'TodayScreen']) expect(src(`./lumin/${f}.tsx`), f).not.toContain('>✕</button>');
  });
  it('valul 15 (B-1/B-2): textele Pro nu vând Pilotul gratuit și nici o terminare singură a galeriei', async () => {
    const { ro } = await import('./i18n/ro');
    const { en } = await import('./i18n/en');
    const keys = ['v39.pro.pilot.sub', 'v39.pro.set.sub', 'v39.pro.hero.pilotLine', 'lx.paywall.afterSort', 'lx.paywall.afterSortPlain', 'lx.morning.offer', 'lx.morning.pro', 'lx.feed.pro', 'v39.pro.album.sub', 'lx.settings.proSub'] as const;
    for (const k of keys) {
      expect((ro as Record<string, string>)[k], k).not.toMatch(/decide singur toată|le decide singur pe toate|termină singur|Pilotul le decide singur|Lasă Pilotul/);
      expect((en as Record<string, string>)[k], k).not.toMatch(/decides on its own the whole|finish the rest|Let the Pilot finish|Autopilot/);
    }
    expect(src('./ui/PremiumPanel.tsx')).toContain("premiumReason === 'cleanup' && cleanupStatus.state === 'used'");
  });
});
