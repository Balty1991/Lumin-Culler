package com.luminculler.app.plugins

import android.content.Context
import com.google.mediapipe.tasks.core.BaseOptions
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.ByteBuffer

/**
 * Modelele MediaPipe, dintr-un fișier care nu se mai rescrie niciodată.
 *
 * Căderea din 29 dec. (SIGBUS în libmediapipe_tasks_vision_jni.so, 4.0.3, Android 14): cu numele modelului din
 * pachet, MediaPipe îl copiază într-un fișier din cache la FIECARE pornire a unui model, golindu-l întâi, fără să se
 * uite dacă altcineva îl folosește. Iar modelul se citește direct din fișier, cât timp rulează. Modelul fețelor e
 * folosit din trei locuri, pe fire diferite (analiza, „Trimite protejat”, amprenta feței): al doilea care pornea
 * scurta fișierul sub primul, iar Android omora aplicația. Cu o cale întreagă, MediaPipe deschide fișierul așa cum e.
 */
internal object ModelFile {
    /** Copia modelului, făcută o singură dată pe versiune: scrisă alături, apoi pusă la locul ei dintr-o mișcare. */
    @Synchronized
    fun stable(dir: File, version: String, name: String, open: () -> InputStream): File {
        val target = File(dir, "$version-$name")
        if (target.length() > 0) return target
        dir.mkdirs()
        // Copiile versiunii dinainte. Ștergerea nu scurtează fișierul: cine îl mai citea îl citește până la capăt.
        dir.listFiles()?.forEach { if (!it.name.startsWith("$version-") || it.name.endsWith(PART)) it.delete() }
        val part = File(dir, target.name + PART)
        try {
            FileOutputStream(part).use { out -> open().use { it.copyTo(out) }; out.fd.sync() }
            if (part.length() == 0L || !part.renameTo(target)) throw java.io.IOException("Modelul $name nu s-a putut pregăti")
        } finally {
            part.delete()
        }
        return target
    }

    private const val PART = ".part"

    fun into(options: BaseOptions.Builder, context: Context, name: String): BaseOptions.Builder {
        val file = runCatching {
            val version = context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime.toString()
            stable(File(context.noBackupFilesDir, "mediapipe"), version, name) { context.assets.open(name) }
        }.getOrNull()
        if (file != null) return options.setModelAssetPath(file.absolutePath)
        // Fără loc pe telefon: din memorie. Mai mult RAM, dar niciun fișier care să se schimbe sub model.
        val bytes = context.assets.open(name).use { it.readBytes() }
        return options.setModelAssetBuffer(ByteBuffer.allocateDirect(bytes.size).put(bytes).apply { rewind() })
    }
}

/** Modelul din pachet, prin copia lui stabilă (ModelFile). Niciun `setModelAssetPath` cu numele din pachet. */
internal fun BaseOptions.Builder.model(context: Context, name: String): BaseOptions.Builder = ModelFile.into(this, context, name)
