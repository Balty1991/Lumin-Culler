package com.luminculler.app;

import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import com.luminculler.app.plugins.StageOnePlugin;
import com.luminculler.app.plugins.TranslatePlugin;
import com.luminculler.app.plugins.ImageAnalysisPlugin;
import com.luminculler.app.plugins.FaceEmbedPlugin;
import com.luminculler.app.plugins.ClipPlugin;
import com.luminculler.app.plugins.PortraitPlugin;
import com.luminculler.app.plugins.FlorencePlugin;
import com.luminculler.app.plugins.EmotionPlugin;
import com.luminculler.app.plugins.RifePlugin;
import com.luminculler.app.plugins.SharpImagePlugin;
import com.luminculler.app.plugins.ImageLabelingPlugin;
import com.luminculler.app.plugins.ObjectDetectionPlugin;
import com.luminculler.app.plugins.FaceMeshPlugin;
import com.luminculler.app.plugins.TextRecognitionPlugin;
import com.luminculler.app.plugins.PoseDetectionPlugin;
import com.luminculler.app.plugins.DiagnosticsPlugin;
import com.luminculler.app.plugins.HeicDecoderPlugin;
import com.luminculler.app.plugins.ImageDescriptionPlugin;
import com.luminculler.app.plugins.ImageEmbedderPlugin;
import com.luminculler.app.plugins.FolderExportPlugin;
import com.luminculler.app.plugins.MediaLibraryPlugin;
import com.luminculler.app.plugins.NotificationsPlugin;
import com.luminculler.app.plugins.BillingPlugin;
import com.luminculler.app.plugins.ThermalPlugin;
import com.luminculler.app.plugins.BackgroundAnalysisPlugin;
import com.luminculler.app.plugins.InAppReviewPlugin;
import com.luminculler.app.plugins.DevicePlugin;

public class MainActivity extends BridgeActivity {

    /**
     * Pornirea fără ecrane intermediare (raportat cu înregistrare: cireașa, apoi negru, apoi
     * un ecran gol, abia apoi „Azi”). Cireașa sistemului rămâne pe ecran până când pagina
     * spune că „Azi” e desenat (DevicePlugin.appReady), cel mult 3 secunde.
     */
    private static volatile boolean webReady = false;
    private static final long SPLASH_MAX_MS = 3000;

    public static void markWebReady() { webReady = true; }

    /**
     * Fundalul de pornire urmează tema aleasă în aplicație, nu pe a telefonului: ținut minte pentru data viitoare.
     * Android 12+ păstrează singur tema splash-ului; culoarea de sub WebView o citim la onCreate.
     */
    public static void applyLaunchTheme(android.app.Activity activity, boolean light) {
        activity.getSharedPreferences("lumin-webview", MODE_PRIVATE).edit().putBoolean("paper", light).apply();
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
            activity.getSplashScreen().setSplashScreenTheme(light ? R.style.AppTheme_NoActionBarLaunch_Paper : R.style.AppTheme_NoActionBarLaunch);
        }
    }

    /**
     * Cererea explicita din cerintele de calitate Google Play (praguri de
     * memorie, februarie 2027): aplicatia trebuie sa raspunda la onTrimMemory
     * eliberand memoria tinuta, iar esantionarea se face LA SCURT TIMP dupa o
     * schimbare de stare — deci nu e loc de asteptat.
     *
     * ATENTIE, si de-aia arata mai sarac decat era: AICI NU SE MAI INCHID
     * MODELELE NATIVE.
     *
     * Le inchideam, prin ModelRegistry.releaseAll(). Contorul de folosire din
     * ReleasableModel trebuia sa sara peste un model aflat in lucru, dar avea o
     * cursa reala: release() citea contorul pe zero in afara oricarui lacat, iar
     * intre citire si inchidere incapea un beginUse() intreg — alt fir isi
     * crestea contorul si primea modelul, iar release() il inchidea dupa aceea.
     * Inchiderea unei resurse native folosite pe alt fir nu e o exceptie de
     * prins, e procesul omorat in tacere. Semnatura se potrivea exact cu ce se
     * vedea: analiza pornea, si aplicatia disparea fara mesaj.
     *
     * CURSA ACEEA NU MAI EXISTA: achizitia (creste contorul + ia modelul) si
     * verificarea din release() se fac acum sub acelasi lacat, deci sunt
     * indivizibile una fata de cealalta — vezi ReleasableModel.
     *
     * Si totusi linia RAMANE scoasa, deliberat. Un primitiv corect prin
     * constructie nu e acelasi lucru cu o schimbare de comportament verificata
     * pe telefon, iar asta e o schimbare care, cand greseste, nu da eroare —
     * omoara procesul. Pragul de memorie Play intra in vigoare abia in
     * februarie 2027; nu se reactiveaza inaintea unei lansari, ci dupa, cu un
     * test pe device (import lung, aplicatia trimisa in fundal la mijloc).
     *
     * Ce mai ramane e cache-ul de bitmap-uri, unde se dau drumul doar
     * referintelor — fara nimic nativ de inchis, fara cursa.
     */
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_UI_HIDDEN) {
            // Pozele decodate din cache pleaca odata cu modelele — ele sunt
            // memoria bitmap propriu-zisa. Vezi releaseBitmapCache: se dau
            // drumul referintelor, NU se recicleaza, fiindca un model poate
            // inca sa tina una.
            com.luminculler.app.plugins.BitmapUtilsKt.releaseBitmapCache();
            // ModelRegistry.releaseAll() NU se cheama de aici. Cursa care a
            // scos-o e reparata (vezi nota de mai sus si ReleasableModel), dar
            // reintoarcerea ei e o schimbare de comportament care, cand
            // greseste, omoara procesul in loc sa dea o eroare — deci se face
            // dupa lansare, cu un test pe device, nu inaintea ei.
            // Si partea de JS: miniaturile si previzualizarile tinute in cache au
            // in spate imagini DECODATE, care se numara la pragul de memorie
            // bitmap. Se anunta aici, nu se asteapta `visibilitychange`, tocmai
            // fiindca momentul asta e cel in care Play masoara.
            // Vezi core/backgroundMemory.ts.
            if (getBridge() != null) {
                getBridge().triggerWindowJSEvent("luminTrimMemory");
            }
        }
    }

    /**
     * Un APK nou trebuie să arate interfața nouă din prima.
     *
     * Raportat după redesign, de două ori: „aplicația arată la fel”. Build-ul
     * web de odinioară înregistra un service worker care punea index-ul și
     * scripturile în cache; în WebView-ul Capacitor el nu-și poate descărca
     * propria versiune nouă (cererile lui nu trec prin serverul local), deci
     * servea la nesfârșit interfața veche, peste orice APK instalat după.
     *
     * La prima pornire după o instalare sau actualizare, înainte ca WebView-ul
     * să pornească, se șterge doar folderul lui de service worker (cu Cache
     * Storage-ul din el). Baza de date cu pozele și deciziile (IndexedDB) și
     * localStorage stau în alte foldere și rămân neatinse.
     */
    private void clearStaleServiceWorker() {
        try {
            long installed = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
            android.content.SharedPreferences prefs = getSharedPreferences("lumin-webview", MODE_PRIVATE);
            if (prefs.getLong("cleanedFor", 0L) == installed) return;
            java.io.File base = new java.io.File(getApplicationInfo().dataDir, "app_webview");
            deleteRecursively(new java.io.File(base, "Default/Service Worker"));
            deleteRecursively(new java.io.File(base, "Service Worker"));
            prefs.edit().putLong("cleanedFor", installed).apply();
        } catch (Exception e) {
            Log.w("LuminCuller", "Nu s-a putut curăța service worker-ul vechi", e);
        }
    }

    private static void deleteRecursively(java.io.File f) {
        if (!f.exists()) return;
        java.io.File[] children = f.listFiles();
        if (children != null) for (java.io.File c : children) deleteRecursively(c);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    /** Procesul paginii a murit, iar WebView-ul acesta nu mai poate arăta nimic. */
    private boolean pageGone = false;
    /** O notificare atinsă (sau poze trimise) cât pagina era moartă: e a paginii noi, nu a celei vechi. */
    private static boolean intentForNewPage = false;

    /**
     * Un WebView al cărui proces a murit nu se mai poate folosi: reload() pe el nu face nimic, iar omul
     * rămânea cu un ecran gol până închidea singur aplicația. Ecranul se face din nou, cu un WebView nou;
     * cel vechi e distrus de Capacitor (Bridge.onDetachedFromWindow). Alegerile sunt deja în baza de date.
     * În fundal, unde pagina moare de obicei din lipsă de memorie, așteptăm întoarcerea omului (onStart).
     */
    private void reopenPage() {
        if (pageGone || isFinishing() || isDestroyed()) return;
        pageGone = true;
        // Citirea galeriei a murit cu pagina: notificarea ei și lacătul de procesor pleacă acum, nu la întoarcere.
        com.getcapacitor.PluginHandle analysis = getBridge().getPlugin("BackgroundAnalysis");
        if (analysis != null && analysis.getInstance() instanceof BackgroundAnalysisPlugin) ((BackgroundAnalysisPlugin) analysis.getInstance()).pageIsGone();
        if (!com.luminculler.app.plugins.RendererRecovery.INSTANCE.mayReopen(android.os.SystemClock.elapsedRealtime())) { finish(); return; }
        if (getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) recreate();
    }

    @Override
    public void onStart() {
        super.onStart();
        if (pageGone && !isFinishing()) recreate();
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        if (!pageGone) { super.onNewIntent(intent); return; }
        setIntent(intent);
        intentForNewPage = true;
        super.onNewIntent(new android.content.Intent());
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        final long splashStart = android.os.SystemClock.uptimeMillis();
        webReady = false;
        androidx.core.splashscreen.SplashScreen.installSplashScreen(this)
            .setKeepOnScreenCondition(() -> !webReady && android.os.SystemClock.uptimeMillis() - splashStart < SPLASH_MAX_MS);
        clearStaleServiceWorker();
        // Android ne-a închis în fundal și omul s-a întors din Recente: intentul vechi vine din nou, iar
        // acțiunea lui („Trimite familiei”) sau pozele trimise atunci se făceau a doua oară. O notificare
        // atinsă acum vine separat, prin onNewIntent.
        final boolean freshIntent = intentForNewPage;
        intentForNewPage = false;
        if (savedInstanceState != null && !freshIntent && getIntent() != null) {
            getIntent().removeExtra("lumin_action");
            String sent = getIntent().getAction();
            if (android.content.Intent.ACTION_SEND.equals(sent) || android.content.Intent.ACTION_SEND_MULTIPLE.equals(sent)) getIntent().setAction(android.content.Intent.ACTION_MAIN);
        }
        // Plugin-urile native LOCALE (nu pachete npm separate, ca @capacitor/filesystem)
        // nu sunt descoperite automat de Capacitor — trebuie inregistrate explicit aici,
        // inainte de super.onCreate(). Vezi plugins/FaceDetectionPlugin.kt / ImageAnalysisPlugin.kt /
        // ImageLabelingPlugin.kt / FaceMeshPlugin.kt / TextRecognitionPlugin.kt /
        // PoseDetectionPlugin.kt / ImageEmbedderPlugin.kt / FolderExportPlugin.kt /
        // MediaLibraryPlugin.kt / NotificationsPlugin.kt / BillingPlugin.kt.
        //
        // ImageClassifier (EfficientNet-Lite0, 17,7 MB) ramane scos: era un port
        // de proba nelegat niciodata de analiza reala (vezi nativeAnalysis.ts),
        // iar modelul lui intra in FIECARE instalare degeaba.
        //
        // Segmentation (separarea omului de fundal) s-a intors o vreme pentru
        // bokeh-ul din editor si a plecat din nou odata cu editorul (3.6.3+):
        // nimic din triere nu-l citea. Modelul lui nu mai intra in APK.
        registerPlugin(StageOnePlugin.class);
        registerPlugin(ImageAnalysisPlugin.class);
        registerPlugin(ImageLabelingPlugin.class);
        registerPlugin(ObjectDetectionPlugin.class);
        registerPlugin(FaceMeshPlugin.class);
        registerPlugin(TextRecognitionPlugin.class);
        registerPlugin(PoseDetectionPlugin.class);
        // Jurnalul de pasi. Se porneste PRIMUL, inainte de orice plugin, ca sa
        // prinda si o cadere survenita in timpul pornirii. Vezi
        // plugins/CrashLog.kt: singurul lucru care supravietuieste unei
        // inchideri fortate e ce a apucat sa ajunga pe disc.
        com.luminculler.app.plugins.CrashLog.INSTANCE.porneste(getApplicationContext());
        registerPlugin(DiagnosticsPlugin.class);
        registerPlugin(HeicDecoderPlugin.class);
        registerPlugin(ImageDescriptionPlugin.class);
        registerPlugin(ImageEmbedderPlugin.class);
        registerPlugin(FaceEmbedPlugin.class);
        registerPlugin(ClipPlugin.class);
        registerPlugin(PortraitPlugin.class);
        registerPlugin(FlorencePlugin.class);
        registerPlugin(EmotionPlugin.class);
        registerPlugin(RifePlugin.class);
        registerPlugin(TranslatePlugin.class);
        registerPlugin(SharpImagePlugin.class);
        registerPlugin(FolderExportPlugin.class);
        registerPlugin(MediaLibraryPlugin.class);
        registerPlugin(NotificationsPlugin.class);
        registerPlugin(BillingPlugin.class);
        // Treapta termica a telefonului (PowerManager). Vezi ThermalPlugin.kt:
        // pana la auditul de dinaintea lansarii, aplicatia impingea la fel de
        // tare si la rece, si la fierbinte.
        registerPlugin(ThermalPlugin.class);
        // Analiza care merge mai departe cu ecranul stins. Vezi
        // plugins/BackgroundAnalysisService.kt: din Android 12 incoace un proces
        // ajuns in cache e inghetat, deci importul se oprea in tacere de indata
        // ce omul incuia telefonul.
        registerPlugin(BackgroundAnalysisPlugin.class);
        // Fereastra oficiala de recenzie Play, ceruta o singura data, dupa primul
        // export reusit. Vezi plugins/InAppReviewPlugin.kt si state/reviewPrompt.ts.
        registerPlugin(InAppReviewPlugin.class);
        // Vibrații, culorile telefonului, dictare, limba aplicației, „Trimite către
        // Cherrypic”, actualizare din aplicație, Ultra HDR — vezi plugins/DevicePlugin.kt.
        registerPlugin(DevicePlugin.class);
        // Doar copia de test din CI (tipul „smoke”, nu ajunge niciodată în magazin): pagina
        // se poate conduce din afară (scripts/smoke-tour.mjs), ca turul ecranelor să apese
        // butoanele ca un om. Build-ul de release rămâne fără depanare.
        if (getResources().getBoolean(R.bool.cp_webview_debug)) android.webkit.WebView.setWebContentsDebuggingEnabled(true);
        super.onCreate(savedInstanceState);
        // Fără clipire albă între cireașă și prima desenare: un WebView nou e alb până la primul cadru.
        {
            int paper = androidx.core.content.ContextCompat.getColor(this,
                getSharedPreferences("lumin-webview", MODE_PRIVATE).getBoolean("paper", false) ? R.color.cp_paper_light : R.color.cp_paper_dark);
            getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(paper));
            WebView first = getBridge() == null ? null : getBridge().getWebView();
            if (first != null) first.setBackgroundColor(paper);
        }
        // Editorul a fost scos (3.6.3+): modelele lui descărcate pe telefon nu mai folosesc
        // nimănui, deci se șterg o dată, pe un fir separat (pot fi ~250 MB).
        new Thread(() -> {
            // modnet_q.onnx: fundalul estompat din editor („Portret”); „Poza vie” folosește doar adâncimea.
            for (String f : new String[] { "migan_fp16.tflite", "lama_fp32.onnx", "realesr_general_x4v3.tflite",
                    "u2netp.tflite", "slimsam_encoder_q.onnx", "slimsam_decoder_q.onnx", "modnet_q.onnx" }) {
                java.io.File file = new java.io.File(getFilesDir(), f);
                if (file.exists()) file.delete();
            }
        }, "cp-old-models").start();
        // Ecran întreg (după super.onCreate, când fereastra are decorul) și pe Android 8–14 (pe 15+ e oricum impus): barele de sistem
        // devin transparente, iar --safe-top/--safe-bottom (mai jos) păstrează
        // conținutul în afara lor.
        // Fără androidx.activity.EdgeToEdge.enable: pe Android 8–14 ea cheamă Window.setStatusBarColor /
        // setNavigationBarColor, depășite din SDK 35, iar Play semnala „formatul fără margini s-ar putea să
        // nu se afișeze pentru toți utilizatorii”. Același rezultat, fără ele: barele transparente vin din
        // temă (styles.xml), conținutul se desenează sub ele, iar iconițele barelor urmează tema sistemului.
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        }
        {
            boolean night = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES;
            androidx.core.view.WindowInsetsControllerCompat bars =
                androidx.core.view.WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            bars.setAppearanceLightStatusBars(!night);
            bars.setAppearanceLightNavigationBars(!night);
        }

        // Analiza galeriei rulează în pagină (JS) și cheamă modelele native. Implicit, când
        // aplicația iese de pe ecran, Android coboară prioritatea procesului de randare al
        // WebView-ului și îl poate îngheța: analiza „nu rula sau rula foarte puțin” cu
        // aplicația în fundal (raportat), deși serviciul cu notificare ținea aplicația vie.
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            WebView rw = getBridge().getWebView();
            // Bara gri de derulare a sistemului se vedea pe marginea ecranelor pline de poze (raportat cu filmare).
            if (rw != null) { rw.setVerticalScrollBarEnabled(false); rw.setHorizontalScrollBarEnabled(false); }
            if (rw != null) rw.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }

        // Fara acest listener, un crash al PROCESULUI DE RANDARE al WebView-ului
        // (ex. un driver GPU care pica la crearea unui context WebGL — vezi
        // comentariile din faceAnalysis.worker.ts despre exact acest tip de device
        // cu WebGL blocklist-uit de Chromium) omoara implicit INTREAGA aplicatie,
        // nu doar pagina — spre deosebire de un tab obisnuit de Chrome, care
        // izoleaza un asemenea crash per tab. Simptom real raportat pe device: la
        // "Se incarca modelele AI" (exact cand ruleaza cascada WebGPU->WebGL->CPU
        // din workerPool.ts), aplicatia iese singura, desi acelasi cod JS ruleaza
        // corect intr-un tab de browser pe acelasi telefon — asta arata ca
        // problema e specifica randarii native WebView, nu logicii JS. Returnand
        // true, aplicatia ramane in viata; pagina o redeschide reopenPage().
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                Log.e("LuminCuller", "WebView render process gone (didCrash=" + detail.didCrash() + ") — redeschid ecranul cu o pagina noua.");
                reopenPage();
                return true;
            }
        });

        publishSafeAreaInsets();
        applyFontScale();
    }

    /**
     * Textul urmează mărimea fontului aleasă în setările telefonului
     * (Accesibilitate → Mărimea fontului): WebView-ul Capacitor pornește fixat
     * la 100%. Plafonat la 130%, ca ecranele să nu se rupă.
     *
     * COORDONAREA cu „Text mare" din aplicație (Setări, trei trepte 1 / 1,15 /
     * 1,3 — vezi lumin/textSize.ts): aceea e un zoom CSS pe <html>, care mărește
     * TOT (așezarea + textul), pe când textZoom-ul de aici mărește doar textul.
     * Cele două se ÎNMULȚESC, necoordonat (măsurat din cod, valul 2):
     *
     *   azi:       fontScale 1,3 × „Foarte mare" 1,3 = text de 1,69×, dar
     *              butoane mărite doar de zoom-ul CSS, 1,3× — textul iese din
     *              butoane exact la oamenii pentru care există setarea.
     *   cu plafon: la fontScale ≥ 1,3, textZoom-ul se coboară astfel încât
     *              produsul total să rămână ≤ 1,45 (vezi coordinatedTextZoom):
     *              1,11 × 1,3 = 1,443×. Textul rămâne mai mare decât îl dă
     *              oricare setare singură (1,3), dar raportul text/buton
     *              scade de la 1,3 la 1,11 — înapoi în paddingul butoanelor.
     *
     * Sub fontScale 1,3 comportamentul e identic cu cel de dinainte, iar la
     * setarea „Normal" (1) nu se schimbă nimic la niciun fontScale.
     *
     * Setarea aplicației se citește din localStorage-ul paginii (cheia
     * cp.textScale, aceeași pe care o scrie textSize.ts). Orice citire eșuată
     * sau valoare de neînțeles lasă zoom-ul necoordonat neatins: coordonarea
     * nu are voie să strice ce merge azi. Recitirea se face la încărcarea
     * paginii și la schimbarea configurației; o schimbare a setării „Text
     * mare" în timpul sesiunii se coordonează la următoarea încărcare a
     * paginii sau la rotire.
     */
    private boolean fontScaleListenerRegistered = false;

    private void applyFontScale() {
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final float fontScale = getResources().getConfiguration().fontScale;
        // Valoarea necoordonată, pusă imediat: prima randare nu așteaptă
        // citirea din pagină, iar dacă citirea pică rămânem pe ea.
        webView.getSettings().setTextZoom(coordinatedTextZoom(fontScale, 1f));
        // Pagina află că textul e mărit din sistem, ca regulile de așezare pentru text mare să se
        // aplice și aici, nu doar la setarea din aplicație (Muse val 11, K4-10).
        publishFontScale(webView, fontScale);
        if (!fontScaleListenerRegistered) {
            fontScaleListenerRegistered = true;
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView wv) {
                    float fs = getResources().getConfiguration().fontScale;
                    MainActivity.this.publishFontScale(wv, fs);
                    MainActivity.this.coordinateWithAppTextScale(wv);
                }
            });
        }
        if (fontScale < 1.3f) return;
        coordinateWithAppTextScale(webView);
    }

    /** Atributul `data-sysfont-large` pe <html> când textul de sistem e mărit (≥ 1,25). */
    private void publishFontScale(final WebView webView, float fontScale) {
        String js = fontScale >= 1.25f
            ? "try{document.documentElement.setAttribute('data-sysfont-large','1')}catch(e){}"
            : "try{document.documentElement.removeAttribute('data-sysfont-large')}catch(e){}";
        webView.evaluateJavascript(js, null);
    }

    /** Recitește setarea „Text mare" din pagină și reaplică zoom-ul coordonat. */
    private void coordinateWithAppTextScale(final WebView webView) {
        final float fontScale = getResources().getConfiguration().fontScale;
        if (fontScale < 1.3f) return;
        webView.evaluateJavascript(
            "try{localStorage.getItem('cp.textScale')||'1'}catch(e){'1'}",
            value -> webView.getSettings().setTextZoom(
                coordinatedTextZoom(fontScale, parseAppTextScale(value))));
    }

    /** Valoarea întoarsă de evaluateJavascript e un șir JSON („\"1.3\""); orice altceva → 1. */
    private static float parseAppTextScale(String jsValue) {
        if (jsValue == null) return 1f;
        try {
            float v = Float.parseFloat(jsValue.replace("\"", "").trim());
            return (v >= 1f && v <= 2f) ? v : 1f;
        } catch (NumberFormatException e) {
            return 1f;
        }
    }

    /**
     * Zoom-ul de text (în procente), după coordonare — funcție pură, fără
     * Android, ca regula să se poată citi și verifica singură. Baza e
     * fontScale-ul sistemului plafonat la [1, 1,3] (comportamentul de azi);
     * la fontScale ≥ 1,3 și o setare a aplicației > 1, baza se plafonează la
     * floor(145 / setare), deci produsul bază × setare rămâne ≤ 1,45.
     * Exemple: (1,3; 1,3) → 111 · (1,3; 1,15) → 126 · (1,3; 1) → 130 ·
     * (1,15; 1,3) → 115 (sub prag, neatins).
     */
    static int coordinatedTextZoom(float fontScale, float appScale) {
        int base = Math.round(Math.max(1f, Math.min(1.3f, fontScale)) * 100);
        if (fontScale < 1.3f || appScale <= 1f) return base;
        int cap = (int) (145f / appScale);
        return Math.min(base, cap);
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyFontScale();
    }

    /**
     * Trece inaltimile REALE ale barelor de sistem catre CSS, ca --safe-top si
     * --safe-bottom.
     *
     * De ce e nevoie, si de ce nu mai ajunge ce era: "manerul lipit de bara de
     * navigare" a fost raportat de trei ori pe telefon real. Reparatia de atunci
     * a fost android:windowOptOutEdgeToEdgeEnforcement, declarata "imposibila
     * structural" — sistemul rezerva el spatiul, deci WebView-ul nu mai putea
     * desena sub bara.
     *
     * Doar ca atributul acela era o portita TEMPORARA din Android 15, si e
     * IGNORAT pentru aplicatiile care tintesc SDK 36 pe Android 16 — iar
     * variables.gradle e la 36. Pe telefoanele cu Android 16, WebView-ul deseneaza
     * din nou sub bare, si problema se intoarce intacta.
     *
     * Ce o face greu de reparat din CSS: WebView-ul Capacitor NU propaga
     * inaltimea barei catre env(safe-area-inset-bottom) — CSS-ul primeste 0 desi
     * bara chiar acopera continutul. De-aia nicio incrementare de padding n-a
     * ajuns vreodata: se adauga spatiu peste o valoare care ramanea zero.
     *
     * Singurul loc care stie adevarul e Android. Il citim de aici si il scriem in
     * exact variabilele pe care foaia de stil le foloseste deja (styles.css:143),
     * deci restul aplicatiei nu se schimba deloc — inclusiv ContextMenu.tsx, care
     * le citea deja din JS. env() ramane valoarea de rezerva, pentru cazul in care
     * ascultatorul nu apuca sa ruleze.
     */
    private void publishSafeAreaInsets() {
        final WebView webView = getBridge().getWebView();
        if (webView == null) return;
        webView.setOnApplyWindowInsetsListener((view, insets) -> {
            final float density = getResources().getDisplayMetrics().density;
            int top;
            int bottom;
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
                // Barele de sistem SI decupajul ecranului (camera in ecran): un
                // element lipit de marginea de sus trebuie sa le ocoleasca pe
                // amandoua, nu doar bara de stare.
                android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = bars.bottom;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
            }
            final int topPx = Math.round(top / density);
            final int bottomPx = Math.round(bottom / density);
            // Tastatura si toata fereastra, in px CSS. Pagina socoteste singura cat din ea e chiar acoperit
            // (src/lumin/keyboard.ts): pe unele telefoane SystemBars micsoreaza WebView-ul, pe altele nu.
            // De la AndroidX: pe API 28-29 tipul ime() nu exista in WindowInsets.
            final int imePx = Math.round(androidx.core.view.WindowInsetsCompat.toWindowInsetsCompat(insets, view)
                .getInsets(androidx.core.view.WindowInsetsCompat.Type.ime()).bottom / density);
            final int windowPx = Math.round(getWindow().getDecorView().getHeight() / density);
            view.post(() -> webView.evaluateJavascript(
                "document.documentElement.style.setProperty('--safe-top','" + topPx + "px');"
              + "document.documentElement.style.setProperty('--safe-bottom','" + bottomPx + "px');"
              + "window.dispatchEvent(new CustomEvent('cp-ime',{detail:{ime:" + imePx + ",windowHeight:" + windowPx + "}}));",
                null));
            return insets;
        });
        // Insets-urile pot sosi INAINTE ca pagina sa fie gata sa le primeasca
        // (listenerul ruleaza la primul layout, evaluateJavascript pe un document
        // gol nu are ce seta). Cererea de mai jos le re-livreaza dupa ce pagina a
        // terminat de incarcat.
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView wv) {
                wv.post(() -> ((View) wv).requestApplyInsets());
            }
        });
    }
}
