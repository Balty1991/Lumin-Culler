package com.luminculler.app.plugins

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Base64
import androidx.activity.result.ActivityResult
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Export in FOLDERE REALE pe Android, prin Storage Access Framework (SAF).
 *
 * Cerinta directa a utilizatorului ("la export folder, salveaza doar poza, nu
 * si folderul creat"): pana acum, singura cale de livrare pe Android era foaia
 * de partajare nativa (Share), care preda UN SINGUR fisier aplicatiei care il
 * primeste — aceea decide unde ajunge si cum se numeste, deci prefixul de
 * folder ("Ada/IMG_0001.jpg") era pur si simplu aruncat. Gruparea pe persoane/
 * scena supravietuia doar in arhiva .zip a exporturilor cu mai multe poze.
 *
 * Nici Filesystem-ul Capacitor nu ajuta: Directory.Documents/ExternalStorage
 * trec prin Environment.getExternalStoragePublicDirectory, blocat de scoped
 * storage pe Android 10+. SAF (ACTION_OPEN_DOCUMENT_TREE) e singura cale
 * prin care aplicatia poate scrie foldere reale intr-o locatie aleasa de
 * utilizator, fara NICIO permisiune de stocare declarata in manifest —
 * utilizatorul acorda accesul aratand exact folderul, o data per export.
 *
 * Rezultatul: pe Android exportul se comporta ca pe desktop (unde
 * showDirectoryPicker face deja exact asta) — alegi destinatia, iar pozele
 * ajung direct in subfoldere reale, fara foaie de partajare si fara dezarhivare.
 *
 * Deliberat NU foloseste androidx.documentfile (DocumentFile): ar fi o
 * dependinta Maven noua, imposibil de verificat din mediul in care a fost
 * scris acest cod (vezi nota despre maven.google.com din variables.gradle),
 * iar DocumentsContract e in SDK-ul de baza si acopera integral ce ne trebuie.
 */
@CapacitorPlugin(name = "FolderExport")
class FolderExportPlugin : Plugin() {

    // „Copia pozelor bune” (TreeCopy.kt): firul ei; „Oprește” vine pe firul punții, deci ajunge în mijlocul lotului.
    private val copyExecutor = pluginExecutor("CopiePoze")
    private val copyCancelled = AtomicBoolean(false)

    override fun handleOnDestroy() {
        copyCancelled.set(true)
        copyExecutor.shutdown()
        super.handleOnDestroy()
    }

    /**
     * Folderul ales mai e acolo și putem scrie în el? `reason`: „permission”, „gone” (card scos),
     * „readonly”. Întoarce și fișierele rămase neterminate de la noi (`leftovers`).
     */
    @PluginMethod
    fun checkTree(call: PluginCall) {
        val treeUri = call.getString("treeUri")?.let(Uri::parse) ?: return call.reject("treeUri is required")
        copyExecutor.ruleaza(call, "Nu am putut verifica folderul") {
            val s = TreeCopier(context).state(treeUri)
            val leftovers = JSArray()
            s.leftovers.forEach { leftovers.put(it) }
            val result = JSObject().put("ok", s.reason == null).put("name", s.name).put("onPhone", s.onPhone).put("leftovers", leftovers)
            s.reason?.let { result.put("reason", it) }
            s.label?.let { result.put("label", it) }
            s.free?.let { result.put("free", it) }
            call.resolve(result)
        }
    }

    /**
     * Un lot de poze, direct din galerie în folder: {treeUri, items: [{photoId, source, dir, name}]}.
     * Răspunde cu {results: [{photoId, uri, size, located} | {photoId, error}], stopped?}; după fiecare
     * poză trimite și evenimentul `treeCopy`, pentru bara de progres.
     */
    @PluginMethod
    fun copyToTree(call: PluginCall) {
        val treeUri = call.getString("treeUri")?.let(Uri::parse) ?: return call.reject("treeUri is required")
        val raw = call.getArray("items") ?: JSArray()
        val items = (0 until raw.length()).mapNotNull { i ->
            val o = raw.optJSONObject(i) ?: return@mapNotNull null
            val source = o.optString("source")
            val name = o.optString("name")
            if (source.isEmpty() || name.isEmpty()) null
            else TreeCopier.Item(o.optString("photoId"), source, o.optString("dir"), sanitizeFileName(name))
        }
        copyCancelled.set(false)
        copyExecutor.ruleaza(call, "Nu am putut copia pozele") {
            val batch = TreeCopier(context).copy(treeUri, items, { copyCancelled.get() }) { notifyListeners("treeCopy", copyResult(it)) }
            val results = JSArray()
            batch.results.forEach { results.put(copyResult(it)) }
            val result = JSObject().put("results", results)
            batch.stopped?.let { result.put("stopped", it) }
            call.resolve(result)
        }
    }

    private fun copyResult(r: TreeCopier.Result): JSObject {
        val o = JSObject().put("photoId", r.photoId)
        if (r.error != null) return o.put("error", r.error)
        return o.put("uri", r.uri).put("size", r.size).put("located", r.located)
    }

    /** Oprește lotul în curs; fișierul la jumătate se șterge, cele terminate rămân. */
    @PluginMethod
    fun cancelCopy(call: PluginCall) {
        copyCancelled.set(true)
        call.resolve()
    }

    /** Un singur folder: {treeUri, path} sau {treeUri, docUri}. Răspuns: {found, dirs: [{name, uri}], files: [{name, uri, size}]}. */
    @PluginMethod
    fun listTree(call: PluginCall) {
        val treeUri = call.getString("treeUri")?.let(Uri::parse) ?: return call.reject("treeUri is required")
        val path = call.getString("path") ?: ""
        val docUri = call.getString("docUri")?.let(Uri::parse)
        copyExecutor.ruleaza(call, "Nu am putut citi folderul") {
            val listing = TreeCopier(context).list(treeUri, path, docUri)
            val dirs = JSArray()
            listing.dirs.forEach { dirs.put(JSObject().put("name", it.name).put("uri", it.uri)) }
            val files = JSArray()
            listing.files.forEach { files.put(JSObject().put("name", it.name).put("uri", it.uri).put("size", it.size)) }
            call.resolve(JSObject().put("found", listing.found).put("dirs", dirs).put("files", files))
        }
    }

    /** Doar pentru un fișier început de noi și rămas neterminat; orice altă adresă e refuzată (TreeCopier.deleteLeftover). */
    @PluginMethod
    fun deleteDocument(call: PluginCall) {
        val uri = call.getString("uri")?.let(Uri::parse) ?: return call.reject("uri is required")
        copyExecutor.ruleaza(call, "Nu am putut șterge fișierul neterminat") {
            call.resolve(JSObject().put("deleted", TreeCopier(context).deleteLeftover(uri)))
        }
    }

    /**
     * Deschide selectorul de folder al sistemului. Rezolva mereu (nu respinge)
     * — o anulare e un rezultat normal, nu o eroare: `{ cancelled: true }`.
     */
    @PluginMethod
    fun pickDirectory(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
        }
        try {
            startActivityForResult(call, intent, "directoryPicked")
        } catch (e: ActivityNotFoundException) {
            // Telefoane fără aplicația „Fișiere”: spus, nu aplicație căzută.
            call.reject("Telefonul nu are un selector de foldere", "NO_PICKER", e)
        }
    }

    @ActivityCallback
    private fun directoryPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val treeUri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || treeUri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        try {
            // Permisiunea persistenta nu e strict necesara pentru exportul curent (o
            // folosim imediat, in aceeasi sesiune), dar o cerem ca o versiune viitoare
            // sa poata reutiliza destinatia fara sa mai intrebe. Unii provideri nu o
            // ofera — nu e motiv sa esueze exportul care oricum urmeaza sa scrie ACUM.
            context.contentResolver.takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        } catch (_: SecurityException) {
        }
        val rootDocUri = DocumentsContract.buildDocumentUriUsingTree(
            treeUri,
            DocumentsContract.getTreeDocumentId(treeUri)
        )
        call.resolve(
            JSObject()
                .put("cancelled", false)
                .put("treeUri", treeUri.toString())
                .put("rootDocUri", rootDocUri.toString())
        )
    }

    /**
     * Creeaza (sau regaseste) un subfolder si intoarce URI-ul lui de document.
     * Idempotent: doua exporturi in aceeasi destinatie refolosesc acelasi folder
     * "Ada" in loc sa creeze "Ada (1)", "Ada (2)" — createDocument singur ar
     * dezambiguiza numele la fiecare apel, exact ce NU vrem pentru foldere.
     */
    @PluginMethod
    fun ensureDirectory(call: PluginCall) {
        val treeUri = call.getString("treeUri")?.let(Uri::parse)
        val parentDocUri = call.getString("parentDocUri")?.let(Uri::parse)
        val name = call.getString("name")
        if (treeUri == null || parentDocUri == null || name.isNullOrEmpty()) {
            call.reject("treeUri, parentDocUri and name are required")
            return
        }
        try {
            val existing = findChildDirectory(context.contentResolver, treeUri, parentDocUri, name)
            val docUri = existing ?: DocumentsContract.createDocument(
                context.contentResolver,
                parentDocUri,
                DocumentsContract.Document.MIME_TYPE_DIR,
                name
            )
            if (docUri == null) {
                call.reject("Could not create folder '$name' in the chosen location")
                return
            }
            call.resolve(JSObject().put("docUri", docUri.toString()))
        } catch (e: Exception) {
            call.reject("Could not create folder '$name': ${e.message}", e)
        }
    }

    /**
     * Scrie un fisier in folderul dat. Coliziunile de nume sunt lasate in seama
     * SAF (createDocument dezambiguizeaza singur, ex. "IMG_0001 (1).jpg") — un
     * export nu trebuie sa suprascrie tacut fisiere preexistente ale utilizatorului.
     */
    @PluginMethod
    fun writeFile(call: PluginCall) {
        val parentDocUri = call.getString("parentDocUri")?.let(Uri::parse)
        val name = call.getString("name")
        val data = call.getString("data")
        val mime = call.getString("mime") ?: "application/octet-stream"
        if (parentDocUri == null || name.isNullOrEmpty() || data == null) {
            call.reject("parentDocUri, name and data are required")
            return
        }
        try {
            val bytes = Base64.decode(data, Base64.DEFAULT)
            val fileUri = DocumentsContract.createDocument(context.contentResolver, parentDocUri, mime, name)
            if (fileUri == null) {
                call.reject("Could not create file '$name' in the chosen location")
                return
            }
            try {
                context.contentResolver.openOutputStream(fileUri)?.use { it.write(bytes) }
                    ?: throw IllegalStateException("no output stream")
            } catch (e: Exception) {
                // Cardul plin sau scos: fișierul gol sau tăiat pe care tocmai l-am creat nu rămâne în folderul omului.
                runCatching { DocumentsContract.deleteDocument(context.contentResolver, fileUri) }
                throw e
            }
            call.resolve(JSObject().put("uri", fileUri.toString()))
        } catch (e: Exception) {
            call.reject("Could not write '$name': ${e.message}", e)
        }
    }

    /**
     * Copiază poze în Pictures/Cherrypic/<album>. Sursa (content:// din galerie)
     * nu se șterge și nu se redenumește. Un eșec la o poză nu oprește restul.
     */
    @PluginMethod
    fun copyIntoLuminAlbum(call: PluginCall) {
        val album = sanitizeAlbum(call.getString("album"))
        val uris = call.getArray("uris")?.toList<String>() ?: emptyList()
        val names = call.getArray("names")?.toList<String>() ?: emptyList()
        // Android 8–9: fără RELATIVE_PATH, copia se scrie direct în Pictures, iar pentru asta trebuie o permisiune pe
        // care aplicația nu o cere. Fiecare poză eșua în tăcere, iar omul vedea „Gata: 0 poze”. Spus pe față.
        val blocked = cannotWriteAlbums(Build.VERSION.SDK_INT, context.checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED)
        if (blocked || uris.isEmpty()) {
            call.resolve(JSObject().put("copied", 0).put("skipped", uris.size).put("failed", JSArray(uris.indices.toList())).put("blocked", blocked))
            return
        }
        Thread {
            // Firul se încheie mereu (Muse val 11, K3-5): o excepție pe o poză o sare; una în afara
            // buclei respinge apelul — altfel exportul rămânea „în lucru” la nesfârșit.
            try {
                var copied = 0
                // Locul fiecărei poze necopiate: doar ele se mai încearcă data viitoare.
                val failed = JSArray()
                val used = HashSet<String>()
                for (i in uris.indices) {
                    val raw = uris[i]
                    val name = uniqueName(sanitizeFileName(names.getOrNull(i) ?: "poza.jpg"), used)
                    val source = try {
                        Uri.parse(raw)
                    } catch (_: Exception) {
                        null
                    }
                    val ok = source != null && runCatching { copyOne(source, album, name) }.getOrDefault(false)
                    if (ok) copied++ else failed.put(i)
                }
                call.resolve(JSObject().put("copied", copied).put("skipped", failed.length()).put("failed", failed).put("blocked", false))
            } catch (e: Exception) {
                call.reject("Nu am putut copia albumul: ${e.message}", e)
            }
        }.start()
    }

    private fun copyOne(source: Uri, album: String, displayName: String): Boolean {
        val resolver = context.contentResolver
        val lower = displayName.lowercase()
        // Mini-filmul din serie e video: merge în Movies/Cherrypic, în colecția de video.
        val isVideo = lower.endsWith(".mp4") || lower.endsWith(".webm")
        val mime = resolver.getType(source)
            ?: if (lower.endsWith(".mp4")) "video/mp4" else if (lower.endsWith(".webm")) "video/webm" else "image/jpeg"
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, if (isVideo) "Movies/Cherrypic/$album" else "Pictures/Cherrypic/$album")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val collection = if (isVideo) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            val dest = resolver.insert(collection, values) ?: return false
            return try {
                val input = resolver.openInputStream(source) ?: throw IllegalStateException("sursa")
                val output = resolver.openOutputStream(dest) ?: throw IllegalStateException("copia")
                input.use { inn -> output.use { out -> inn.copyTo(out) } }
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                resolver.update(dest, values, null, null)
                true
            } catch (_: Exception) {
                resolver.delete(dest, null, null)
                false
            }
        }
        return try {
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Cherrypic/$album")
            if (!dir.exists() && !dir.mkdirs()) return false
            val out = File(dir, displayName)
            resolver.openInputStream(source)?.use { input ->
                out.outputStream().use { output -> input.copyTo(output) }
            } ?: return false
            MediaScannerConnection.scanFile(context, arrayOf(out.absolutePath), arrayOf(mime), null)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun sanitizeAlbum(raw: String?): String {
        val cleaned = (raw ?: "").replace(Regex("""[\\/:*?"<>|]"""), " ").replace(Regex("\\s+"), " ").trim()
        return if (cleaned.isEmpty()) "Album" else cleaned.take(40)
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("""[\\/:*?"<>|]"""), "_").trim()
        if (cleaned.isEmpty()) return "poza.jpg"
        if (cleaned.length <= 80) return cleaned
        // Numele lung se scurtează din corp: fără extensie, poza nu s-ar mai deschide.
        val ext = cleaned.substringAfterLast('.', "").take(8)
        return if (ext.isEmpty()) cleaned.take(80) else cleaned.take(79 - ext.length) + "." + ext
    }

    private fun uniqueName(name: String, used: MutableSet<String>): String {
        if (used.add(name)) return name
        val dot = name.lastIndexOf('.')
        val stem = if (dot > 0) name.substring(0, dot) else name
        val ext = if (dot > 0) name.substring(dot) else ""
        var n = 2
        while (true) {
            val next = "$stem ($n)$ext"
            if (used.add(next)) return next
            n++
        }
    }
}

/** Până la Android 9, albumele din Pictures se scriu doar cu permisiunea veche de scriere; de la 10 trec prin MediaStore. */
internal fun cannotWriteAlbums(sdk: Int, mayWrite: Boolean): Boolean = sdk < Build.VERSION_CODES.Q && !mayWrite
