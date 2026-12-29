package com.luminculler.app.plugins

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * Selectie de poze care PASTREAZA URI-ul content:// (spre deosebire de
 * <input type="file"> din WebView-ul Capacitor, care preda doar bytes-ii
 * fisierului si arunca URI-ul — vezi discutia din App.tsx/onAddPhotosClick)
 * si mutare ulterioara in Cosul de gunoi prin MediaStore.createTrashRequest()
 * (API 30+), care afiseaza dialogul de confirmare AL SISTEMULUI. Aplicatia nu
 * atinge nimic fara acel acord explicit — nicio permisiune noua declarata in
 * manifest, exact ca la FolderExportPlugin (SAF). Deliberat createTrashRequest(),
 * NU createDeleteRequest() (stergere definitiva) — cerinta directa a
 * utilizatorului: pozele trebuie sa poata fi recuperate din Cosul de gunoi al
 * telefonului daca se razgandeste, nu sterse ireversibil.
 *
 * Limitare cunoscuta, ne-verificata inca pe device real: unii provideri
 * (Photo Picker-ul modern Android, unele aplicatii cloud) pot da URI-uri cu
 * scop limitat, care sa nu fie acceptate direct de createTrashRequest() —
 * de aceea deletePhotos() trateaza orice exceptie ca esec recuperabil
 * (respinge apelul cu un mesaj clar), nu ca un crash.
 *
 * Confirmat pe device real (Xiaomi/HyperOS), prin re-interogarea directa a
 * MediaStore dupa operatie: fisierul CHIAR e marcat corect
 * (IS_TRASHED=true) — dar aplicatia de Galerie proprie a telefonului nu
 * arata in propriul ei ecran "Elemente sterse recent" pozele trecute in cos
 * de o ALTA aplicatie prin acest API standard Android. E o limitare a
 * respectivei aplicatii de Galerie (multe skin-uri de producator au propriul
 * "cos de gunoi", separat de flag-ul oficial Android), nu un bug aici —
 * fisierul ramane recuperabil la nivel de sistem (IS_TRASHED, nu bytes
 * stersi), dar NU garantat vizibil/recuperabil din Galeria implicita a
 * fiecarui telefon. Din acest motiv, textul aratat utilizatorului (vezi
 * batch.deleteRejected.* in i18n) trateaza actiunea ca stergere DEFINITIVA,
 * desi tehnic foloseste API-ul de trash (cel mai sigur disponibil) — mai
 * bine sa promitem mai putin decat sa lasam impresia falsa ca poate fi
 * recuperata sigur dintr-un loc anume.
 */
@CapacitorPlugin(
    name = "MediaLibrary",
    permissions = [
        // Doua aliasuri SEPARATE, nu unul singur cu ambele string-uri — bug real
        // gasit la testare pe device (Xiaomi/HyperOS, Android 13+): READ_EXTERNAL_STORAGE
        // e limitat prin android:maxSdkVersion="32" in manifest, deci sistemul nu-l acorda
        // NICIODATA pe API 33+, indiferent ce alege utilizatorul in dialog. Un singur alias
        // cu ambele string-uri cerea "GRANTED" pe AMBELE ca sa treaca — pe API 33+ ramanea
        // veșnic "not granted" chiar dupa ce utilizatorul aproba READ_MEDIA_IMAGES, pentru ca
        // READ_EXTERNAL_STORAGE nu putea fi acordat niciodata. Vezi photosPermissionAlias mai
        // jos pentru alegerea aliasului corect dupa Build.VERSION.SDK_INT.
        Permission(strings = [Manifest.permission.READ_MEDIA_IMAGES], alias = "photos33"),
        // Clipurile video, pentru curățenie (listVideos). Cerută separat, doar când omul deschide „Clipuri”.
        Permission(strings = [Manifest.permission.READ_MEDIA_VIDEO], alias = "videos33"),
        Permission(strings = [Manifest.permission.READ_EXTERNAL_STORAGE], alias = "photosLegacy"),
        // Android 14+: cand utilizatorul alege "Permite cu acces limitat", ASTA
        // se acorda, iar READ_MEDIA_IMAGES ramane refuzat. Fara aliasul de aici
        // n-am putea DEOSEBI "acces limitat" de "refuzat" — vezi photosAccess().
        Permission(strings = ["android.permission.READ_MEDIA_VISUAL_USER_SELECTED"], alias = "photosPartial"),
        // Android 10+ sterge coordonatele GPS din EXIF-ul pe care il primeste
        // orice aplicatie, indiferent ce alte permisiuni are. ASTA e permisiunea
        // care cere originalul nemodificat — vezi photoLocations() mai jos.
        Permission(strings = [Manifest.permission.ACCESS_MEDIA_LOCATION], alias = "mediaLocation")
    ]
)
class MediaLibraryPlugin : Plugin() {
    /** Vezi comentariul de la adnotarea @CapacitorPlugin de mai sus. */
    private val photosPermissionAlias: String
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) "photos33" else "photosLegacy"

    /**
     * Ce fel de acces la galerie avem chiar acum: "full", "limited" sau "denied".
     *
     * Pe Android 14+ dialogul de permisiuni are trei optiuni, iar sistemul o
     * evidentiaza tocmai pe cea din mijloc ("Permite cu acces limitat"). Aceea
     * NU acorda READ_MEDIA_IMAGES, ci READ_MEDIA_VISUAL_USER_SELECTED — deci tot
     * codul care verifica doar READ_MEDIA_IMAGES vede exact acelasi lucru ca la
     * un refuz total, si reincearca la nesfarsit o cerere pe care sistemul n-o
     * mai arata. Pentru utilizator, aplicatia pur si simplu nu face nimic.
     *
     * Cu acces limitat vedem doar pozele bifate manual in acel moment, deci
     * "Adu pe perioade" si Supervizorul galeriei (care numara cate poze ai pe
     * fiecare luna) n-au ce citi — de aceea JS-ul trebuie sa poata spune asta
     * explicit, in loc sa para stricat.
     */
    /** Acces complet sau limitat (Android 14): interogările MediaStore răspund pe pozele accesibile. */
    private fun canQueryPhotos(): Boolean =
        getPermissionState(photosPermissionAlias) == PermissionState.GRANTED ||
            (Build.VERSION.SDK_INT >= 34 && getPermissionState("photosPartial") == PermissionState.GRANTED)

    @PluginMethod
    fun photosAccess(call: PluginCall) {
        val full = getPermissionState(photosPermissionAlias) == PermissionState.GRANTED
        val partial = Build.VERSION.SDK_INT >= 34 &&
            getPermissionState("photosPartial") == PermissionState.GRANTED
        val result = JSObject()
        result.put("access", if (full) "full" else if (partial) "limited" else "denied")
        call.resolve(result)
    }

    /**
     * Deschide pagina de setari a aplicatiei.
     *
     * Odata ce utilizatorul a ales "acces limitat", sistemul nu mai arata
     * dialogul la o noua cerere — singurul drum inapoi la acces complet trece
     * prin Setari. Fara scurtatura asta, sfatul "schimba permisiunea" ar fi
     * corect si complet neurmaribil.
     */
    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", context.packageName, null)
        ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        context.startActivity(intent)
        call.resolve()
    }
    /**
     * createTrashRequest() intoarce un PendingIntent, NU un Intent obisnuit —
     * nu se preteaza la startActivityForResult(call, intent, "callbackName")/
     * @ActivityCallback (mecanismul folosit de restul plugin-urilor din acest
     * fisier de alaturi, ex. FolderExportPlugin). Inregistram in schimb propriul
     * ActivityResultLauncher, cu contractul StartIntentSenderForResult — acelasi
     * bridge.registerForActivityResult() pe care Capacitor insusi il foloseste
     * intern pentru @ActivityCallback (vezi Plugin.initializeActivityLaunchers
     * in capacitor-android). Trebuie inregistrat in load() (rulat in onCreate,
     * inainte ca Activity-ul sa ajunga STARTED) — AndroidX respinge orice
     * inregistrare facuta mai tarziu.
     */
    private lateinit var deleteLauncher: ActivityResultLauncher<IntentSenderRequest>
    private var pendingDeleteCall: PluginCall? = null
    /**
     * URI-urile ORIGINALE (exact cum au fost primite din JS, nu cele convertite
     * intern de MediaStore.getMediaUri) omise la pre-verificarea de citire —
     * vezi deletePhotos. Returnate ca atare (nu doar un numar) ca partea JS
     * (state/store.ts:deleteRejectedPhotos) sa poata potrivi exact CARE poze
     * n-au fost sterse si sa NU le scoata din biblioteca aplicatiei, desi tot
     * lotul le-a cerut initial.
     */
    private var pendingDeleteSkippedUris: List<String> = emptyList()

    override fun load() {
        deleteLauncher = bridge.registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
            val call = pendingDeleteCall
            val skippedUris = pendingDeleteSkippedUris
            pendingDeleteCall = null
            pendingDeleteSkippedUris = emptyList()
            val skippedArray = JSArray()
            for (u in skippedUris) skippedArray.put(u)
            call?.resolve(
                JSObject()
                    .put("cancelled", result.resultCode != Activity.RESULT_OK)
                    .put("skippedUris", skippedArray)
            )
        }
    }

    /**
     * Deschide selectorul de documente al sistemului (nu Photo Picker-ul
     * "modern", care da URI-uri cu scop limitat) — ACTION_OPEN_DOCUMENT cere
     * explicit persistarea permisiunii mai jos, ca URI-urile sa ramana
     * valide si dupa ce activitatea de selectie se inchide.
     */
    @PluginMethod
    fun pickPhotos(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            // EXTRA_MIME_TYPES pe langa `type`: "image/*" singur e tratat ca o
            // sugestie de unele surse din selector (Google Photos in special,
            // care listeaza si clipuri) — raportat de utilizator: "uneori
            // incarca si videoclipuri". Cu lista explicita, sursele care o
            // respecta nici nu mai afiseaza altceva decat pozele pe care
            // aplicatia chiar le poate deschide. Partea de galerie (perioade,
            // foldere) nu avea nevoie de asta: interogheaza MediaStore.Images,
            // unde clipurile nici nu exista.
            putExtra(
                Intent.EXTRA_MIME_TYPES,
                arrayOf("image/jpeg", "image/png", "image/webp", "image/avif", "image/x-adobe-dng")
            )
            addCategory(Intent.CATEGORY_OPENABLE)
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        try {
            startActivityForResult(call, intent, "photosPicked")
        } catch (e: android.content.ActivityNotFoundException) {
            // Telefoane fără aplicația „Fișiere”: spus, nu aplicație căzută (ca la pickDirectory).
            call.reject("Telefonul nu are un selector de poze", "NO_PICKER", e)
        }
    }

    @ActivityCallback
    private fun photosPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("cancelled", true).put("photos", JSArray()))
            return
        }
        val data = result.data
        val uris = mutableListOf<Uri>()
        val clipData = data?.clipData
        if (clipData != null) {
            for (i in 0 until clipData.itemCount) uris.add(clipData.getItemAt(i).uri)
        } else {
            data?.data?.let { uris.add(it) }
        }

        val photos = JSArray()
        for (uri in uris) {
            try {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: SecurityException) {
                // Unii provideri (documente virtuale, unele surse cloud) nu ofera
                // permisiune persistenta — URI-ul ramane valid doar in sesiunea
                // curenta, suficient pentru importul de acum.
            }
            photos.put(JSObject().put("uri", uri.toString()).put("name", runCatching { queryDisplayName(uri) }.getOrNull() ?: uri.lastPathSegment))
        }
        call.resolve(JSObject().put("cancelled", false).put("photos", photos))
    }

    private fun queryDisplayName(uri: Uri): String? {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (nameIndex >= 0 && cursor.moveToFirst()) return cursor.getString(nameIndex)
        }
        return null
    }

    /** URI-ul asa cum a venit din JS, alaturi de forma in care va fi cerut MediaStore-ului — vezi resolveToMediaUri si deletePhotos. */
    private data class Candidate(val original: String, val resolved: Uri)

    /**
     * Forma pe care createTrashRequest o accepta, pentru un URI venit din JS.
     *
     * BUG REAL raportat de utilizator, cu captura, si cauza pentru care cele
     * doua filtre de mai jos pareau ca nu fac nimic: stergerea pica de fiecare
     * data cu "MediaProvider: User 10605 does not have read permission on
     * content://media/external/images/media/5523" — un mesaj de la
     * MediaStore.getMediaUri(), NU de la cererea de stergere. Apelul acela era
     * facut necontrolat, pe TOT lotul, INAINTE de orice filtru, deci arunca
     * pentru tot lotul si nici nu se ajungea la partea care omite pozele
     * problematice. De aici "am incarcat ultima versiune, tot nu pot sterge".
     *
     * Doua reparatii, amandoua necesare:
     *
     * 1. Nu mai convertim URI-urile care sunt DEJA in forma buna. getMediaUri()
     *    e conversia document SAF -> MediaStore, si cere o permisiune ACORDATA
     *    PE URI (o cesiune temporara/persistenta, ca cea luata in photosPicked).
     *    Pozele aduse de Supervizorul galeriei (photosInRange/photosInFolder)
     *    vin din interogarea directa a MediaStore: sunt deja
     *    content://media/external/images/media/<id>, deci n-au ce converti, iar
     *    aplicatia le citeste prin PERMISIUNEA READ_MEDIA_IMAGES, nu printr-o
     *    cesiune pe URI — exact cazul in care getMediaUri arunca degeaba.
     *
     * 2. Chiar si pentru URI-urile care chiar au nevoie de conversie, esecul e
     *    tratat per poza: pastram URI-ul original si lasam filtrele de mai jos
     *    sa decida, in loc sa aruncam tot lotul.
     */
    private fun resolveToMediaUri(raw: String): Uri {
        val uri = Uri.parse(raw)
        if (uri.authority == MediaStore.AUTHORITY) return uri
        return try {
            MediaStore.getMediaUri(context, uri) ?: uri
        } catch (_: Exception) {
            uri
        }
    }

    /**
     * Cel mai mare subset pe care MediaStore chiar accepta sa-l puna in Cosul de
     * gunoi, IMPREUNA cu cererea creata pentru exact acel subset.
     *
     * Intoarce insasi cererea, nu doar lista: altfel am face un al doilea apel,
     * cu alta lista decat cea verificata, si tocmai diferenta dintre "ce am
     * verificat" si "ce cerem" era gaura prin care esecul ajungea la utilizator.
     * Asa, ce pornim e mereu un apel care a reusit deja.
     *
     * De ce prin injumatatire si nu poza cu poza: createTrashRequest e un apel
     * catre MediaProvider, iar pe un lot de cateva sute de poze un apel per poza
     * ar fi vizibil de lent. Pozele problematice sunt rare, deci injumatatirea
     * se opreste dupa cateva incercari; cand lotul e curat — cazul obisnuit —
     * costa exact un apel, ca inainte.
     *
     * Nu se citeste mesajul exceptiei ca sa aflam care poza e vinovata: textul
     * vine de la sistem, difera intre versiuni de Android si intre producatori,
     * iar o reparatie care depinde de forma unui mesaj de eroare se strica in
     * tacere la prima actualizare.
     */
    private fun trashRequestFor(candidates: List<Candidate>): Pair<PendingIntent, List<Candidate>>? {
        if (candidates.isEmpty()) return null
        try {
            val pendingIntent = MediaStore.createTrashRequest(context.contentResolver, candidates.map { it.resolved }, true)
            return pendingIntent to candidates
        } catch (_: Exception) {
            if (candidates.size == 1) return null
        }
        val mid = candidates.size / 2
        val survivors = trashableSubset(candidates.subList(0, mid)) + trashableSubset(candidates.subList(mid, candidates.size))
        // Lista trebuie sa se scurteze la fiecare pas, altfel recursia n-ar avea
        // capat: daca ambele jumatati trec separat dar impreuna nu (limita de
        // marime a lotului, nu o poza anume), incercam doar prima jumatate.
        val next = if (survivors.size < candidates.size) survivors else candidates.subList(0, mid)
        return trashRequestFor(next)
    }

    /** Ca trashRequestFor, dar doar lista — cererea creata aici e aruncata, se recreeaza pe lista finala. */
    private fun trashableSubset(candidates: List<Candidate>): List<Candidate> {
        if (candidates.isEmpty()) return emptyList()
        return try {
            MediaStore.createTrashRequest(context.contentResolver, candidates.map { it.resolved }, true)
            candidates
        } catch (_: Exception) {
            if (candidates.size == 1) return emptyList()
            val mid = candidates.size / 2
            trashableSubset(candidates.subList(0, mid)) + trashableSubset(candidates.subList(mid, candidates.size))
        }
    }

    /**
     * true daca aplicatia poate CITI efectiv acest URI chiar acum.
     *
     * DISPLAY_NAME, nu _ID: e singura coloana pe care o cunosc si MediaStore, si
     * furnizorii de documente SAF (OpenableColumns) — iar aici pot ajunge ambele
     * feluri de URI, de vreme ce conversia (resolveToMediaUri) poate pastra
     * URI-ul original. Cu o coloana proprie MediaStore, un URI de document ar fi
     * fost declarat "necitibil" din cauza proiectiei, nu a permisiunii.
     */
    private fun canRead(uri: Uri): Boolean {
        return try {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { it.moveToFirst() } ?: false
        } catch (_: SecurityException) {
            false
        } catch (_: Exception) {
            false
        }
    }

    @PluginMethod
    fun trashSupport(call: PluginCall) {
        // Coșul Android există de la 11 (API 30). Pe 8–10, o ștergere ar fi definitivă: aplicația nu o face
        // și spune asta înainte, nu după ce omul a ales pozele (vezi core/nativeMediaLibrary.ts:canTrash).
        call.resolve(JSObject().put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R))
    }

    /**
     * Muta pozele in Cosul de gunoi al sistemului (MediaStore.createTrashRequest,
     * NU createDeleteRequest) prin dialogul de confirmare al sistemului — cerinta
     * directa a utilizatorului: nu stergere definitiva, ca sa poata fi recuperate
     * daca se razgandeste (fereastra tipica de retentie ~30-60 zile, gestionata
     * de sistem/Galerie, nu de aceasta aplicatie). Rezolva mereu cu `cancelled`
     * (true/false dupa alegerea utilizatorului in acel dialog), nu respinge doar
     * pentru ca utilizatorul a ales "Nu" — o respingere reala inseamna ca cererea
     * nici n-a putut fi pornita.
     */
    @PluginMethod
    fun deletePhotos(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            call.reject("Mutarea in Cosul de gunoi prin dialogul sistemului necesita Android 11 (API 30) sau mai nou")
            return
        }
        val uriStrings = call.getArray("uris")?.toList<String>() ?: emptyList()
        if (uriStrings.isEmpty()) {
            call.resolve(JSObject().put("cancelled", true).put("skippedUris", JSArray()))
            return
        }
        try {
            // Confirmat pe device real: MediaStore respinge cu "All requested
            // items must be referenced by specific ID" cand primeste URI-uri SAF
            // de document (content://com.android.providers.media.documents/
            // document/image:123, exact ce intoarce ACTION_OPEN_DOCUMENT/
            // pickPhotos() de mai sus) — are nevoie de URI-uri MediaStore
            // propriu-zise (content://media/external/images/media/123).
            // MediaStore.getMediaUri() e conversia oficiala pentru exact acest
            // caz (document MediaProvider -> MediaStore) — dar NUMAI pentru
            // URI-urile care chiar au nevoie de ea, si niciodata ca apel care
            // poate arunca peste tot lotul: vezi resolveToMediaUri, unde e
            // descris bug-ul care facea stergerea imposibila indiferent de
            // filtrele de mai jos.
            //
            // Bug real raportat de utilizator: UN SINGUR URI neaccesibil (ex.
            // permisiunea "Acces la fotografii selectate" pe Android 14+, sau
            // orice alta schimbare de permisiune intre import si stergere) facea
            // MediaStore.createTrashRequest() sa arunce pentru INTREG lotul —
            // 0 din 29 poze respinse se stergeau, din cauza uneia singure. Acum
            // verificam citirea fiecarui URI in parte INAINTE de cerere si il
            // omitem pe cele inaccesibile — dar pastram URI-ul ORIGINAL (nu cel
            // convertit) pentru fiecare omis, ca partea JS sa stie exact care
            // poza n-a fost stearsa (si sa n-o scoata din biblioteca aplicatiei).
            val candidates = uriStrings.map { s -> Candidate(s, resolveToMediaUri(s)) }
            // Doua filtre, nu unul. canRead() e ieftin si prinde cazurile
            // evidente, dar NU e echivalent cu ce cere createTrashRequest: bug
            // real raportat de utilizator, cu captura — interogarea trecea, iar
            // cererea pica apoi cu "User 10603 does not have read permission on
            // content://media/external/images/media/7030" si nu se stergea NICIUNA
            // din cele 5 poze. Al doilea filtru intreaba chiar operatia care va fi
            // folosita, deci nu mai poate exista diferenta intre ce verificam si
            // ce facem.
            val readable = candidates.filter { canRead(it.resolved) }
            val request = trashRequestFor(readable)
            if (request == null) {
                call.reject("Niciuna dintre pozele de sters nu mai e accesibila (permisiunea de galerie s-a schimbat intre timp)")
                return
            }
            val (pendingIntent, trashable) = request
            val trashableOriginals = trashable.map { it.original }.toSet()
            val skippedOriginals = uriStrings.filter { it !in trashableOriginals }
            // Un singur dialog de sistem odată: al doilea apel e respins, nu suprascrie slotul (K3-2).
            if (pendingDeleteCall != null) {
                call.reject("O altă operațiune cu coșul e în curs", "BUSY")
                return
            }
            pendingDeleteCall = call
            pendingDeleteSkippedUris = skippedOriginals
            deleteLauncher.launch(IntentSenderRequest.Builder(pendingIntent.intentSender).build())
        } catch (e: Exception) {
            if (pendingDeleteCall === call) {
                pendingDeleteCall = null
                pendingDeleteSkippedUris = emptyList()
            }
            call.reject("Nu am putut porni cererea de stergere: ${e.message}", e)
        }
    }

    /**
     * Coordonatele GPS ale pozelor date — singura cale prin care aplicatia le
     * poate afla deloc pe Android 10+.
     *
     * Bug real raportat de utilizator: "faza cu calatorii, nu apare niciodata
     * nimic, cred ca nu citeste locatia pozelor". Chiar asa era, si nu din
     * vina parserului EXIF (care e corect, vezi core/exifParser.ts): incepand
     * cu Android 10, MediaStore REDACTEAZA tag-urile GPS din fisierul servit
     * oricarei aplicatii — poza chiar are locatie, aplicatia chiar are voie
     * s-o citeasca, dar bytes-ii primiti sunt curatati de coordonate. Deci
     * nicio poza importata n-avea vreodata gpsLatitude, deci state/locations.ts
     * n-avea ce grupa pe locuri, niciodata.
     *
     * Doua conditii, amandoua obligatorii: permisiunea ACCESS_MEDIA_LOCATION
     * (ceruta aici, la primul apel) SI citirea prin
     * MediaStore.setRequireOriginal() — de aceea trebuie facut nativ, nu din
     * WebView, unde fetch-ul obisnuit primeste tot varianta redactata.
     *
     * Se citesc DOAR coordonatele, nimic altceva, si raman in aplicatie
     * (biblioteca locala) — nu pleaca nicaieri, ca tot restul analizei.
     * Pozele fara locatie (captura de ecran, GPS oprit la declansare) sunt
     * pur si simplu absente din raspuns, nu o eroare.
     *
     * NEVALIDAT inca pe device real — de verificat dupa instalare: dialogul de
     * permisiune trebuie sa apara o singura data la primul import de dupa
     * actualizare, iar ecranul "Locatii" trebuie sa arate pozele grupate pe
     * locuri (vezi state/locations.ts), nu totul intr-o singura grupa "fara
     * locatie disponibila".
     */
    @PluginMethod
    fun photoLocations(call: PluginCall) {
        // Sub Android 10 nu exista nici redactare, nici permisiunea asta: se
        // citeste direct, fara sa cerem nimic utilizatorului.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            getPermissionState("mediaLocation") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("mediaLocation", call, "photoLocationsPermissionCallback")
            return
        }
        resolvePhotoLocations(call)
    }

    @PermissionCallback
    private fun photoLocationsPermissionCallback(call: PluginCall) {
        if (getPermissionState("mediaLocation") == PermissionState.GRANTED) {
            // Răspunsul la permisiune vine pe firul principal: EXIF-ul a sute de poze citit acolo ținea
            // aplicația înghețată (ANR). La fel și la citirile galeriei de mai jos.
            Thread { resolvePhotoLocations(call) }.start()
        } else {
            // Refuz explicit — nu e o eroare: importul continua fara coordonate,
            // exact ca inainte de aceasta functie.
            call.resolve(JSObject().put("granted", false).put("locations", JSArray()))
        }
    }

    private fun resolvePhotoLocations(call: PluginCall) {
        val uriStrings = call.getArray("uris")?.toList<String>() ?: emptyList()
        val locations = JSArray()
        for (raw in uriStrings) {
            try {
                // Aceeasi conversie ca la stergere: setRequireOriginal vrea un
                // URI MediaStore, iar selectorul manual (pickPhotos) da URI-uri
                // de document — fara conversie, pozele alese cu mana n-ar primi
                // niciodata coordonate. Vezi resolveToMediaUri.
                val uri = resolveToMediaUri(raw)
                val original = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    MediaStore.setRequireOriginal(uri)
                } else uri
                context.contentResolver.openInputStream(original)?.use { stream ->
                    val latLong = FloatArray(2)
                    // android.media.ExifInterface, nu androidx: e in platforma de
                    // la API 24 (minSdk-ul proiectului) si citeste dintr-un
                    // InputStream, deci nu adaugam o dependinta noua doar pentru
                    // doua numere. Varianta cu FloatArray e cea disponibila pe
                    // toate versiunile; precizia de float inseamna ~1 metru,
                    // irelevant fata de gruparea pe locuri din state/locations.ts.
                    @Suppress("DEPRECATION")
                    if (ExifInterface(stream).getLatLong(latLong)) {
                        locations.put(
                            JSObject()
                                .put("uri", raw)
                                .put("latitude", latLong[0].toDouble())
                                .put("longitude", latLong[1].toDouble())
                        )
                    }
                }
            } catch (_: Exception) {
                // Poza fara locatie, URI expirat, fisier ilizibil — o sarim.
                // O singura poza problematica nu are voie sa strice tot lotul
                // (aceeasi lectie ca la deletePhotos mai sus).
            }
        }
        call.resolve(JSObject().put("granted", true).put("locations", locations))
    }

    /**
     * "Cate poze ai in galerie" (Acasa, plan modernizare — cerinta directa a
     * utilizatorului) — DOAR un numar (COUNT pe MediaStore), nu citeste bytes-ii
     * niciunei poze si nu aduce nimic in aplicatie. Import-ul efectiv ramane strict
     * prin pickPhotos() (selectorul explicit de mai sus) — asta e doar vizibilitate,
     * nu un import automat al intregii galerii.
     *
     * NEVALIDAT inca pe device real (nu poate fi testat din sesiunea de dezvoltare,
     * fara acces la un telefon Android fizic) — la fel ca celelalte module native
     * marcate explicit ne-verificate in acest proiect (ex. core/nativeTextRecognition.ts).
     * Verifica manual dupa instalare: permisiunea trebuie sa apara ca dialog nativ
     * o singura data, iar numarul intors trebuie sa corespunda cu ce arata Galeria.
     */
    @PluginMethod
    fun galleryOverview(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            requestPermissionForAlias(photosPermissionAlias, call, "galleryOverviewPermissionCallback")
            return
        }
        resolveGalleryOverview(call)
    }

    @PermissionCallback
    private fun galleryOverviewPermissionCallback(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) == PermissionState.GRANTED) {
            Thread { resolveGalleryOverview(call) }.start()
        } else {
            // Refuz explicit al utilizatorului — nu e o eroare, doar "nu stim numarul"
            call.resolve(JSObject().put("granted", false).put("totalCount", 0))
        }
    }

    private fun resolveGalleryOverview(call: PluginCall) {
        try {
            val projection = arrayOf(MediaStore.Images.Media._ID)
            val count = context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, null, null, null
            )?.use { it.count } ?: 0
            call.resolve(JSObject().put("granted", true).put("totalCount", count))
        } catch (e: Exception) {
            call.reject("Nu am putut citi galeria: ${e.message}", e)
        }
    }

    /**
     * "Supervizorul galeriei" (cerinta directa a utilizatorului: import pe
     * perioade cronologice, cele mai vechi intai, cu recomandarea urmatoarei
     * perioade) — vezi state/gallerySupervisor.ts. Cea mai veche/cea mai noua
     * data efectiva din toata galeria, punctul de plecare pentru segmentarea
     * pe perioade. NEVALIDAT inca pe device real (ca galleryOverview() mai
     * sus) — de verificat manual dupa instalare ca earliestMs/latestMs
     * corespund cu cele mai vechi/noi poze reale din Galerie.
     *
     * Interogari simple (o coloana, sortata, primul rand), NU functii de
     * agregare SQL (MIN/MAX) in proiectie — MediaProvider (stocare cu scop
     * limitat, Android 10+) valideaza/restrictioneaza proiectiile pe unii
     * producatori, iar o expresie de agregare nu e garantat acceptata pe toti;
     * ORDER BY + primul rand e sintaxa standard de interogare, sigur suportata.
     */
    @PluginMethod
    fun galleryDateRange(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            requestPermissionForAlias(photosPermissionAlias, call, "galleryDateRangePermissionCallback")
            return
        }
        resolveGalleryDateRange(call)
    }

    @PermissionCallback
    private fun galleryDateRangePermissionCallback(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) == PermissionState.GRANTED) {
            Thread { resolveGalleryDateRange(call) }.start()
        } else {
            call.resolve(JSObject().put("granted", false))
        }
    }

    /** O singura data (prima dupa sortare) dintr-o coloana — null daca galeria e goala sau coloana lipseste peste tot. */
    private fun singleDate(column: String, ascending: Boolean): Long? {
        val projection = arrayOf(column)
        val selection = "$column IS NOT NULL AND $column > 0"
        val sortOrder = "$column ${if (ascending) "ASC" else "DESC"}"
        context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, selection, null, sortOrder
        )?.use { cursor ->
            if (cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(column)
                if (idx >= 0) return cursor.getLong(idx)
            }
        }
        return null
    }

    private fun resolveGalleryDateRange(call: PluginCall) {
        try {
            // DATE_TAKEN e in milisecunde; DATE_ADDED e in SECUNDE (particularitate
            // MediaStore) — pentru poze fara DATE_TAKEN (frecvent la capturi de
            // ecran/poze descarcate), DATE_ADDED*1000 e o aproximare rezonabila.
            val takenEarliest = singleDate(MediaStore.Images.Media.DATE_TAKEN, true)
            val takenLatest = singleDate(MediaStore.Images.Media.DATE_TAKEN, false)
            val addedEarliest = singleDate(MediaStore.Images.Media.DATE_ADDED, true)?.times(1000)
            val addedLatest = singleDate(MediaStore.Images.Media.DATE_ADDED, false)?.times(1000)
            val earliest = listOfNotNull(takenEarliest, addedEarliest).minOrNull()
            val latest = listOfNotNull(takenLatest, addedLatest).maxOrNull()
            val result = JSObject().put("granted", true)
            if (earliest != null) result.put("earliestMs", earliest)
            if (latest != null) result.put("latestMs", latest)
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Nu am putut citi intervalul de date al galeriei: ${e.message}", e)
        }
    }

    /**
     * Pozele din galerie cu data efectiva (DATE_TAKEN, fallback DATE_ADDED)
     * in intervalul [startMs, endMs) — "Supervizorul galeriei" aduce direct
     * aceasta perioada, fara sa mai treaca prin selectorul manual pickPhotos()
     * de mai sus (ar insemna sa cauti manual aceleasi poze dupa data, exact
     * ce aceasta functie automatizeaza). Foloseste ACEEASI permisiune ca
     * galleryOverview/galleryDateRange (READ_MEDIA_IMAGES/READ_EXTERNAL_STORAGE),
     * deja acordata daca oricare din ele a rulat inainte. NEVALIDAT inca pe
     * device real.
     */
    @PluginMethod
    fun photosInRange(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            requestPermissionForAlias(photosPermissionAlias, call, "photosInRangePermissionCallback")
            return
        }
        resolvePhotosInRange(call)
    }

    @PermissionCallback
    private fun photosInRangePermissionCallback(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) == PermissionState.GRANTED) {
            Thread { resolvePhotosInRange(call) }.start()
        } else {
            call.resolve(JSObject().put("granted", false).put("photos", JSArray()))
        }
    }

    /** Coloanele comune (id/nume/data) citite ca JSArray de {uri,name,capturedAt} — reutilizat de photosInRange si photosInFolder, aceeasi forma de rezultat pentru ambele cai. */
    private fun queryPhotosAsJson(selection: String?, args: Array<String>?): JSArray {
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.DATE_TAKEN,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.MIME_TYPE
        )
        val photos = JSArray()
        context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, selection, args,
            "${MediaStore.Images.Media.DATE_TAKEN} ASC"
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val takenCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
            val addedCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
            // Marimea si tipul lasa pagina sa citeasca doar inceputul fisierului (core/lazyFile.ts).
            val sizeCol = cursor.getColumnIndex(MediaStore.Images.Media.SIZE)
            val mimeCol = cursor.getColumnIndex(MediaStore.Images.Media.MIME_TYPE)
            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val uri = Uri.withAppendedPath(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id.toString())
                val taken = cursor.getLong(takenCol)
                val added = cursor.getLong(addedCol)
                val capturedAt = if (taken > 0) taken else added * 1000
                photos.put(
                    JSObject()
                        .put("uri", uri.toString())
                        .put("name", cursor.getString(nameCol) ?: "photo_$id.jpg")
                        .put("capturedAt", capturedAt)
                        .put("size", if (sizeCol >= 0) cursor.getLong(sizeCol) else 0L)
                        .put("mime", (if (mimeCol >= 0) cursor.getString(mimeCol) else null) ?: "")
                )
            }
        }
        return photos
    }

    private fun resolvePhotosInRange(call: PluginCall) {
        // Transmise ca text (nu numar) dinspre JS: milisecundele de la epoca depasesc
        // domeniul unui Int pe 32 de biti (folosit de unele metode PluginCall.getInt),
        // iar un string+toLongOrNull() e cea mai sigura conversie fara ambiguitate de tip.
        val startMs = call.getString("startMs")?.toLongOrNull()
        val endMs = call.getString("endMs")?.toLongOrNull()
        if (startMs == null || endMs == null) {
            call.reject("startMs/endMs lipsesc sau sunt invalide")
            return
        }
        try {
            val selection = "(${MediaStore.Images.Media.DATE_TAKEN} BETWEEN ? AND ?) OR " +
                "(${MediaStore.Images.Media.DATE_TAKEN} IS NULL AND ${MediaStore.Images.Media.DATE_ADDED} BETWEEN ? AND ?) OR " +
                "(${MediaStore.Images.Media.DATE_TAKEN} = 0 AND ${MediaStore.Images.Media.DATE_ADDED} BETWEEN ? AND ?)"
            val addedStartSec = (startMs / 1000).toString()
            val addedEndSec = (endMs / 1000).toString()
            val args = arrayOf(
                startMs.toString(), endMs.toString(),
                addedStartSec, addedEndSec,
                addedStartSec, addedEndSec
            )
            call.resolve(JSObject().put("granted", true).put("photos", queryPhotosAsJson(selection, args)))
        } catch (e: Exception) {
            call.reject("Nu am putut citi pozele din acest interval: ${e.message}", e)
        }
    }

    /**
     * CATE poze noi are galeria de la un moment dat incoace. Doar numarul.
     *
     * De ce o metoda separata, si nu photosInRange cu un capat deschis:
     * aceea construieste un JSArray cu uri+nume+data pentru FIECARE poza si
     * il trece prin punte. Pentru un memento care afiseaza o singura cifra,
     * asta ar insemna mii de obiecte serializate ca sa se afle un numar.
     * Aici proiectia e o singura coloana si nu se citeste niciun rand —
     * `cursor.count` vine direct de la furnizor.
     *
     * NU CERE PERMISIUNEA daca nu e deja data, si asta e o decizie, nu o
     * scapare: singurul apelant e un memento care apare de la sine, iar o
     * aplicatie care ridica dialogul de permisiuni fara ca omul sa fi cerut
     * ceva e exact genul de aplicatie pe care asta nu vrea sa fie. Fara
     * permisiune raspunde `granted: false`, iar partea de JS revine la
     * mesajul de dinainte, care nu are nevoie de galerie.
     *
     * Aceeasi conditie pe date ca photosInRange (DATE_TAKEN, cu DATE_ADDED ca
     * rezerva pentru pozele fara ea — capturi de ecran, descarcari), doar cu
     * capatul de sus deschis.
     */
    /**
     * Care dintre pozele din aplicație nu mai sunt în galerie (șterse din Galeria telefonului
     * sau din altă aplicație). Raportat: „am șters o poză din Galerie, în aplicație încă apare
     * și nu o pot șterge”. Interogare pe _ID, pe bucăți, pe alt fir; fără permisiune completă
     * nu spune nimic (o poză invizibilă nu e neapărat ștearsă).
     */
    /**
     * Pozele marcate ca favorite în galeria telefonului (inima din Galerie / Google Foto,
     * MediaStore.IS_FAVORITE, Android 11+). Cherrypic nu le șterge niciodată: plasa de
     * siguranță înainte de coș. Pe Android mai vechi nu există coloana: lista e goală.
     */
    @PluginMethod
    fun favoritePhotos(call: PluginCall) {
        // Sub Android 11 nu există coloana (și nici ștergerea prin dialog): lista goală e adevărată.
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R) {
            call.resolve(JSObject().put("favorites", JSArray()))
            return
        }
        // Fără permisiune NU știm care sunt favorite: respingem, iar JS-ul cade închis (nu șterge).
        // Înainte: listă goală = „am verificat, niciuna” (Muse val 11, K3-1/K3-10). La acces limitat
        // interogarea merge pe pozele accesibile — exact cele pe care omul le poate șterge.
        if (!canQueryPhotos()) {
            call.reject("Nu pot verifica favoritele fără acces la galerie")
            return
        }
        val uriStrings = call.getArray("uris")?.toList<String>() ?: emptyList()
        Thread {
            try {
                val byId = HashMap<Long, MutableList<String>>()
                for (raw in uriStrings) {
                    val id = runCatching { android.content.ContentUris.parseId(resolveToMediaUri(raw)) }.getOrNull() ?: continue
                    if (id < 0) continue
                    byId.getOrPut(id) { mutableListOf() }.add(raw)
                }
                val fav = JSArray()
                val base = MediaStore.Files.getContentUri("external")
                for (chunk in byId.keys.toList().chunked(400)) {
                    val sel = "${MediaStore.MediaColumns._ID} IN (${chunk.joinToString(",")}) AND ${MediaStore.MediaColumns.IS_FAVORITE} = 1"
                    // Fără răspuns (galeria telefonului tocmai a repornit) nu înseamnă „nicio favorită”.
                    val cursor = context.contentResolver.query(base, arrayOf(MediaStore.MediaColumns._ID), sel, null, null)
                        ?: throw IllegalStateException("fără răspuns de la galerie")
                    cursor.use { c ->
                        while (c.moveToNext()) byId[c.getLong(0)]?.forEach { fav.put(it) }
                    }
                }
                // De pe un card scos: poate fi favorită, nu se vede acum. Spus separat, ca nimic automat să n-o atingă.
                val away = JSArray()
                val onCard = CardPhotos.load(context)
                if (onCard.isNotEmpty()) {
                    val mounted = CardPhotos.mounted(context)
                    for ((id, raws) in byId) if (CardPhotos.isAway(onCard[id], mounted)) raws.forEach { away.put(it) }
                }
                call.resolve(JSObject().put("favorites", fav).put("away", away))
            } catch (e: Exception) {
                // O eroare trecătoare nu are voie să însemne „nicio favorită” (K3-1).
                call.reject("Nu am putut verifica favoritele: ${e.message}", e)
            }
        }.apply { isDaemon = true }.start()
    }

    /**
     * Pozele din coșul Android (IS_TRASHED), cu o miniatură mică: Galeria multor telefoane
     * (Xiaomi/HyperOS) nu arată acest coș, iar omul credea că pozele mutate de Cherrypic s-au
     * șters definitiv (raportat). De aici le vede și le pune înapoi (untrashPhotos).
     */
    @PluginMethod
    fun trashedPhotos(call: PluginCall) {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R || !canQueryPhotos()) {
            call.resolve(JSObject().put("photos", JSArray()))
            return
        }
        Thread {
            val out = JSArray()
            // Val 15 (C-1, P0): lista coșului e întreagă — fără limită pe interogare. Înainte, cu limita
            // de 300, jurnalul aplicației trata pozele de peste 300 drept „puse înapoi” și le scotea din
            // „Șterse recent”, deși erau încă în coș. Doar miniaturile (partea scumpă) rămân la 300.
            var complete = false
            try {
                val base = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
                val args = android.os.Bundle().apply {
                    putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_ONLY)
                    putStringArray(android.content.ContentResolver.QUERY_ARG_SORT_COLUMNS, arrayOf(MediaStore.MediaColumns.DATE_MODIFIED))
                    putInt(android.content.ContentResolver.QUERY_ARG_SORT_DIRECTION, android.content.ContentResolver.QUERY_SORT_DIRECTION_DESCENDING)
                }
                val cols = arrayOf(MediaStore.MediaColumns._ID, MediaStore.Images.Media.DATE_TAKEN, MediaStore.MediaColumns.DATE_EXPIRES)
                context.contentResolver.query(base, cols, args, null)?.use { c ->
                    var n = 0
                    while (c.moveToNext()) {
                        val uri = android.content.ContentUris.withAppendedId(base, c.getLong(0))
                        val o = JSObject().put("uri", uri.toString()).put("capturedAt", c.getLong(1)).put("expiresAt", c.getLong(2) * 1000)
                        if (n++ < 300) runCatching {
                            val bmp = context.contentResolver.loadThumbnail(uri, android.util.Size(240, 240), null)
                            val bos = java.io.ByteArrayOutputStream()
                            bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 70, bos)
                            o.put("thumb", android.util.Base64.encodeToString(bos.toByteArray(), android.util.Base64.NO_WRAP))
                        }
                        out.put(o)
                    }
                    // Cu cardul scos, pozele lui din coș nu se văd: lista nu e întreagă, iar jurnalul nostru le păstrează.
                    complete = !CardPhotos.cardAway(context)
                }
            } catch (_: Exception) { /* lista goală, marcată incompletă */ }
            call.resolve(JSObject().put("photos", out).put("complete", complete))
        }.apply { isDaemon = true }.start()
    }

    @PluginMethod
    fun missingPhotos(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            call.resolve(JSObject().put("missing", JSArray()))
            return
        }
        val uriStrings = call.getArray("uris")?.toList<String>() ?: emptyList()
        Thread {
            try {
                val byId = HashMap<Long, MutableList<String>>()
                for (raw in uriStrings) {
                    val id = runCatching { android.content.ContentUris.parseId(resolveToMediaUri(raw)) }.getOrNull() ?: continue
                    if (id < 0) continue
                    byId.getOrPut(id) { mutableListOf() }.add(raw)
                }
                val present = HashSet<Long>()
                val ids = byId.keys.toList()
                val base = MediaStore.Files.getContentUri("external")
                // Unde stă fiecare poză de pe card: cu cardul scos, „nu mai e în galerie” nu înseamnă ștearsă (CardPhotos.kt).
                val onCard = CardPhotos.load(context)
                val before = HashMap(onCard)
                @Suppress("DEPRECATION") val pathCol = MediaStore.MediaColumns.DATA
                for (chunk in ids.chunked(400)) {
                    val sel = "${MediaStore.MediaColumns._ID} IN (${chunk.joinToString(",")})"
                    // Fără răspuns nu înseamnă „toate lipsesc”: mai bine nu spunem nimic acum.
                    val cursor = context.contentResolver.query(base, arrayOf(MediaStore.MediaColumns._ID, pathCol), sel, null, null)
                        ?: throw IllegalStateException("fără răspuns de la galerie")
                    cursor.use { c ->
                        while (c.moveToNext()) {
                            val id = c.getLong(0)
                            present.add(id)
                            val path = c.getString(1)
                            if (path != null && CardPhotos.volumeOf(path) != CardPhotos.PHONE) onCard[id] = path else onCard.remove(id)
                        }
                    }
                }
                val mounted = CardPhotos.mounted(context)
                val verdict = CardPhotos.judge(ids.filter { it !in present }, onCard, mounted, CardPhotos.cardAway(context, mounted), { paths ->
                    val at = HashMap<String, Long>()
                    for (chunk in paths.chunked(200)) {
                        context.contentResolver.query(base, arrayOf(MediaStore.MediaColumns._ID, pathCol), "$pathCol IN (${chunk.joinToString(",") { "?" }})", chunk.toTypedArray(), null)
                            ?.use { c -> while (c.moveToNext()) at[c.getString(1)] = c.getLong(0) }
                            ?: throw IllegalStateException("fără răspuns de la galerie")
                    }
                    at
                }, { path -> java.io.File(path).exists() })
                val missing = JSArray()
                for (id in verdict.gone) byId[id]?.forEach { missing.put(it) }
                val moved = JSArray()
                for ((id, now) in verdict.moved) {
                    val to = android.content.ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, now).toString()
                    byId[id]?.forEach { moved.put(JSObject().put("from", it).put("to", to)) }
                }
                if (onCard != before) CardPhotos.save(context, onCard)
                call.resolve(JSObject().put("missing", missing).put("moved", moved))
            } catch (e: Exception) {
                call.resolve(JSObject().put("missing", JSArray()))
            }
        }.apply { isDaemon = true }.start()
    }

    @PluginMethod
    fun countPhotosSince(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", false).put("count", 0))
            return
        }
        // Ca la photosInRange: milisecundele de la epoca nu incap intr-un Int pe
        // 32 de biti, deci vin ca text.
        val sinceMs = call.getString("sinceMs")?.toLongOrNull()
        if (sinceMs == null) {
            call.reject("sinceMs lipseste sau e invalid")
            return
        }
        try {
            val selection = "(${MediaStore.Images.Media.DATE_TAKEN} > ?) OR " +
                "(${MediaStore.Images.Media.DATE_TAKEN} IS NULL AND ${MediaStore.Images.Media.DATE_ADDED} > ?) OR " +
                "(${MediaStore.Images.Media.DATE_TAKEN} = 0 AND ${MediaStore.Images.Media.DATE_ADDED} > ?)"
            val addedSinceSec = (sinceMs / 1000).toString()
            val args = arrayOf(sinceMs.toString(), addedSinceSec, addedSinceSec)
            val count = context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                arrayOf(MediaStore.Images.Media._ID),
                selection, args, null
            )?.use { it.count } ?: 0
            call.resolve(JSObject().put("granted", true).put("count", count))
        } catch (e: Exception) {
            call.reject("Nu am putut numara pozele noi: ${e.message}", e)
        }
    }

    /**
     * Foldere (bucket-uri MediaStore, ex. "Camera", "WhatsApp Images",
     * "Screenshots") — cerinta directa a utilizatorului: alternativa la
     * segmentarea cronologica, sortare pe sursa. O singura trecere prin
     * cursor (fara GROUP BY — vezi comentariul de la galleryDateRange despre
     * functii de agregare SQL nesigure pe MediaProvider), numarand manual per
     * bucket. NEVALIDAT inca pe device real.
     */
    @PluginMethod
    fun galleryFolders(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            requestPermissionForAlias(photosPermissionAlias, call, "galleryFoldersPermissionCallback")
            return
        }
        resolveGalleryFolders(call)
    }

    @PermissionCallback
    private fun galleryFoldersPermissionCallback(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) == PermissionState.GRANTED) {
            Thread { resolveGalleryFolders(call) }.start()
        } else {
            call.resolve(JSObject().put("granted", false).put("folders", JSArray()))
        }
    }

    private fun resolveGalleryFolders(call: PluginCall) {
        try {
            val projection = arrayOf(MediaStore.Images.Media.BUCKET_ID, MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
            // LinkedHashMap - pastreaza ordinea primei aparitii, rezonabil pentru o
            // lista stabila intre apeluri fara sa mai sortam separat dupa nume.
            val counts = LinkedHashMap<String, Pair<String, Int>>()
            context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, null, null, null
            )?.use { cursor ->
                val idCol = cursor.getColumnIndex(MediaStore.Images.Media.BUCKET_ID)
                val nameCol = cursor.getColumnIndex(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
                if (idCol >= 0 && nameCol >= 0) {
                    while (cursor.moveToNext()) {
                        val id = cursor.getString(idCol) ?: continue
                        val name = cursor.getString(nameCol) ?: continue
                        val existing = counts[id]
                        counts[id] = name to ((existing?.second ?: 0) + 1)
                    }
                }
            }
            val folders = JSArray()
            for ((id, pair) in counts) {
                folders.put(JSObject().put("id", id).put("name", pair.first).put("count", pair.second))
            }
            call.resolve(JSObject().put("granted", true).put("folders", folders))
        } catch (e: Exception) {
            call.reject("Nu am putut citi folderele galeriei: ${e.message}", e)
        }
    }

    /** Pozele dintr-un singur folder (bucket) — vezi galleryFolders() de mai sus. NEVALIDAT inca pe device real. */
    @PluginMethod
    fun photosInFolder(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) != PermissionState.GRANTED) {
            requestPermissionForAlias(photosPermissionAlias, call, "photosInFolderPermissionCallback")
            return
        }
        resolvePhotosInFolder(call)
    }

    @PermissionCallback
    private fun photosInFolderPermissionCallback(call: PluginCall) {
        if (getPermissionState(photosPermissionAlias) == PermissionState.GRANTED) {
            Thread { resolvePhotosInFolder(call) }.start()
        } else {
            call.resolve(JSObject().put("granted", false).put("photos", JSArray()))
        }
    }

    private fun resolvePhotosInFolder(call: PluginCall) {
        val bucketId = call.getString("bucketId")
        if (bucketId.isNullOrEmpty()) {
            call.reject("bucketId lipseste")
            return
        }
        try {
            val selection = "${MediaStore.Images.Media.BUCKET_ID} = ?"
            val args = arrayOf(bucketId)
            call.resolve(JSObject().put("granted", true).put("photos", queryPhotosAsJson(selection, args)))
        } catch (e: Exception) {
            call.reject("Nu am putut citi pozele din acest folder: ${e.message}", e)
        }
    }

    // ---- Clipuri video -------------------------------------------------------

    private val videosPermissionAlias: String
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) "videos33" else "photosLegacy"

    /**
     * Toate clipurile din galerie, fără să citească vreunul: adresa, mărimea,
     * durata, data, rezoluția și dosarul. Din ele aplicația găsește clipurile
     * duble, pe cele de o clipă (pornite din greșeală) și pe cele mai mari.
     */
    @PluginMethod
    fun listVideos(call: PluginCall) {
        if (getPermissionState(videosPermissionAlias) != PermissionState.GRANTED) {
            requestPermissionForAlias(videosPermissionAlias, call, "listVideosPermissionCallback")
            return
        }
        resolveVideos(call)
    }

    @PermissionCallback
    private fun listVideosPermissionCallback(call: PluginCall) {
        if (getPermissionState(videosPermissionAlias) == PermissionState.GRANTED) resolveVideos(call)
        else call.resolve(JSObject().put("granted", false).put("videos", JSArray()))
    }

    private fun resolveVideos(call: PluginCall) {
        Thread {
            try {
                val out = JSArray()
                val projection = arrayOf(
                    MediaStore.Video.Media._ID,
                    MediaStore.Video.Media.DISPLAY_NAME,
                    MediaStore.Video.Media.SIZE,
                    MediaStore.Video.Media.DURATION,
                    MediaStore.Video.Media.DATE_TAKEN,
                    MediaStore.Video.Media.DATE_ADDED,
                    MediaStore.Video.Media.WIDTH,
                    MediaStore.Video.Media.HEIGHT,
                    MediaStore.Video.Media.BUCKET_DISPLAY_NAME
                )
                context.contentResolver.query(
                    MediaStore.Video.Media.EXTERNAL_CONTENT_URI, projection, null, null,
                    "${MediaStore.Video.Media.DATE_ADDED} DESC"
                )?.use { c ->
                    val iId = c.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
                    val iName = c.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
                    val iSize = c.getColumnIndexOrThrow(MediaStore.Video.Media.SIZE)
                    val iDur = c.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION)
                    val iTaken = c.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_TAKEN)
                    val iAdded = c.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_ADDED)
                    val iW = c.getColumnIndexOrThrow(MediaStore.Video.Media.WIDTH)
                    val iH = c.getColumnIndexOrThrow(MediaStore.Video.Media.HEIGHT)
                    val iBucket = c.getColumnIndexOrThrow(MediaStore.Video.Media.BUCKET_DISPLAY_NAME)
                    while (c.moveToNext()) {
                        val id = c.getLong(iId)
                        val taken = c.getLong(iTaken).takeIf { it > 0 } ?: (c.getLong(iAdded) * 1000)
                        out.put(JSObject()
                            .put("uri", android.content.ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id).toString())
                            .put("name", c.getString(iName) ?: "")
                            .put("sizeBytes", c.getLong(iSize))
                            .put("durationMs", c.getLong(iDur))
                            .put("capturedAt", taken)
                            .put("width", c.getInt(iW))
                            .put("height", c.getInt(iH))
                            .put("folder", c.getString(iBucket) ?: ""))
                    }
                }
                call.resolve(JSObject().put("granted", true).put("videos", out))
            } catch (e: Exception) {
                call.reject("Nu am putut citi clipurile: ${e.message}", e)
            }
        }.start()
    }

    /** Miniatura unui clip (cadrul ales de Android), JPEG în base64. Android 10+. */
    @PluginMethod
    fun videoThumbnail(call: PluginCall) {
        val raw = call.getString("uri") ?: return call.reject("uri lipsește")
        val size = call.getInt("size") ?: 320
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return call.resolve(JSObject())
        Thread {
            try {
                val bmp = context.contentResolver.loadThumbnail(Uri.parse(raw), android.util.Size(size, size), null)
                val bytes = java.io.ByteArrayOutputStream()
                bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 78, bytes)
                bmp.recycle()
                call.resolve(JSObject().put("data", android.util.Base64.encodeToString(bytes.toByteArray(), android.util.Base64.NO_WRAP)))
            } catch (_: Exception) {
                call.resolve(JSObject())
            }
        }.start()
    }

    /**
     * „Cea mai clară poză din clip”: ~16 cadre luate la intervale egale (fără
     * prima și ultima secundă, de obicei mișcate), fiecare notat după claritate
     * (varianța laplacianului pe o copie mică, gri), iar cel mai clar se salvează
     * la rezoluția clipului în Pictures/Cherrypic/Cadre. Android 10+.
     */
    @PluginMethod
    fun bestVideoFrame(call: PluginCall) {
        val raw = call.getString("uri") ?: return call.reject("uri lipsește")
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return call.reject("Necesită Android 10+")
        Thread {
            val retriever = android.media.MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, Uri.parse(raw))
                val durationMs = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                val margin = if (durationMs > 3000) 1000L else 0L
                val span = (durationMs - 2 * margin).coerceAtLeast(1L)
                val samples = 16
                var bestAt = -1L
                var bestScore = -1.0
                for (i in 0 until samples) {
                    val atMs = margin + span * i / (samples - 1).coerceAtLeast(1)
                    val small = retriever.getScaledFrameAtTime(atMs * 1000, android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 256, 256) ?: continue
                    val score = sharpness(small)
                    small.recycle()
                    if (score > bestScore) { bestScore = score; bestAt = atMs }
                }
                if (bestAt < 0) return@Thread call.reject("Nu am putut citi cadrele clipului")
                // Cadrul exact (nu doar cel mai apropiat cadru-cheie), la rezoluția clipului.
                val frame = retriever.getFrameAtTime(bestAt * 1000, android.media.MediaMetadataRetriever.OPTION_CLOSEST)
                    ?: return@Thread call.reject("Nu am putut citi cadrul")
                val resolver = context.contentResolver
                val values = android.content.ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, "cherrypic-cadru-${System.currentTimeMillis()}.jpg")
                    put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                    put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Cherrypic/Cadre")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
                val dest = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                    ?: return@Thread call.reject("Nu am putut salva cadrul")
                resolver.openOutputStream(dest)?.use { out -> frame.compress(android.graphics.Bitmap.CompressFormat.JPEG, 95, out) }
                frame.recycle()
                values.clear()
                values.put(MediaStore.Images.Media.IS_PENDING, 0)
                resolver.update(dest, values, null, null)
                call.resolve(JSObject().put("uri", dest.toString()).put("atMs", bestAt))
            } catch (e: Exception) {
                call.reject("Nu am putut scoate cadrul: ${e.message}", e)
            } finally {
                runCatching { retriever.release() }
            }
        }.start()
    }

    /** Varianța laplacianului pe tonurile de gri: mare = muchii clare, mică = mișcat/neclar. */
    private fun sharpness(bmp: android.graphics.Bitmap): Double {
        val w = bmp.width
        val h = bmp.height
        if (w < 3 || h < 3) return 0.0
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val g = IntArray(w * h) { i -> val c = px[i]; ((c shr 16 and 255) * 299 + (c shr 8 and 255) * 587 + (c and 255) * 114) / 1000 }
        var sum = 0.0
        var sq = 0.0
        var n = 0
        for (y in 1 until h - 1) for (x in 1 until w - 1) {
            val i = y * w + x
            val lap = (4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]).toDouble()
            sum += lap; sq += lap * lap; n++
        }
        val mean = sum / n
        return sq / n - mean * mean
    }

    /**
     * „Anulează” după o mutare în coș: scoate pozele din coșul galeriei Android
     * (MediaStore.createTrashRequest cu `false`), prin dialogul sistemului.
     */
    @PluginMethod
    fun untrashPhotos(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return call.reject("Necesită Android 11+")
        val uris = (call.getArray("uris")?.toList<String>() ?: emptyList()).map { resolveToMediaUri(it) }
        if (uris.isEmpty()) return call.resolve(JSObject().put("cancelled", true).put("skippedUris", JSArray()))
        if (pendingDeleteCall != null) return call.reject("O altă operațiune cu coșul e în curs", "BUSY")
        try {
            val pending = MediaStore.createTrashRequest(context.contentResolver, uris, false)
            pendingDeleteCall = call
            pendingDeleteSkippedUris = emptyList()
            deleteLauncher.launch(IntentSenderRequest.Builder(pending.intentSender).build())
        } catch (e: Exception) {
            // Doar slotul acestui apel se golește — nu o ștergere aflată în curs (K3-2).
            if (pendingDeleteCall === call) pendingDeleteCall = null
            call.reject("Nu am putut scoate pozele din coș: ${e.message}", e)
        }
    }
}
