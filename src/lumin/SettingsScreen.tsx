import { fixCountsLine } from './notSoFix';
import { playUrl } from './shareCards';
import { jankSummary } from '../core/jankLog';
import { Icon } from './icons';
import { readTextScale, setTextScale, TEXT_SCALES, type TextScale } from './textSize';
import { usePacedPhotos } from './useLxPhotos';
import { DEV_UNLIMITED_KEY, devUnlimited, devUnlimitedAvailable } from '../core/entitlement';
import { Capacitor } from '@capacitor/core';
import { OFFERED_LOCALES, intlTag } from '../i18n';
import { Share } from '@capacitor/share';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { buildErrorReport } from '../core/errorLog';
import { countLessons } from './trainingGate';
import { cloudEnabled } from './cloud';
import { readerStopped } from './galleryReader';
import { PrivatePhotosRow } from './PrivatePhotos';
import { BestCopyRow } from './BestCopy';
import { FaceEvalCard } from './FaceEvalCard';
import { AutoArchiveRow } from './ArchiveView';
import { AutonomyPicker } from './TwinParts';
import { useStore } from '../state/store';
import type { CullingStrictness } from '../core/scoreThresholds';
import type { Theme } from '../state/theme';
import { PALETTES, applyPalette, phonePaletteAvailable, readStoredPalette, type Palette } from '../state/palette';
import { haptic, hapticsOn, hdrViewOn, setHapticsOn, setHdrViewOn } from '../core/device';
import { checkNotificationAccess, type NotificationAccess, requestNotificationAccess, isNativeNotificationsAvailable } from '../core/nativeNotifications';
import { eveningOff, eveningTexts, scheduleDailyDigest, setEveningOff } from '../core/todayDigest';
import { useLx } from './lxStore';
import { refreshModels, useModelsState } from './aiModels';
import { downloadAllEngines, enginesFor, downloadEngine, engineReady, refreshEngines, useEngines } from './engines';
import { useTr } from './context';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { readAutonomy } from './twin';
import './v38-galerie.css';
import './v40-cauta.css';
import { LicensesSheet } from './LicensesSheet';
import { readFreeCleanupStatus } from './freeCleanupStatus';
import { openBatterySettings, readBatteryRestriction, type BatteryRestriction } from '../core/backgroundAnalysis';
import { autoBackupAvailable, autoBackupOn, lastAutoBackupAt, readAutoBackupFile, setAutoBackup } from './autoBackup';
import { canMakePhoneAlbums, organizeKeptByMonth, organizeKeptByPeople, peopleAlbumsAuto, setPeopleAlbumsAuto, syncPeopleAlbums } from './phoneAlbums';
import { funnelReport, readFunnel, readPaywallLog } from './paywallMoment';
import { openAppSettings, permisiuniRelevante, readAppPermissions, requestMissingPermissions, toatePermisiunileDate, type StarePermisiuni } from '../core/appPermissions';

const STRICTNESS: CullingStrictness[] = ['lax', 'balanced', 'strict'];
const THEMES: Theme[] = ['dark', 'light', 'auto'];

/**
 * Numele limbii în limba ei („Română”, „Deutsch”), cum o recunoaște cine o vorbește;
 * „DE” sau „ES” nu spun nimic unui om care n-a văzut coduri de limbă. Fără Intl: codul.
 */
function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    if (name && name !== code) return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch { /* motor fără Intl.DisplayNames */ }
  return code.toUpperCase();
}

/**
 * lumin/SettingsScreen.tsx
 * „Setări”, pe înțelesul omului: Ce fac singur → Pozele tale → Aspect → Pro → Ajutor → Avansat. Fiecare
 * rând spune ce se întâmplă; permisiunile și bateria apar sus doar când e ceva de reparat. Rânduri de cel puțin 56 px; o alegere cu mai multe variante stă pe un rând cu
 * valoarea de acum și se deschide la atingere. Ce se caută rar e sub „Avansat”; nimic nu a dispărut.
 */
export function SettingsScreen() {
  const tr = useTr();
  const [licOpen, setLicOpen] = useState(false);
  // „Avansat”: pliat implicit (ocupă mult loc); ținut minte, cu cheia fostei „Date și unelte”.
  const [dataOpen, setDataOpen] = useState(() => { try { return localStorage.getItem('lx.settings.dataOpen') === '1'; } catch { return false; } });
  const toggleData = () => setDataOpen(o => { try { localStorage.setItem('lx.settings.dataOpen', o ? '0' : '1'); } catch { /* fără */ } return !o; });
  const strictness = useStore(s => s.cullingStrictness);
  const setStrictness = useStore(s => s.setCullingStrictness);
  const locale = useStore(s => s.locale);
  const setLocale = useStore(s => s.setLocale);
  const theme = useStore(s => s.theme);
  const setTheme = useStore(s => s.setTheme);
  const premium = useStore(s => s.premium);
  const setPremiumOpen = useStore(s => s.setPremiumOpen);
  // Starea curățeniei gratuite a lunii, citită o dată la deschiderea ecranului
  // (rândul de sub cardul Pro; pentru abonați poarta gratuită nu se aplică).
  const [freeCleanup] = useState(() => readFreeCleanupStatus());
  const clearAll = useStore(s => s.clearAll);
  const askConfirm = useStore(s => s.askConfirm);
  const photos = usePacedPhotos();
  const exportBackup = useStore(s => s.exportBackup);
  // Câte un rând deschis: ecranul rămâne scurt și știi unde ești.
  const [open, setOpen] = useState<string | null>(null);
  const fold = (id: string) => ({ open: open === id, onToggle: () => setOpen(o => (o === id ? null : id)) });
  const setTab = useLx(s => s.setTab);

  const clear = async () => {
    if (!await askConfirm(tr('lx.settings.clearConfirm', { count: photos.length }), { confirmLabel: tr('lx.settings.clear'), danger: true })) return;
    await clearAll();
    setTab('today');
  };

  return (
    <div className="lx-screen lx-settings">
      <header className="lx-head">
        <button className="lx-icon-btn" onClick={() => { const { prevTab } = useLx.getState(); setTab(prevTab === 'settings' ? 'today' : prevTab); }} aria-label={tr('lx.back')}>‹</button>
        <h1 className="lx-title v40-set-title">{tr('lx.settings.title')}</h1>
        <span />
      </header>
      <section className="lx-group">
        <h2>{tr('v40.set.ai')}</h2>
        <div className="v38-rows">
          <FoldRow {...fold('autonomy')} title={tr('lx.twin.autonomy')} value={tr(`v40.set.auto.${readAutonomy()}`)}>
            <AutonomyPicker />
          </FoldRow>
          <FoldRow {...fold('strict')} title={tr('lx.settings.ai')} value={tr(`v40.set.strict.${strictness}`)}>
            <div className="lx-seg" role="radiogroup" aria-label={tr('fr.strict.title')}>
              {STRICTNESS.map(v => (
                <button key={v} role="radio" aria-checked={strictness === v} className={strictness === v ? 'on' : ''} onClick={() => void setStrictness(v)}>
                  {tr(`fr.strict.${v}`)}
                </button>
              ))}
            </div>
            <p className="lx-hint lx-group-hint">{tr(`fr.strict.${strictness}.sub`)}</p>
            {/* Ce înseamnă concret, pentru toate trei (cerut: „oferă mai multe detalii”). */}
            <p className="lx-hint lx-group-hint">{tr('fr.strict.note')}</p>
          </FoldRow>
          {isNativeNotificationsAvailable() && (
            <EveningRow />
          )}
          <PermissionsRow show="broken" />
          <BackgroundWork show="broken" />
        </div>
        {/* Spus o dată, pentru toate: „hotărăște singur” sună a ștergere fără întrebare. */}
        <p className="lx-safe-note"><span aria-hidden="true"><Icon name="lock" size={14} /></span><span>{tr('v40.set.safe')}</span></p>
      </section>

      <section className="lx-group">
        <h2>{tr('v40.set.photos')}</h2>
        <div className="v38-rows">
          <PrivatePhotosRow />
          <BestCopyRow />
          <AutoBackupRow />
        </div>
        <p className="lx-safe-note"><span aria-hidden="true"><Icon name="lock" size={14} /></span><span>{tr('v40.set.private')}</span></p>
      </section>

      <section className="lx-group">
        <h2>{tr('lx.settings.look')}</h2>
        <div className="v38-rows">
          <TextSizeRow {...fold('text')} />
          <FoldRow {...fold('lang')} title={tr('lx.settings.language')} value={languageName(locale)}>
            <div className="lx-seg small lx-seg-grid lx-seg-lang" role="radiogroup" aria-label={tr('lx.settings.language')}>
              {OFFERED_LOCALES.map(l => (
                <button key={l} role="radio" aria-checked={locale === l} lang={l} className={locale === l ? 'on' : ''} onClick={() => setLocale(l)}>{languageName(l)}</button>
              ))}
            </div>
          </FoldRow>
          <FoldRow {...fold('theme')} title={tr('lx.settings.theme')} value={tr(`lx.settings.theme.${theme}`)}>
            <div className="lx-seg small" role="radiogroup" aria-label={tr('lx.settings.theme')}>
              {THEMES.map(v => (
                <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? 'on' : ''} onClick={() => setTheme(v)}>{tr(`lx.settings.theme.${v}`)}</button>
              ))}
            </div>
          </FoldRow>
        </div>
      </section>

      <section className="lx-group">
        <h2>{tr('lx.settings.pro')}</h2>
        <div className="v38-rows">
          <button className="lx-row button v38-pro-row" onClick={() => setPremiumOpen(true)}>
            <span><b>{tr(premium ? 'lx.settings.proActive' : 'v38.gal.set.proSee')}</b><small>{tr('lx.settings.proSub')}</small></span>
            <span className="lx-pro-badge">PRO</span>
          </button>
        </div>
        {/* Starea gratuită, spusă pe față lângă abonament: omul vede ce mai are
            gratuit luna asta și când se reface, fără să ajungă întâi la poartă. */}
        {!premium && (
          <p className="lx-hint lx-group-hint">
            {freeCleanup.state === 'used'
              ? tr('lx.settings.freeCleanupUsed', { date: freeCleanup.refreshOn.toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' }) })
              : tr('lx.settings.freeCleanupAvailable')}
          </p>
        )}
      </section>

      {/* Ajutorul, mereu în același loc: turul, raportul de probleme, licențele. */}
      <section className="lx-group">
        <h2>{tr('lx.settings.help')}</h2>
        <div className="v38-rows">
          <button className="lx-row button" onClick={() => useLx.getState().setTourOpen(true)}>
            <span><b>{tr('lx.tour.open')}</b><small>{tr('lx.tour.openSub')}</small></span>
            <span className="lx-chev" aria-hidden="true">›</span>
          </button>
          <button className="lx-row button" onClick={() => void sendReport()}>
            <span><b>{tr('lx.report.title')}</b><small>{tr('v40.set.report')}</small></span>
            <span className="lx-chev" aria-hidden="true">›</span>
          </button>
          <button className="lx-row button" onClick={() => void recommend(tr('lx.recommend.text'), tr('lx.recommend.copied'))}>
            <span><b>{tr('lx.recommend.title')}</b><small>{tr('lx.recommend.sub')}</small></span>
            <span className="lx-chev" aria-hidden="true">›</span>
          </button>
        </div>
      </section>

      <section className="lx-group v38-advanced">
        <button className="lx-fold-head lx-fold-card" onClick={() => toggleData()} aria-expanded={dataOpen}>
          <span><h2>{tr('v38.gal.set.advanced')}</h2><small className="lx-fold-hint">{tr('v40.set.advanced')}</small></span>
          <i aria-hidden="true">›</i>
        </button>
        {dataOpen && (
          <>
            <div className="v38-rows">
              {canMakePhoneAlbums() && (
                <button className="lx-row button" onClick={() => void organizeKeptByMonth()}>
                  <span><b>{tr('lx.phone.organize')}</b><small>{tr('lx.phone.organizeSub')}</small></span>
                  <span className="lx-chev" aria-hidden="true">›</span>
                </button>
              )}
              {canMakePhoneAlbums() && (
                <button className="lx-row button" onClick={() => void organizeKeptByPeople()}>
                  <span><b>{tr('lx.phone.organizePeople')}</b><small>{tr('lx.phone.organizePeopleSub')}</small></span>
                  <span className="lx-chev" aria-hidden="true">›</span>
                </button>
              )}
              {canMakePhoneAlbums() && <PeopleAlbumsAutoRow />}
              <AutoArchiveRow />
              <FoldRow {...fold('palette')} title={tr('lx.palette.title')} value={tr(`lx.palette.${readStoredPalette()}`)}><PaletteRow /></FoldRow>
              <HapticsRow />
              <HdrRow />
              <PermissionsRow show="fine" />
              <BackgroundWork show="fine" />
              <AutoBackupRestoreRow />
              <button className="lx-row button" onClick={() => void exportBackup()}>
                <span><b>{tr('lx.settings.backup')}</b><small>{tr('lx.settings.backupSub')}</small></span>
                <span className="lx-chev" aria-hidden="true">›</span>
              </button>
              <RestoreFileRow />
              <button className="lx-row button" onClick={() => setLicOpen(true)}>
                <span><b>{tr('lx.lic.title')}</b><small>{tr('lx.lic.sub')}</small></span>
                <span className="lx-chev" aria-hidden="true">›</span>
              </button>
              {/* Opțional, la alegerea omului: cifrele anonime ale ofertei (afișări, probe, cumpărări pe
                  săptămână), ca proprietarul să vadă ce merge. Nimic nu pleacă singur. */}
              {readFunnel().length > 0 && (
                <button className="lx-row button" onClick={() => void sendFunnel()}>
                  <span><b>{tr('lx.funnel.title')}</b><small>{tr('lx.funnel.sub')}</small></span>
                  <span className="lx-chev" aria-hidden="true">›</span>
                </button>
              )}
              {devUnlimitedAvailable && <DevUnlimitedRow />}
              <button className="lx-row button danger" onClick={() => void clear()} disabled={photos.length === 0}>
                <span><b>{tr('lx.settings.clear')}</b><small>{tr('v40.set.clear')}</small></span>
              </button>
            </div>
            <AiModelsSection />
          </>
        )}
      </section>
      {licOpen && <LicensesSheet onClose={() => setLicOpen(false)} />}
      {devUnlimitedAvailable && <PaywallDiag />}
      {/* Evaluarea fețelor din corecturile omului (val 4): tot în Diagnostic, aceeași
          poartă ca PaywallDiag — date locale, nu pleacă nicăieri. */}
      {devUnlimitedAvailable && <FaceEvalCard />}

      <p className="lx-foot">{tr('lx.settings.privacy')}<br />Cherrypic · {__APP_VERSION__} · {__BUILD_ID__}</p>
    </div>
  );
}

function PaywallDiag() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const rows = readPaywallLog();
  return (
    <section className="lx-group">
      <h2>{tr('lx.diag.title')}</h2>
      {rows.length === 0 ? <p className="lx-hint">{tr('lx.diag.empty')}</p> : (
        <ul className="lx-notes">
          {rows.slice(0, 8).map(r => (
            <li key={`${r.at}-${r.event}`}>{tr('lx.diag.line', {
              when: new Date(r.at).toLocaleString(locale === 'ro' ? 'ro-RO' : 'en-GB'),
              event: r.event,
              source: r.source
            })}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Cifrele anonime ale ofertei, prin foaia de trimitere (omul alege dacă și cui). */
async function sendFunnel(): Promise<void> {
  const text = funnelReport(`${__APP_VERSION__} · ${__BUILD_ID__}`);
  const name = `cherrypic-oferta-${new Date().toISOString().slice(0, 10)}.csv`;
  try {
    if (Capacitor.isNativePlatform()) {
      const written = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ files: [written.uri], title: name, text: 'Cherrypic — cifre anonime ale ofertei' });
    } else {
      const a = document.createElement('a');
      const href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
      a.href = href;
      a.download = name;
      a.click();
      // Eliberat după descărcare (Muse val 11, K2-5): altfel blob-ul rămânea viu până la reîncărcare.
      setTimeout(() => URL.revokeObjectURL(href), 30_000);
    }
  } catch { /* închisă de om */ }
}

/** „Trimite un raport”: fișier text cu versiunea și ultimele erori, prin foaia de trimitere. */
async function sendReport(): Promise<void> {
  const s = useStore.getState();
  const text = buildErrorReport({
    versiune: __APP_VERSION__,
    build: __BUILD_ID__,
    poze: s.photos.length,
    persoane: s.persons.length,
    limba: s.locale,
    memorie: String((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? '?'),
    lectii: await countLessons(),
    nesortate: s.photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')).length,
    nu_azi: s.photos.filter(p => p.status === 'rejected').length,
    fete_numite: s.photos.filter(p => p.personNames.length > 0).length,
    cloud: cloudEnabled() ? 'pornit' : 'oprit',
    corectii_ai: fixCountsLine(),
    citire_oprita: readerStopped() ? 'da' : 'nu',
    blocaje: jankSummary()
  });
  const name = `cherrypic-raport-${new Date().toISOString().slice(0, 10)}.txt`;
  try {
    if (Capacitor.isNativePlatform()) {
      const written = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ files: [written.uri], title: name, text: 'Cherrypic — raport de probleme' });
    } else {
      const a = document.createElement('a');
      const href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      a.href = href;
      a.download = name;
      a.click();
      // Eliberat după descărcare (Muse val 11, K2-5): altfel blob-ul rămânea viu până la reîncărcare.
      setTimeout(() => URL.revokeObjectURL(href), 30_000);
    }
  } catch { /* închisă de om */ }
}

/** „Recomandă unui prieten”: foaia de trimitere a telefonului, cu linkul din Play. */
const PLAY_URL = playUrl('recomanda');
async function recommend(text: string, copied: string): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) await Share.share({ text: `${text}\n${PLAY_URL}` });
    else if (navigator.share) await navigator.share({ text, url: PLAY_URL });
    // Fără foaia de trimitere (browser pe calculator): linkul în clipboard, cu mesaj; înainte nu se întâmpla nimic.
    else { await navigator.clipboard?.writeText(`${text}\n${PLAY_URL}`); useStore.getState().setNotice(copied); }
  } catch { /* închisă de om */ }
}

/**
 * „Copie automată”: o dată pe săptămână, ce a învățat Cherrypic ajunge în copia
 * de rezervă Google a telefonului (vezi autoBackup.ts). Pornită cu acord.
 */
/** Culorile: Cherrypic (cireașa din iconiță), Aurora (vechiul cyan→violet) sau ale telefonului. */
function PaletteRow() {
  const tr = useTr();
  const [palette, setPalette] = useState<Palette>(readStoredPalette);
  const [phone, setPhone] = useState(false);
  useEffect(() => { void phonePaletteAvailable().then(setPhone); }, []);
  const choose = (p: Palette) => { setPalette(p); applyPalette(p); haptic('tick'); };
  return (
    <div className="lx-palettes" role="radiogroup" aria-label={tr('lx.palette.title')}>
      {PALETTES.filter(p => p !== 'phone' || phone).map(p => (
        <button key={p} role="radio" aria-checked={palette === p} className={palette === p ? 'lx-palette on' : 'lx-palette'} onClick={() => choose(p)}>
          <span className={`lx-palette-dot ${p}`} aria-hidden="true" />
          <b>{tr(`lx.palette.${p}`)}</b>
        </button>
      ))}
    </div>
  );
}

/** Un rând cu valoarea de acum; la atingere se deschid variantele, chiar sub el. */
function FoldRow({ title, value, open, onToggle, children }: { title: string; value: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div className={open ? 'v38-fold open' : 'v38-fold'}>
      <button type="button" className="lx-row button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle}>
        <span><b>{title}</b>{!open && <small className="v38-value">{value}</small>}</span>
        <span className="lx-chev" aria-hidden="true">›</span>
      </button>
      {open && <div id={id} className="v38-fold-body">{children}</div>}
    </div>
  );
}

function TextSizeRow({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const tr = useTr();
  const [scale, setScale] = useState<TextScale>(readTextScale);
  const pick = (v: TextScale) => { setTextScale(v); setScale(v); };
  return (
    <FoldRow open={open} onToggle={onToggle} title={tr('lx.textSize.title')} value={tr(`lx.textSize.s${TEXT_SCALES.indexOf(scale) + 1}`)}>
      {/* Trei butoane late, cu numele mărimii sub „A” (înainte: trei „A” de 30 px, fără nume). */}
      <div className="lx-seg small lx-textsize" role="radiogroup" aria-label={tr('lx.textSize.title')}>
        {TEXT_SCALES.map((v, i) => (
          <button key={v} role="radio" aria-checked={scale === v} className={scale === v ? 'on' : ''} onClick={() => pick(v)}>
            <span aria-hidden="true" style={{ fontSize: `${Math.round(15 * v)}px` }}>A</span>
            <small>{tr(`lx.textSize.s${i + 1}`)}</small>
          </button>
        ))}
      </div>
      <p className="lx-hint lx-group-hint">{tr('lx.textSize.sub')}</p>
    </FoldRow>
  );
}

function HdrRow() {
  const tr = useTr();
  const [on, setOn] = useState(hdrViewOn);
  const toggle = () => { setHdrViewOn(!on); setOn(!on); };
  return (
    <button className="lx-row button" role="switch" aria-checked={on} onClick={toggle}>
      <span><b>{tr('lx.hdr.title')}</b><small>{tr('lx.hdr.sub')}</small></span>
      <span className={on ? 'lx-pill ok' : 'lx-pill'}>{tr(on ? 'lx.switch.on' : 'lx.switch.off')}</span>
    </button>
  );
}

function HapticsRow() {
  const tr = useTr();
  const [on, setOn] = useState(hapticsOn);
  const toggle = () => { setHapticsOn(!on); setOn(!on); if (!on) haptic('confirm'); };
  return (
    <button className="lx-row button" role="switch" aria-checked={on} onClick={toggle}>
      <span><b>{tr('lx.haptics.title')}</b><small>{tr('lx.haptics.sub')}</small></span>
      <span className={on ? 'lx-pill ok' : 'lx-pill'}>{tr(on ? 'lx.switch.on' : 'lx.switch.off')}</span>
    </button>
  );
}

/** Doar în APK-ul de test: fără limite și cu tot ce e Premium, cât se lucrează la aplicație. */
function DevUnlimitedRow() {
  const tr = useTr();
  const [on, setOn] = useState(devUnlimited);
  const toggle = () => {
    try { if (on) localStorage.removeItem(DEV_UNLIMITED_KEY); else localStorage.setItem(DEV_UNLIMITED_KEY, '1'); } catch { /* fără stocare */ }
    setOn(!on);
    useStore.getState().syncEntitlement();
  };
  return (
    <button className="lx-row button" role="switch" aria-checked={on} onClick={toggle}>
      <span><b>{tr('lx.dev.unlimited')}</b><small>{tr('lx.dev.unlimitedSub')}</small></span>
      <span className={on ? 'lx-pill ok' : 'lx-pill'}>{tr(on ? 'lx.switch.on' : 'lx.switch.off')}</span>
    </button>
  );
}

/** „Ține albumele pe oameni la zi”: comutator; pornit, copiază acum ce lipsește. */
function PeopleAlbumsAutoRow() {
  const tr = useTr();
  const [on, setOn] = useState(peopleAlbumsAuto);
  const toggle = () => { setPeopleAlbumsAuto(!on); setOn(!on); if (!on) void syncPeopleAlbums(); };
  return (
    <button className="lx-row button" role="switch" aria-checked={on} onClick={toggle}>
      <span><b>{tr('lx.phone.peopleAuto')}</b><small>{tr('lx.phone.peopleAutoSub')}</small></span>
      <span className={on ? 'lx-pill ok' : 'lx-pill'}>{tr(on ? 'lx.switch.on' : 'lx.switch.off')}</span>
    </button>
  );
}

/** Drumul înapoi al copiei de mai sus: se putea salva „pentru un telefon nou”, dar niciun ecran nu o putea citi. */
function RestoreFileRow() {
  const tr = useTr();
  const askConfirm = useStore(s => s.askConfirm);
  const input = useRef<HTMLInputElement>(null);
  const picked = async (file?: File) => {
    if (input.current) input.current.value = '';
    if (!file || !(await askConfirm(tr('v40.test.restore.ask'), { confirmLabel: tr('lx.autoBackup.restoreGo') }))) return;
    await useStore.getState().importBackupFile(file);
  };
  return (
    <button className="lx-row button" onClick={() => input.current?.click()}>
      <span><b>{tr('v40.test.restore')}</b><small>{tr('v40.test.restore.sub')}</small></span>
      <span className="lx-chev" aria-hidden="true">›</span>
      <input ref={input} type="file" accept="application/json,.json" hidden data-restore onClick={e => e.stopPropagation()} onChange={e => void picked(e.target.files?.[0])} />
    </button>
  );
}

/** Anunțul de seară: spune dacă vine sau nu, și se poate opri. Înainte rândul nu făcea nimic după ce dădeai voia. */
function EveningRow() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [off, setOff] = useState(eveningOff);
  const [access, setAccess] = useState<NotificationAccess | null>(null);
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') void checkNotificationAccess().then(setAccess).catch(() => undefined); };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  const on = !off && access === 'granted';
  const toggle = async () => {
    if (on) { await setEveningOff(true); setOff(true); return; }
    const now = access === 'granted' ? access : await requestNotificationAccess();
    setAccess(now);
    if (now === 'blocked') { void openAppSettings(); return; }
    await setEveningOff(false); setOff(false);
    if (now === 'granted') await scheduleDailyDigest(eveningTexts(locale));
  };
  return (
    <button className="lx-row button" role="switch" aria-checked={on} onClick={() => void toggle()}>
      <span><b>{tr('v40.set.evening')}</b><small>{tr(on ? 'v40.set.evening.sub' : access === 'blocked' ? 'v40.test.evening.denied' : 'v40.test.evening.off')}</small></span>
      <span className={on ? 'lx-pill ok' : 'lx-pill'}>{tr(on ? 'lx.switch.on' : 'lx.switch.off')}</span>
    </button>
  );
}

function AutoBackupRow() {
  const tr = useTr();
  const askConfirm = useStore(s => s.askConfirm);
  const [on, setOn] = useState(autoBackupOn);
  if (!autoBackupAvailable()) return null;
  const last = lastAutoBackupAt();
  const toggle = async () => {
    if (!on && !(await askConfirm(tr('lx.autoBackup.askBody'), { confirmLabel: tr('lx.autoBackup.turnOn') }))) return;
    await setAutoBackup(!on);
    setOn(!on);
  };
  return (
    <button className="lx-row button" role="switch" aria-checked={on} onClick={() => void toggle()}>
      <span>
        <b>{tr('lx.autoBackup.title')}</b>
        <small>{on && last ? tr('lx.autoBackup.last', { date: new Date(last).toLocaleDateString() }) : tr('v40.set.backup')}</small>
      </span>
      <span className={on ? 'lx-pill ok' : 'lx-pill'}>{tr(on ? 'lx.switch.on' : 'lx.switch.off')}</span>
    </button>
  );
}

/**
 * „Restaurează din copia automată": întrebarea de la pornire se pune o singură
 * dată (vezi restorableBackup), dar copia rămâne pe telefon. Fără rândul ăsta,
 * un refuz din greșeală, o primă restaurare eșuată sau pozele importate abia
 * după întrebare lăsau copia de neatins — deși ea exista. Cu confirmare,
 * pentru că aplicarea scrie peste biblioteca curentă.
 */
function AutoBackupRestoreRow() {
  const tr = useTr();
  const askConfirm = useStore(s => s.askConfirm);
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    let live = true;
    void readAutoBackupFile().then(f => { if (live) setFile(f); });
    return () => { live = false; };
  }, []);
  if (!autoBackupAvailable() || !file) return null;
  const restore = async () => {
    if (!(await askConfirm(tr('lx.autoBackup.restoreRowAsk'), { confirmLabel: tr('lx.autoBackup.restoreGo') }))) return;
    await useStore.getState().importBackupFile(file);
  };
  return (
    <button className="lx-row button" onClick={() => void restore()}>
      <span><b>{tr('lx.autoBackup.restoreRow')}</b><small>{tr('lx.autoBackup.restoreRowSub')}</small></span>
      <span className="lx-chev" aria-hidden="true">›</span>
    </button>
  );
}

/**
 * „Lucru în fundal”: pe multe telefoane (Xiaomi, Huawei, Samsung) economia de
 * baterie oprește analiza când ieși din aplicație — raportat: „uneori rămâne
 * blocat în fundal”, 7 din 46 în notificare. Aici se vede starea și drumul
 * direct spre setarea care o deblochează.
 */
/**
 * Drumul înapoi pentru cine a refuzat sau a sărit permisiunile la instalare (Muse val 2,
 * S2-1). Logica era gata în core/appPermissions.ts, dar niciun ecran n-o folosea.
 */
function PermissionsRow({ show }: { show: 'broken' | 'fine' }) {
  const tr = useTr();
  const setNotice = useStore(st => st.setNotice);
  const [stare, setStare] = useState<StarePermisiuni | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () => { void readAppPermissions().then(s => { if (alive) setStare(s); }); };
    read();
    document.addEventListener('visibilitychange', read);
    return () => { alive = false; document.removeEventListener('visibilitychange', read); };
  }, []);
  if (!stare || !permisiuniRelevante(stare)) return null;
  const ok = toatePermisiunileDate(stare);
  if (ok !== (show === 'fine')) return null;
  const fix = async () => {
    const r = await requestMissingPermissions();
    setStare(r.stare);
    if (!r.complet) {
      setNotice(tr('menu.permissions.openingSettings'));
      await openAppSettings().catch(() => undefined);
    }
  };
  return (
      <button className="lx-row button" onClick={() => { if (!ok) void fix(); }} disabled={ok}>
        <span>
          <b>{tr('menu.permissions')}</b>
          <small>{tr(ok ? 'menu.permissions.allGranted' : stare.galerie === 'limited' ? 'menu.permissions.limitedSub' : 'menu.permissions.title')}</small>
        </span>
        <span className={ok ? 'lx-pill ok' : 'lx-pill warm'}>{ok ? '✓' : '!'}</span>
      </button>
  );
}

function BackgroundWork({ show }: { show: 'broken' | 'fine' }) {
  const tr = useTr();
  const [state, setState] = useState<BatteryRestriction>('unknown');
  useEffect(() => {
    let alive = true;
    const read = () => { void readBatteryRestriction().then(b => { if (alive) setState(b); }); };
    read();
    document.addEventListener('visibilitychange', read);
    return () => { alive = false; document.removeEventListener('visibilitychange', read); };
  }, []);
  if (state === 'unknown' || (state === 'unrestricted') !== (show === 'fine')) return null;
  return (
      <button className="lx-row button" onClick={() => void openBatterySettings()}>
        <span>
          <b>{tr(state === 'unrestricted' ? 'lx.settings.background.ok' : 'lx.settings.background.restricted')}</b>
          <small>{tr(state === 'unrestricted' ? 'lx.settings.background.okSub' : 'lx.settings.background.restrictedSub')}</small>
        </span>
        <span className={state === 'unrestricted' ? 'lx-pill ok' : 'lx-pill warm'}>{state === 'unrestricted' ? '✓' : '!'}</span>
      </button>
  );
}

/** Motoarele AI de pe telefon: ce e descărcat, progresul, și butonul de pornire manuală. */
function AiModelsSection() {
  const tr = useTr();
  const m = useModelsState();
  const askConfirm = useStore(st => st.askConfirm);
  useEffect(() => { void refreshModels(); }, []);
  if (m.phase === 'unsupported') return null;
  const all = m.visionReady && m.textReady;
  const start = async () => {
    // Pe date mobile întrebăm o dată: 224 MB nu se iau fără acordul omului.
    const ok = await askConfirm(tr('lx.models.confirm'), { confirmLabel: tr('lx.models.download') });
    if (!ok) return;
    const mod = await import('./clipBackfill');
    void mod.startClipBackfill(true);
  };
  const pct = Number.isFinite(m.progress) ? Math.round(m.progress * 100) : 0;
  return (
    <section className="lx-group">
      <h2>{tr('lx.models.title')}</h2>
      <div className="lx-row">
        <span>
          <b>{m.phase === 'downloading'
            ? tr(m.what === 'text' ? 'lx.models.dlText' : 'lx.models.dlVision', { pct })
            : m.phase === 'scanning' ? tr('lx.models.scanning', { done: m.scanned, total: m.toScan })
            : all ? tr('lx.models.ready') : tr('lx.models.missing')}</b>
          <small>{m.phase === 'metered' ? tr('lx.models.metered') : m.phase === 'error' ? tr('lx.models.error') : tr('lx.models.sub')}</small>
        </span>
        {all ? <span className="lx-pill ok">✓</span> : null}
      </div>
      {(m.phase === 'downloading' || m.phase === 'scanning') && (
        <div className="lx-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={m.phase === 'scanning' ? Math.round((m.scanned / Math.max(1, m.toScan)) * 100) : pct}>
          <i style={{ width: `${m.phase === 'scanning' ? (m.scanned / Math.max(1, m.toScan)) * 100 : pct}%` }} />
        </div>
      )}
      {!all && m.phase !== 'downloading' && m.phase !== 'scanning' && (
        <button className="lx-btn primary" onClick={() => void start()}>{tr('lx.models.download')}</button>
      )}
      <EnginesList />
    </section>
  );
}

/** Toate motoarele, fiecare cu starea lui, și „Descarcă tot”. */
function EnginesList() {
  const tr = useTr();
  const st = useEngines();
  const askConfirm = useStore(x => x.askConfirm);
  useEffect(() => { void refreshEngines(); }, []);
  const locale = useStore(x => x.locale);
  const [open, setOpen] = useState(false);
  const list = enginesFor(locale);
  const missing = list.filter(e => !engineReady(e, st.have));
  const mb = missing.reduce((a, e) => a + e.mb, 0);
  const go = async () => {
    if (!(await askConfirm(tr('lx.engines.confirm', { mb }), { confirmLabel: tr('lx.models.download') }))) return;
    void downloadAllEngines();
  };
  const ready = list.length - missing.length;
  return (
    <div className="lx-engines">
      {/* Pliat: un rând cu starea (raportat: „ocupă mult spațiu”); se deschide la atingere. */}
      <button className="lx-engines-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span><b>{tr('lx.engines.heading')}</b><small>{st.busy ? `${tr(`lx.engines.${st.busy}`)} · ${Number.isFinite(st.progress) ? Math.round(st.progress * 100) : 0}%` : tr('lx.engines.summary', { ready, total: list.length })}</small></span>
        <i aria-hidden="true">{open ? '▴' : '▾'}</i>
      </button>
      {open && list.map(e => {
        const ok = engineReady(e, st.have);
        const now = st.busy === e.id;
        return (
          <div key={e.id} className="lx-engine-row">
            <span className="lx-engine-name">
              <b>{tr(`lx.engines.${e.id}`)}</b>
              <small>{tr(`lx.engines.${e.id}.sub`)} · {e.mb} MB</small>
            </span>
            {ok || now ? (
              <span className={ok ? 'lx-pill ok' : 'lx-pill warm'}>{ok ? '✓' : `${Number.isFinite(st.progress) ? Math.round(st.progress * 100) : 0}%`}</span>
            ) : (
              <button className="lx-pill lx-pill-btn" onClick={() => void downloadEngine(e.id)}>
                {st.error === e.id ? tr('lx.engines.retry') : tr('lx.engines.get')}
              </button>
            )}
          </div>
        );
      })}
      {/* Cele mari (descrieri, traducere) vin singure pe Wi-Fi: spus pe față, să nu pară o eroare (raportat). */}
      {open && missing.length > 0 && !st.busy && <p className="lx-hint">{tr('lx.engines.wifiLater')}</p>}
      {missing.length > 0 && !st.busy && (
        <button className="lx-btn ghost" onClick={() => void go()}>{tr('lx.engines.all', { mb })}</button>
      )}
      {st.error && <p className="lx-hint">{tr('lx.models.error')}</p>}
    </div>
  );
}
