package com.luminculler.app.plugins

import android.Manifest
import android.content.ContentResolver
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.AssetFileDescriptor
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.os.storage.StorageManager
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.MediaStore
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileDescriptor
import java.io.FileOutputStream
import java.io.IOException

/**
 * „Copia pozelor bune” pe card SD, stick sau într-un folder ales de om (Storage Access Framework).
 *
 * Fișierul trece direct din galerie în folder, pe telefon, fără să intre în WebView. O poză e
 * „copiată” doar dacă s-au scris toți octeții sursei, sistemul i-a pus pe suport (fsync) și folderul
 * raportează aceeași mărime. Nimic de pe card nu se șterge, în afară de fișierul pe care tocmai îl
 * scriam noi și care a rămas neterminat (jurnalul de mai jos ține minte exact care).
 */
object TreeCopyRules {
    /** `expected`/`onDest` < 0 = mărimea nu se poate afla de la sursă / de la folder. */
    fun complete(expected: Long, written: Long, onDest: Long): Boolean =
        written > 0 && (expected < 0 || written == expected) && (onDest < 0 || onDest == written)

    /** Bucățile unei căi relative; „..” și bucățile goale nu ies niciodată din folderul ales. */
    fun segments(path: String): List<String> =
        path.split('/').map { it.trim() }.filter { it.isNotEmpty() && it != "." && it != ".." }

    /** Spațiul plin, după eroare (ENOSPC, oriunde în lanț) sau după ce a mai rămas liber pe suport. */
    fun full(error: Throwable?, free: Long?, needed: Long): Boolean {
        var e = error
        var guard = 0
        while (e != null && guard++ < 8) {
            val m = e.message ?: ""
            if (m.contains("ENOSPC") || m.contains("No space left", ignoreCase = true)) return true
            e = e.cause
        }
        return free != null && free < maxOf(needed, 1_000_000L)
    }

    /** Un rând din jurnalul fișierelor neterminate: mărimea așteptată și adresa. */
    fun journalLine(expected: Long, uri: String): String = "$expected|$uri"

    fun journalParse(line: String): Pair<Long, String>? {
        val cut = line.indexOf('|')
        if (cut <= 0) return null
        val size = line.substring(0, cut).toLongOrNull() ?: return null
        return size to line.substring(cut + 1)
    }

    /** Se șterge doar un fișier din jurnal care chiar e neterminat; unul întreg rămâne. */
    fun mayDelete(expected: Long, actual: Long): Boolean = expected < 0 || actual < 0 || actual != expected
}

/** Un subfolder după nume. `ignoreCase`: cardurile FAT nu deosebesc „cherrypic” de „Cherrypic”. */
internal fun findChildDirectory(resolver: ContentResolver, treeUri: Uri, parentDocUri: Uri, name: String, ignoreCase: Boolean = false): Uri? {
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, DocumentsContract.getDocumentId(parentDocUri))
    val projection = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE)
    resolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
        while (cursor.moveToNext()) {
            if (cursor.getString(2) == Document.MIME_TYPE_DIR && cursor.getString(1).equals(name, ignoreCase)) {
                return DocumentsContract.buildDocumentUriUsingTree(treeUri, cursor.getString(0))
            }
        }
    }
    return null
}

class TreeCopier(private val context: Context) {
    class Item(val photoId: String, val source: String, val dir: String, val name: String)

    /** `error`: „source” (poza nu se poate citi de pe telefon) sau „write”. `located` = fără locul scos din EXIF. */
    class Result(val photoId: String, val uri: String? = null, val size: Long = 0, val error: String? = null, val located: Boolean = true)

    /** `stopped`: „cancelled”, „gone”, „permission”, „readonly”, „full”, „failed” sau null (lotul s-a terminat). */
    class Batch(val results: List<Result>, val stopped: String?)

    class State(
        val reason: String?, val name: String, val label: String?, val onPhone: Boolean, val free: Long?, val leftovers: List<String>
    )

    class Entry(val name: String, val uri: String, val size: Long)
    class Listing(val found: Boolean, val dirs: List<Entry>, val files: List<Entry>)

    private class Cancelled : Exception()

    private val resolver: ContentResolver = context.contentResolver
    private val journal = context.getSharedPreferences("cherrypic_tree_copy", Context.MODE_PRIVATE)

    // ── Folderul ales ──

    fun state(treeUri: Uri): State {
        val treeId = DocumentsContract.getTreeDocumentId(treeUri)
        val volume = treeId.substringBefore(':')
        val local = treeUri.authority == EXTERNAL_STORAGE
        var name = ""
        val reason = try {
            resolver.query(rootOf(treeUri), arrayOf(Document.COLUMN_DISPLAY_NAME, Document.COLUMN_FLAGS), null, null, null).use { c ->
                if (c == null || !c.moveToFirst()) "gone"
                else {
                    name = c.getString(0) ?: ""
                    if (c.getInt(1) and Document.FLAG_DIR_SUPPORTS_CREATE == 0) "readonly" else null
                }
            }
        } catch (_: SecurityException) {
            "permission"
        } catch (_: Exception) {
            "gone"
        }
        val onPhone = (local && (volume == "primary" || volume == "home")) || treeUri.authority == DOWNLOADS
        return State(
            reason, name,
            if (local && !onPhone) volumeLabel(volume) else null,
            onPhone,
            if (reason == null && (local || onPhone)) freeBytes(if (onPhone) null else volume) else null,
            leftovers(treeUri)
        )
    }

    private fun rootOf(treeUri: Uri): Uri =
        DocumentsContract.buildDocumentUriUsingTree(treeUri, DocumentsContract.getTreeDocumentId(treeUri))

    private fun volumeLabel(uuid: String): String? = runCatching {
        val storage = context.getSystemService(Context.STORAGE_SERVICE) as StorageManager
        storage.storageVolumes.firstOrNull { it.uuid.equals(uuid, ignoreCase = true) }?.getDescription(context)
    }.getOrNull()

    /** Cât loc mai e. Unele telefoane nu lasă citirea pentru un stick: atunci null, nu zero. */
    private fun freeBytes(volume: String?): Long? = runCatching {
        val path = if (volume == null) Environment.getExternalStorageDirectory() else File("/storage/$volume")
        val stat = StatFs(path.path)
        if (stat.totalBytes > 0) stat.availableBytes else null
    }.getOrNull()

    // ── Listarea, câte un folder o dată ──

    /** Conținutul unui folder: după adresă (din listarea de dinainte) sau după calea față de folderul ales. */
    fun list(treeUri: Uri, path: String, docUri: Uri?): Listing {
        var parent = docUri ?: rootOf(treeUri)
        if (docUri == null) {
            for (part in TreeCopyRules.segments(path)) {
                parent = findChildDirectory(resolver, treeUri, parent, part, ignoreCase = true) ?: return Listing(false, emptyList(), emptyList())
            }
        }
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, DocumentsContract.getDocumentId(parent))
        val dirs = ArrayList<Entry>()
        val files = ArrayList<Entry>()
        val projection = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE)
        // Fără răspuns nu înseamnă „gol”: altfel tot ce e deja pe card s-ar copia încă o dată.
        val cursor = resolver.query(children, projection, null, null, null) ?: throw IOException("listare")
        cursor.use { c ->
            while (c.moveToNext()) {
                val uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, c.getString(0)).toString()
                val name = c.getString(1) ?: continue
                if (c.getString(2) == Document.MIME_TYPE_DIR) dirs.add(Entry(name, uri, 0))
                else files.add(Entry(name, uri, if (c.isNull(3)) -1L else c.getLong(3)))
            }
        }
        return Listing(true, dirs, files)
    }

    // ── Copierea ──

    fun copy(treeUri: Uri, items: List<Item>, cancelled: () -> Boolean, onDone: (Result) -> Unit): Batch {
        val results = ArrayList<Result>()
        val dirs = HashMap<String, Uri>()
        val canLocate = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_MEDIA_LOCATION) == PackageManager.PERMISSION_GRANTED
        var failedInRow = 0
        for (item in items) {
            if (cancelled()) return Batch(results, "cancelled")
            val opened = openSource(Uri.parse(item.source), canLocate)
            if (opened == null) {
                results.add(Result(item.photoId, error = "source").also(onDone))
                continue
            }
            val (source, located) = opened
            val expected = source.length
            try {
                val parent = dirs.getOrPut(item.dir) { ensurePath(treeUri, item.dir) }
                val (uri, size) = copyOne(source, expected, parent, item.name, cancelled)
                failedInRow = 0
                results.add(Result(item.photoId, uri.toString(), size, located = located).also(onDone))
            } catch (_: Cancelled) {
                return Batch(results, "cancelled")
            } catch (e: Exception) {
                val now = state(treeUri)
                if (now.reason != null) return Batch(results, now.reason)
                if (TreeCopyRules.full(e, now.free, expected)) return Batch(results, "full")
                dirs.remove(item.dir)
                results.add(Result(item.photoId, error = "write").also(onDone))
                // Una singură poate fi o poză cu probleme; mai multe la rând înseamnă că folderul nu mai primește.
                if (++failedInRow >= MAX_FAILED_IN_ROW) return Batch(results, "failed")
            } finally {
                runCatching { source.close() }
            }
        }
        return Batch(results, null)
    }

    /**
     * Sursa, cu tot cu locul din EXIF când avem voie (Android 10+ îl scoate din fișierul servit
     * aplicațiilor; vezi photoLocations din MediaLibraryPlugin.kt). Fără voie, poza se copiază fără loc.
     */
    private fun openSource(raw: Uri, canLocate: Boolean): Pair<AssetFileDescriptor, Boolean>? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && canLocate) {
            val original = runCatching {
                val media = if (raw.authority == MediaStore.AUTHORITY) raw else (MediaStore.getMediaUri(context, raw) ?: raw)
                resolver.openAssetFileDescriptor(MediaStore.setRequireOriginal(media), "r")
            }.getOrNull()
            if (original != null) return original to true
        }
        val plain = runCatching { resolver.openAssetFileDescriptor(raw, "r") }.getOrNull() ?: return null
        return plain to (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q)
    }

    private fun ensurePath(treeUri: Uri, dir: String): Uri {
        var parent = rootOf(treeUri)
        for (part in TreeCopyRules.segments(dir)) {
            parent = findChildDirectory(resolver, treeUri, parent, part, ignoreCase = true)
                ?: DocumentsContract.createDocument(resolver, parent, Document.MIME_TYPE_DIR, part)
                ?: throw IOException("folder")
        }
        return parent
    }

    private fun copyOne(source: AssetFileDescriptor, expected: Long, parent: Uri, name: String, cancelled: () -> Boolean): Pair<Uri, Long> {
        // Tipul vine din extensie: dacă nu se potrivesc, providerul mai lipește una („IMG.jpg.heic”).
        val ext = name.substringAfterLast('.', "").lowercase()
        val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        // Un nume ocupat nu se suprascrie niciodată: providerul alege altul („IMG (1).jpg”).
        val doc = DocumentsContract.createDocument(resolver, parent, mime, name) ?: throw IOException("fișier")
        remember(expected, doc)
        try {
            val written = write(source, doc, cancelled)
            if (!TreeCopyRules.complete(expected, written, sizeOf(doc))) throw IOException("mărime diferită")
            forget(doc)
            return doc to written
        } catch (e: Exception) {
            // Dacă și ștergerea eșuează (cardul scos), jurnalul îl ține minte pentru data viitoare.
            if (runCatching { DocumentsContract.deleteDocument(resolver, doc) }.getOrDefault(false)) forget(doc)
            throw e
        }
    }

    private fun write(source: AssetFileDescriptor, doc: Uri, cancelled: () -> Boolean): Long {
        val target = resolver.openFileDescriptor(doc, "w") ?: throw IOException("scriere")
        return target.use { fd ->
            val out = FileOutputStream(fd.fileDescriptor)
            var total = 0L
            source.createInputStream().use { input ->
                val buffer = ByteArray(BUFFER)
                while (true) {
                    if (cancelled()) throw Cancelled()
                    val n = input.read(buffer)
                    if (n < 0) break
                    out.write(buffer, 0, n)
                    total += n
                }
            }
            sync(fd.fileDescriptor)
            total
        }
    }

    /** Pe suport, nu doar în memorie: un card scos imediat după „gata” trebuie să aibă poza. */
    private fun sync(fd: FileDescriptor) {
        try {
            Os.fsync(fd)
        } catch (e: ErrnoException) {
            // Un provider care servește o conductă, nu un fișier, nu are ce sincroniza.
            if (e.errno != OsConstants.EINVAL && e.errno != OsConstants.ENOSYS) throw IOException(e.message, e)
        }
    }

    private fun sizeOf(doc: Uri): Long =
        resolver.query(doc, arrayOf(Document.COLUMN_SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else -1L
        } ?: -1L

    // ── Fișierul neterminat ──

    private fun lines(): Set<String> = journal.getStringSet(OPEN, emptySet()) ?: emptySet()

    /** `commit`, nu `apply`: dacă aplicația moare în mijlocul scrierii, rândul trebuie să fie deja pe disc. */
    private fun remember(expected: Long, doc: Uri) {
        journal.edit().putStringSet(OPEN, lines() + TreeCopyRules.journalLine(expected, doc.toString())).commit()
    }

    private fun forget(doc: Uri) {
        val uri = doc.toString()
        journal.edit().putStringSet(OPEN, lines().filterNot { TreeCopyRules.journalParse(it)?.second == uri }.toSet()).commit()
    }

    private fun leftovers(treeUri: Uri): List<String> =
        lines().mapNotNull { TreeCopyRules.journalParse(it)?.second }.filter { it.startsWith("$treeUri/") }

    /**
     * Șterge un fișier rămas neterminat. Refuză orice adresă care nu e în jurnalul nostru și lasă pe loc
     * fișierul care are, de fapt, mărimea întreagă. Se cheamă după ce folderul a răspuns la `state`.
     */
    fun deleteLeftover(doc: Uri): Boolean {
        val expected = lines().mapNotNull { TreeCopyRules.journalParse(it) }.firstOrNull { it.second == doc.toString() }?.first
            ?: return false
        val actual = try {
            resolver.query(doc, arrayOf(Document.COLUMN_SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) (if (c.isNull(0)) -1L else c.getLong(0)) else null
            }
        } catch (_: SecurityException) {
            return false
        } catch (_: Exception) {
            null
        }
        // Nu mai există (șters de om sau de noi, chiar înainte să moară aplicația): gata.
        if (actual == null || !TreeCopyRules.mayDelete(expected, actual)) {
            forget(doc)
            return false
        }
        val deleted = runCatching { DocumentsContract.deleteDocument(resolver, doc) }.getOrDefault(false)
        if (deleted) forget(doc)
        return deleted
    }

    private companion object {
        const val EXTERNAL_STORAGE = "com.android.externalstorage.documents"
        const val DOWNLOADS = "com.android.providers.downloads.documents"
        const val OPEN = "open"
        const val BUFFER = 256 * 1024
        const val MAX_FAILED_IN_ROW = 5
    }
}
