import { useEffect } from 'react';
import { importBusy, useStore } from '../state/store';
import { LOCALES, t, type Locale } from '../i18n';
import { checkForUpdate, clearSharedFiles, nativeMark, pendingSharePaths, completeUpdate, onShared, setSystemAppLocale, startUpdate, systemAppLocale, takeSharedFiles } from '../core/device';
import { useLx } from './lxStore';
import { onBackgroundCancel, onNativeShown, clearStaleBackground, setBackgroundStopLabel, stopBackgroundAnalysis } from '../core/backgroundAnalysis';
import { stopGalleryReader } from './galleryReader';
import { devUnlimitedAvailable } from '../core/entitlement';

/**
 * lumin/modernPhone.ts
 * Legăturile cu telefonul care pornesc odată cu aplicația:
 *  - „Trimite către Cherrypic”: pozele primite din altă aplicație intră în import;
 *  - limba aleasă în Setări Android → Aplicații → Cherrypic (Android 13+) și,
 *    invers, limba schimbată în aplicație ajunge și acolo;
 *  - actualizarea din aplicație: o dată pe zi, dacă Play are o versiune nouă,
 *    omul e întrebat dacă o descarcă în fundal; la final, o repornire.
 */
const UPDATE_ASKED_KEY = 'lumin-update-asked-at';
const DAY = 86_400_000;

type RunImport = (files: File[]) => Promise<void>;

async function importShared(runImport: RunImport): Promise<void> {
  const files = await takeSharedFiles();
  if (!files.length) return;
  const locale = useStore.getState().locale;
  // Câte n-au putut fi citite se spune, nu se ascunde în numărătoare (Muse val 15, C-20).
  const unreadable = Math.max(0, pendingSharePaths().length - files.length);
  useStore.getState().setNotice(unreadable
    ? t(locale, 'lx.share.receivedSome', { count: files.length, skipped: unreadable })
    : t(locale, 'lx.share.received', { count: files.length }));
  useLx.getState().setTab('days');
  useLx.getState().setGalleryView('wall');
  // Build-ul de test: căile, înainte ca fișierele primite să fie șterse (autotestul nativ).
  const selfTestPaths = devUnlimitedAvailable ? [...pendingSharePaths()] : [];
  // Un import în curs (citirea galeriei) refuza tăcut pozele primite, iar ele se ștergeau apoi din
  // cache fără să fi intrat (Muse val 15, C-10). Așteaptă să se elibereze; dacă nu se eliberează,
  // fișierele rămân și omul e anunțat.
  const deadline = Date.now() + 10 * 60_000;
  while (importBusy() && Date.now() < deadline) await new Promise(r => setTimeout(r, 500));
  if (importBusy()) { useStore.getState().setNotice(t(locale, 'lx.share.later')); return; }
  const before = new Set(useStore.getState().photos.map(p => p.id));
  await runImport(files);
  // Câteva poze trimise deodată = „pe care o pun?”. Mai multe rămân la import, ca până acum.
  const fresh = useStore.getState().photos.filter(p => !before.has(p.id)).map(p => p.id);
  if (fresh.length >= 2 && fresh.length <= 10) useLx.getState().setShared(fresh);
  // Testul de pornire din CI (scripts/smoke-start.sh) caută aceste rânduri în logcat.
  if (selfTestPaths.length) await (await import('./nativeSelfTest')).runNativeSelfTest(selfTestPaths, files).catch(e => nativeMark(`selftest error crash: ${String(e)}`));
  clearSharedFiles();
  nativeMark(`shared import done ${files.length}`);
}

async function offerUpdate(): Promise<void> {
  try {
    const last = Number(localStorage.getItem(UPDATE_ASKED_KEY) || 0);
    if (Date.now() - last < DAY) return;
  } catch { /* fără stocare: întrebăm */ }
  const state = await checkForUpdate();
  if (state === 'none') return;
  try { localStorage.setItem(UPDATE_ASKED_KEY, String(Date.now())); } catch { /* fără stocare */ }
  const { askConfirm, locale } = useStore.getState();
  const restart = async () => {
    if (await askConfirm(t(locale, 'lx.update.ready'), { confirmLabel: t(locale, 'lx.update.restart') })) completeUpdate();
  };
  if (state === 'downloaded') { await restart(); return; }
  if (!(await askConfirm(t(locale, 'lx.update.available'), { confirmLabel: t(locale, 'lx.update.download') }))) return;
  await startUpdate(() => { void restart(); });
}

const RESCORE_1113_KEY = 'cp.mig.rescore1113c';
const RESCORE_40_KEY = 'cp.mig.rescore40';
/**
 * Trecerile de mai jos aduc pozele judecate cu reguli vechi la regulile de acum. Pe o instalare nouă nu e
 * nimic vechi: fără semnul ăsta, a doua pornire re-hotăra de două ori pozele citite cu câteva minute înainte
 * (filmare, 25 dec.: păstratele au sărit de la 32 la 41). Baza chiar goală, nu doar necitită încă.
 */
export async function skipRuleMigrationsIfNew(): Promise<boolean> {
  const { db } = await import('../core/db');
  if ((await db.photos.count().catch(() => 1)) > 0) return false;
  const { AESTHETIC_MIG_KEY } = await import('./aestheticMigrate');
  try { for (const k of [RESCORE_1113_KEY, RESCORE_40_KEY, AESTHETIC_MIG_KEY]) localStorage.setItem(k, '1'); } catch { /* fără stocare */ }
  return true;
}

export function useModernPhone(booted: boolean, runImport: RunImport): void {
  const locale = useStore(s => s.locale);
  useEffect(() => { setBackgroundStopLabel(t(locale, 'lx.bg.stop')); }, [locale]);
  useEffect(() => {
    if (!booted) return;
    let stop: (() => void) | undefined;
    void clearStaleBackground();
    void importShared(runImport);
    void onShared(() => { void importShared(runImport); }).then(fn => { stop = fn; });

    // Limba din setările Android câștigă la pornire, dacă omul a ales-o acolo.
    void systemAppLocale().then(lang => {
      const { locale, setLocale } = useStore.getState();
      if (lang && (LOCALES as readonly string[]).includes(lang) && lang !== locale) setLocale(lang as Locale);
    });
    let lastLocale = useStore.getState().locale;
    const unsub = useStore.subscribe(s => {
      if (s.locale === lastLocale) return;
      lastLocale = s.locale;
      setSystemAppLocale(s.locale);
    });

    // La pornire: păstrările AI-ului pentru mâncare, locuri și obiecte trec la „de văzut” până
    // omul arată că le păstrează (vezi trainingGate.holdUntilLearned). Idempotent.
    void import('./trainingGate').then(async m => {
      // O singură dată, după actualizarea din 13 nov.: deciziile AI-ului (nu ale omului) se reiau
      // pe toată galeria cu regulile noi (momente, serii, oameni), fără o nouă citire. Doar cu
      // galeria deja citită și fără citire în curs (altfel se reia la pornirea următoare).
      const st = useStore.getState();
      let again = false;
      try { again = localStorage.getItem(RESCORE_1113_KEY) !== '1'; } catch { /* fără stocare */ }
      const { useLx } = await import('./lxStore');
      if (!st.photos.length) await skipRuleMigrationsIfNew();
      if (again && st.photos.length > 0 && !st.progress && !useLx.getState().reader) {
        try { localStorage.setItem(RESCORE_1113_KEY, '1'); } catch { /* fără stocare */ }
        await st.dissolveWeakSeries().catch(() => 0);
        await st.rescorePhotos().catch(() => undefined);
        await useStore.getState().applyMoments().catch(() => undefined);
      }
      // O dată: scorul estetic fără capul LAION, refăcut din amprenta CLIP salvată, apoi rescorare.
      const am = await import('./aestheticMigrate');
      let aesthAgain = false;
      try { aesthAgain = localStorage.getItem(am.AESTHETIC_MIG_KEY) !== '1'; } catch { /* fără stocare */ }
      if (aesthAgain && useStore.getState().photos.length > 0 && !useStore.getState().progress && !useLx.getState().reader) {
        try { localStorage.setItem(am.AESTHETIC_MIG_KEY, '1'); } catch { /* fără stocare */ }
        if (await am.migrateAesthetic().catch(() => 0) > 0) await useStore.getState().rescorePhotos().catch(() => undefined);
      }
      // O dată, după 23 dec.: pozele cu fețe clare tăiate la 45 de părerea CLIP („mișcată”) se renotează
      // cu regula nouă (fețele măsurate clare bat CLIP-ul). Doar deciziile AI-ului; ale omului rămân.
      // 3.8 (rescore38): și scara nouă a notelor de peste 85, cu ochii închiși plafonați.
      // 4.0 (rescore40): plânsul nu mai e nici cusur, nici „93”; mișcarea scurtă pe față se vede.
      let blurAgain = false;
      try { blurAgain = localStorage.getItem(RESCORE_40_KEY) !== '1'; } catch { /* fără stocare */ }
      if (blurAgain && useStore.getState().photos.length > 0 && !useStore.getState().progress && !useLx.getState().reader) {
        try { localStorage.setItem(RESCORE_40_KEY, '1'); } catch { /* fără stocare */ }
        // Și seriile vechi, judecate cu ce vede CLIP: scene diferite legate la prima citire se desfac.
        await (await import('./seriesCheck')).checkSeriesByClip().catch(() => 0);
        await useStore.getState().rescorePhotos().catch(() => undefined);
      }
      await m.holdUntilLearned(); await m.protectNamedPeople(); await m.keepBestOfDays();
      // Gustul învățat din alegerile omului (model pe amprenta CLIP), la pornire.
      await (await import('./tasteApply')).trainAndApplyTaste();
    }).catch(() => 0);
    // ...și după fiecare sesiune de alegeri: omul tocmai a dat exemple noi.
    const stopTaste = useLx.subscribe((s, prev) => {
      if (prev.sortIds && !s.sortIds) void import('./tasteApply').then(m => m.trainAndApplyTaste());
    });

    // „Oprește” din notificarea de progres: oprește importul și cititorul galeriei.
    let stopCancel: (() => void) | undefined;
    void onBackgroundCancel(() => {
      stopGalleryReader();
      useStore.getState().cancelImport();
      void stopBackgroundAnalysis();
    }).then(fn => { stopCancel = fn; });
    // Ce ștergi din Galeria telefonului dispare și de aici (la pornire și la fiecare întoarcere).
    let stopSync: (() => void) | undefined;
    void import('./gallerySync').then(m => { stopSync = m.watchGalleryDeletions(); });
    let stopShown: (() => void) | undefined;
    void onNativeShown(hidden => { document.documentElement.classList.toggle('cp-offscreen', hidden); }).then(fn => { stopShown = fn; });
    // Revenirea se vede imediat: semnalul nativ poate întârzia cât firul paginii e ocupat cu
    // analiza (raportat: ecranul de lucru stătea fără animație o clipă la intrare).
    const onScreen = () => document.documentElement.classList.remove('cp-offscreen');
    window.addEventListener('focus', onScreen);
    window.addEventListener('pageshow', onScreen);
    document.addEventListener('pointerdown', onScreen, { capture: true, passive: true });

    const timer = window.setTimeout(() => { void offerUpdate(); }, 8000);
    return () => { stop?.(); stopCancel?.(); stopShown?.(); stopSync?.(); stopTaste(); window.removeEventListener('focus', onScreen); window.removeEventListener('pageshow', onScreen); document.removeEventListener('pointerdown', onScreen, { capture: true }); unsub(); window.clearTimeout(timer); };
  }, [booted, runImport]);
}
