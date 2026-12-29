package com.luminculler.app.plugins

import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.storage.StorageManager
import android.provider.MediaStore
import java.io.File

/**
 * Pozele de pe cardul SD. Cu cardul scos (sau demontat o clipă la pornire), galeria telefonului răspunde ca
 * și cum pozele de pe el ar fi fost șterse, iar aplicația le uita după opt secunde, cu tot cu ce hotărâse
 * omul despre ele și cu locul lor din albume. Ținem minte ce poză stă pe ce card: ce lipsește odată cu
 * cardul nu e șters. Și când se întoarce cu alt număr în galerie (Android 8–9 le numerotează din nou, iar
 * cele mai noi după o săptămână fără card), poza se regăsește după cale.
 */
internal object CardPhotos {
    const val PHONE = "external_primary"

    /** `gone`: chiar șterse. `moved`: aceeași poză, alt număr în galerie. Restul nu se știe, deci rămân. */
    class Verdict(val gone: Set<Long>, val moved: Map<Long, Long>)

    /** „/storage/1A2B-3C4D/DCIM/a.jpg” → „1a2b-3c4d”; memoria telefonului → PHONE. */
    fun volumeOf(path: String?): String {
        val v = path?.takeIf { it.startsWith("/storage/") }?.removePrefix("/storage/")?.substringBefore('/')?.lowercase() ?: return PHONE
        return if (v.isEmpty() || v == "emulated" || v == "self") PHONE else v
    }

    /** Poza stă pe un card care nu e acum în telefon. */
    fun isAway(path: String?, mounted: Set<String>): Boolean = path != null && volumeOf(path) !in mounted

    /**
     * `known`: pozele de pe card văzute până acum (număr → cale). `cardAway`: un card scos de curând, deci o
     * poză despre care nu știm unde stătea poate fi pe el.
     */
    fun judge(
        missing: Collection<Long>, known: Map<Long, String>, mounted: Set<String>, cardAway: Boolean,
        idsAt: (List<String>) -> Map<String, Long>, exists: (String) -> Boolean
    ): Verdict {
        // Nici memoria telefonului nu e la locul ei (telefonul abia pornește): nu spunem nimic.
        if (PHONE !in mounted) return Verdict(emptySet(), emptyMap())
        val gone = HashSet<Long>()
        val onCard = LinkedHashMap<Long, String>()
        for (id in missing) {
            val path = known[id]
            if (path == null) { if (!cardAway) gone.add(id) } else if (!isAway(path, mounted)) onCard[id] = path
        }
        val found = if (onCard.isEmpty()) emptyMap() else idsAt(onCard.values.toList())
        val moved = HashMap<Long, Long>()
        for ((id, path) in onCard) {
            val now = found[path]
            // Fișierul e pe card, dar galeria încă nu l-a citit: așteptăm.
            if (now != null) moved[id] = now else if (!exists(path)) gone.add(id)
        }
        return Verdict(gone, moved)
    }

    fun line(id: Long, path: String): String = "$id\t$path"
    fun parse(line: String): Pair<Long, String>? {
        val id = line.substringBefore('\t', "").toLongOrNull() ?: return null
        val path = line.substringAfter('\t')
        return if (path.isEmpty()) null else id to path
    }

    // ── Telefonul ────────────────────────────────────────────────────────────

    private fun file(context: Context) = File(context.filesDir, "card-photos.txt")

    fun load(context: Context): HashMap<Long, String> {
        val out = HashMap<Long, String>()
        runCatching { file(context).takeIf { it.exists() }?.forEachLine { l -> parse(l)?.let { out[it.first] = it.second } } }
        return out
    }

    fun save(context: Context, known: Map<Long, String>) {
        runCatching {
            val tmp = File(context.filesDir, "card-photos.tmp")
            tmp.bufferedWriter().use { w -> for ((id, path) in known) if ('\n' !in path) { w.write(line(id, path)); w.write("\n") } }
            tmp.renameTo(file(context))
        }
    }

    private fun volumes(context: Context) =
        (context.getSystemService(Context.STORAGE_SERVICE) as? StorageManager)?.storageVolumes ?: emptyList()

    /** Memoria telefonului și cardurile care se pot citi acum. */
    fun mounted(context: Context): Set<String> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return MediaStore.getExternalVolumeNames(context)
        return volumes(context).filter { it.state == Environment.MEDIA_MOUNTED || it.state == Environment.MEDIA_MOUNTED_READ_ONLY }
            .mapNotNull { if (it.isPrimary) PHONE else it.uuid?.lowercase() }.toSet()
    }

    /** Un card văzut de curând nu mai e acum la locul lui. */
    fun cardAway(context: Context, mounted: Set<String> = mounted(context)): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) return !mounted.containsAll(MediaStore.getRecentExternalVolumeNames(context))
        return volumes(context).any { v -> !v.isPrimary && v.uuid?.lowercase()?.let { it !in mounted } == true }
    }
}
