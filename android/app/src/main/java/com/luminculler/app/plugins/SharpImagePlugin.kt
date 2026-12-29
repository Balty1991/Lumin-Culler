package com.luminculler.app.plugins

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * O poză clară, la mărimea de care are nevoie ecranul, scrisă o dată în cache.
 *
 * DE CE. Raportat: miniaturile din galerie erau neclare, iar poza mare se vedea
 * neagră. Miniatura salvată la import are 256 px (StageOnePlugin, gândită
 * pentru analiză), iar galeria o arăta pe ~550 px reali. Pentru ecranul plin,
 * WebView-ul primea originalul (12–50 MP) direct prin URI și, pe unele
 * telefoane, nu-l putea decoda deloc — de aici negrul.
 *
 * Aici Android face decodarea, deja la mărimea cerută (ImageDecoder citește
 * doar cât trebuie și aplică orientarea EXIF), iar WebView-ul primește un JPEG
 * mic, din cache. A doua oară, fișierul e deja acolo.
 */
@CapacitorPlugin(name = "SharpImage")
class SharpImagePlugin : Plugin() {
    // Două fire: dalele clare ale galeriei (mici, rapide) nu mai stau la coadă una după alta.
    private val executor: java.util.concurrent.ExecutorService = java.util.concurrent.Executors.newFixedThreadPool(2) { r ->
        Thread(r, "Lumin-SharpImage").apply { isDaemon = true }
    }

    override fun handleOnDestroy() {
        executor.shutdown()
        super.handleOnDestroy()
    }

    private fun key(uri: String, size: Int): String {
        val digest = MessageDigest.getInstance("SHA-1").digest(uri.toByteArray())
        return digest.joinToString("") { "%02x".format(it) } + "_" + size
    }

    private fun decode(uri: Uri, size: Int): Bitmap? {
        val resolver = context.contentResolver
        // Nu miniatura sistemului (loadThumbnail): pe multe telefoane are ~512 px
        // oricât ceri, adică tot neclar pe o dală mare. Decodăm originalul direct
        // la mărimea cerută — JPEG-ul se citește sub-eșantionat, deci e rapid.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return runCatching {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
                    val w = info.size.width
                    val h = info.size.height
                    val scale = min(1f, size.toFloat() / max(w, h))
                    decoder.setTargetSize(max(1, (w * scale).roundToInt()), max(1, (h * scale).roundToInt()))
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                }
            }.getOrNull()
                // Unele poze (raportat: „Poza nu s-a putut deschide” în gumă/text) nu trec
                // prin ImageDecoder; calea veche, cu BitmapFactory + EXIF, le citește.
                ?: runCatching { decodeUri(context, uri, size) }.getOrNull()
        }
        // Android 8: aceeași decodare ca analiza, cu orientarea din EXIF (JPEG-ul scris mai jos n-o mai are).
        return runCatching { decodeUri(context, uri, size) }.getOrNull()
    }

    /** { uri, size, inline? } → { path, data? } — un JPEG cu latura cea mare ≤ size (data = base64, la cerere). */
    @PluginMethod
    fun render(call: PluginCall) {
        executor.ruleaza(call, "Poza clară n-a putut fi făcută") {
            val uri = call.getString("uri") ?: run { call.reject("Lipsește uri"); return@ruleaza }
            val size = (call.getInt("size") ?: 1080).coerceIn(128, 4096)
            val dir = File(context.cacheDir, "sharp").apply { mkdirs() }
            val file = File(dir, key(uri, size) + ".jpg")
            if (!file.exists() || file.length() == 0L) {
                val bitmap = decode(Uri.parse(uri), size) ?: run { call.reject("Poza nu s-a putut citi"); return@ruleaza }
                try {
                    // Nume propriu: două fire pot scrie aceeași poză deodată. Cu discul plin, compress întoarce
                    // `false`, fără excepție: poza pe jumătate rămânea în cache, ruptă, la fiecare deschidere.
                    val tmp = File(dir, file.name + "." + System.nanoTime() + ".tmp")
                    val whole = FileOutputStream(tmp).use { bitmap.compress(Bitmap.CompressFormat.JPEG, 88, it) }
                    if (!whole || !tmp.renameTo(file)) {
                        tmp.delete()
                        call.reject("Nu mai e loc pentru poza clară")
                        return@ruleaza
                    }
                } finally {
                    bitmap.recycle()
                }
            }
            val result = JSObject().put("path", file.absolutePath)
            // Plasă de siguranță: dacă WebView-ul nu poate citi fișierul din cache,
            // JS-ul cere aceeași poză direct, ca date.
            if (call.getBoolean("inline", false) == true) {
                result.put("data", Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
            }
            call.resolve(result)
        }
    }
}
