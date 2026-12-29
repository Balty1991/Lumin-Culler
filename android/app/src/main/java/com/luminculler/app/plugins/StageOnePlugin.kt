package com.luminculler.app.plugins

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.MediaStore
import android.util.Base64
import android.util.Size
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Etapa 1 a scanării: decodare redusă + dHash, din content://.
 *
 * Fișierul original nu trece puntea Capacitor. BitmapFactory subeșantionează
 * la citire (inSampleSize), deci un cadru de 12 MP nu e decodat la rezoluție
 * plină doar ca să i se calculeze o amprentă de 9×8.
 *
 * dHash-ul trebuie să coincidă cu src/core/dhash.ts: 9×8, luma 0.299/0.587/0.114,
 * bitul e 1 când pixelul din stânga e mai luminos decât cel din dreapta.
 */
@CapacitorPlugin(name = "StageOne")
class StageOnePlugin : Plugin() {
    private val executor = pluginExecutor("StageOne", fundal = true)
    // Două fire, cu prioritate de fundal: un fir Java nou pornește cu prioritatea normală
    // (nu o moștenește pe a executorului), iar 4 fire la egalitate cu firul care desenează
    // țineau ecranul ocupat la fiecare 8 poze (auditul de performanță).
    @Volatile private var pool: ExecutorService = newPool()

    private fun newPool(): ExecutorService = Executors.newFixedThreadPool(2) { runnable ->
        Thread({
            if (!AnalysisPriority.plina) android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND)
            runnable.run()
        }, "Lumin-StageOne-batch").apply { isDaemon = true }
    }

    // O poză al cărei decodor nativ nu se mai întoarce (raportul Muse val 2, S8-1) ținea pe
    // loc lotul întreg și, cu pool-ul de 2 fire ocupat, toate loturile de după. Acum fiecare
    // poză are un plafon; la expirare poza e ținută minte (cererile următoare pentru ea pică
    // imediat) și pool-ul blocat e înlocuit cu unul nou.
    private val poisoned: MutableSet<String> = ConcurrentHashMap.newKeySet()

    private fun replacePool(stuck: ExecutorService) {
        synchronized(this) {
            if (pool === stuck) {
                pool = newPool()
                // Sarcinile care n-au apucat să pornească sunt anulate explicit: altfel
                // get() pe ele ar aștepta la nesfârșit după un pool oprit.
                stuck.shutdownNow().forEach { (it as? Future<*>)?.cancel(false) }
            }
        }
    }

    /** Momentul în care a pornit efectiv fiecare poză (nu cel în care a intrat în coadă). */
    private val startedAt = ConcurrentHashMap<String, Long>()

    private fun submitFingerprint(owner: ExecutorService, raw: String): Future<JSObject> =
        owner.submit<JSObject> {
            startedAt[raw] = System.nanoTime()
            try { fingerprintUri(Uri.parse(raw)) } finally { startedAt.remove(raw) }
        }

    /**
     * Amprenta unei poze cu plafon de timp, socotit de când a pornit decodarea ei: pe un
     * telefon lent, o poză care așteaptă la coadă după altele nu e o poză blocată.
     * Aruncă la eșec sau la expirare.
     */
    private fun fingerprintBounded(raw: String, task: Future<JSObject>, owner: ExecutorService): JSObject {
        val limitNs = TimeUnit.SECONDS.toNanos(PER_PHOTO_TIMEOUT_S)
        while (true) {
            try {
                return task.get(1, TimeUnit.SECONDS)
            } catch (_: TimeoutException) {
                val started = startedAt[raw] ?: continue
                if (System.nanoTime() - started < limitNs) continue
                task.cancel(true)
                poisoned.add(raw)
                replacePool(owner)
                throw IllegalStateException("Poza a blocat decodarea: $raw")
            }
        }
    }

    override fun handleOnDestroy() {
        pool.shutdown()
        executor.shutdown()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun fingerprint(call: PluginCall) {
        val raw = call.getString("imageUri")
        if (raw.isNullOrBlank()) {
            call.reject("imageUri lipsește")
            return
        }
        if (raw in poisoned) {
            call.reject("Poza a blocat decodarea mai devreme")
            return
        }
        executor.ruleaza(call, "Stage one failed") {
            val owner = pool
            val task = submitFingerprint(owner, raw)
            call.resolve(fingerprintBounded(raw, task, owner))
        }
    }

    @PluginMethod
    fun fingerprintBatch(call: PluginCall) {
        val arr = call.getArray("imageUris")
        if (arr == null) {
            call.reject("imageUris lipsește")
            return
        }
        val uris = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val value = arr.optString(i)
            if (value.isNotBlank()) uris.add(value)
        }
        executor.ruleaza(call, "Stage one batch failed") {
            // O poză care pică sau expiră lasă un element gol (fără dHash): partea TS o
            // reîncearcă singură, pe drumul per poză, iar restul lotului intră normal.
            var owner = pool
            val tasks = uris.map { raw -> if (raw in poisoned) null else submitFingerprint(owner, raw) }.toMutableList()
            val items = JSArray()
            for (i in uris.indices) {
                var task = tasks[i]
                if (task != null && task.isCancelled && uris[i] !in poisoned) {
                    // Pool-ul vechi a fost înlocuit după o expirare: poza n-a apucat să ruleze.
                    owner = pool
                    task = submitFingerprint(owner, uris[i])
                    tasks[i] = task
                }
                val item = try {
                    if (task == null) JSObject() else fingerprintBounded(uris[i], task, owner)
                } catch (_: Exception) {
                    JSObject()
                }
                if (owner !== pool) owner = pool
                items.put(item)
            }
            call.resolve(JSObject().apply { put("items", items) })
        }
    }

    /**
     * Miniatura MediaStore e deja orientată și decodată de sistem (de obicei
     * ~512 px). Evită citirea JPEG-ului de 12 MP doar pentru amprentă.
     * Dimensiunea reală vine din coloanele WIDTH/HEIGHT, nu din miniatură.
     */
    private fun systemThumb(uri: Uri): Bitmap? {
        // loadThumbnail există abia de la Android 10; pe 8–9 arunca NoSuchMethodError (nu Exception)
        // și nicio poză nu primea amprenta aici. Fără miniatură, decodarea de mai jos o face.
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.Q) return null
        return try {
            context.contentResolver.loadThumbnail(uri, Size(PREVIEW_MAX, PREVIEW_MAX), null)
        } catch (_: Exception) {
            null
        }
    }

    private fun storedSize(uri: Uri): Pair<Int, Int>? {
        val projection = arrayOf(
            MediaStore.MediaColumns.WIDTH,
            MediaStore.MediaColumns.HEIGHT,
            MediaStore.MediaColumns.ORIENTATION
        )
        return try {
            context.contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
                if (!cursor.moveToFirst()) return null
                var w = cursor.getInt(0)
                var h = cursor.getInt(1)
                val orientation = if (cursor.columnCount > 2) cursor.getInt(2) else 0
                if (w <= 0 || h <= 0) return null
                if (orientation == 90 || orientation == 270) {
                    val swap = w
                    w = h
                    h = swap
                }
                w to h
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun fingerprintUri(uri: Uri): JSObject {
        val thumb = systemThumb(uri)
        if (thumb != null) {
            val size = storedSize(uri)
            return pack(thumb, size?.first ?: thumb.width, size?.second ?: thumb.height)
        }
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val srcW = bounds.outWidth
        val srcH = bounds.outHeight
        if (srcW <= 0 || srcH <= 0) throw IllegalArgumentException("Imaginea nu a putut fi citită")

        val rotation = exifDegrees(uri)
        val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize(srcW, srcH, PREVIEW_MAX) }
        val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            ?: throw IllegalArgumentException("Decodarea a eșuat")
        val oriented = rotate(decoded, rotation)
        if (oriented !== decoded) decoded.recycle()

        var fullW = srcW
        var fullH = srcH
        if (rotation == 90 || rotation == 270) {
            fullW = srcH
            fullH = srcW
        }
        return pack(oriented, fullW, fullH)
    }

    private fun pack(bitmap: Bitmap, fullW: Int, fullH: Int): JSObject {
        val hash = dHash(bitmap)
        val metrics = thumbMetrics(bitmap)
        val fine = fineSharpness(bitmap)
        val paper = paperScore(bitmap)
        val preview = jpegBase64(bitmap, PREVIEW_MAX, 75)
        val thumb = jpegBase64(bitmap, THUMB_MAX, 80)
        val lqip = jpegBase64(bitmap, LQIP_MAX, 50)
        bitmap.recycle()
        return JSObject().apply {
            put("dHash", hash.bits)
            put("width", fullW)
            put("height", fullH)
            put("sharpness", metrics.sharpness)
            put("fineSharpness", fine)
            put("exposure", metrics.exposure)
            put("paperScore", paper)
            put("previewBase64", preview)
            put("thumbBase64", thumb)
            put("lqipBase64", lqip)
        }
    }

    private fun exifDegrees(uri: Uri): Int {
        return try {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                when (ExifInterface(stream).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270
                    else -> 0
                }
            } ?: 0
        } catch (_: Exception) {
            0
        }
    }

    private fun rotate(src: Bitmap, degrees: Int): Bitmap {
        if (degrees == 0) return src
        val matrix = Matrix().apply { postRotate(degrees.toFloat()) }
        return Bitmap.createBitmap(src, 0, 0, src.width, src.height, matrix, true)
    }

    private fun sampleSize(width: Int, height: Int, maxSide: Int): Int {
        var size = 1
        val longest = max(width, height)
        while (longest / (size * 2) >= maxSide) size *= 2
        return size
    }

    private class Hash(val bits: String)

    private fun dHash(src: Bitmap): Hash {
        val small = Bitmap.createScaledBitmap(src, 9, 8, true)
        val sb = StringBuilder(64)
        for (y in 0 until 8) {
            for (x in 0 until 8) {
                val a = luma(small.getPixel(x, y))
                val b = luma(small.getPixel(x + 1, y))
                sb.append(if (a > b) '1' else '0')
            }
        }
        small.recycle()
        return Hash(sb.toString())
    }

    private class Metrics(val exposure: Double, val sharpness: Double)

    /** Aceeași formulă ca thumbMetrics din src/core/dhash.ts, pe grila 9×8. */
    private fun thumbMetrics(src: Bitmap): Metrics {
        val small = Bitmap.createScaledBitmap(src, 9, 8, true)
        val gray = DoubleArray(9 * 8)
        var sum = 0.0
        for (y in 0 until 8) {
            for (x in 0 until 9) {
                val v = luma(small.getPixel(x, y))
                gray[y * 9 + x] = v
                sum += v
            }
        }
        small.recycle()
        var acc = 0.0
        var n = 0
        for (y in 1 until 7) {
            for (x in 1 until 8) {
                val c = gray[y * 9 + x]
                val lap = gray[y * 9 + x - 1] + gray[y * 9 + x + 1] + gray[(y - 1) * 9 + x] + gray[(y + 1) * 9 + x] - 4 * c
                acc += lap * lap
                n++
            }
        }
        val exposure = (sum / gray.size / 255.0 * 100.0).coerceIn(0.0, 100.0)
        val sharpness = (sqrt(if (n > 0) acc / n else 0.0) / 2.0).coerceIn(0.0, 100.0)
        return Metrics(exposure, sharpness)
    }

    /** Aceeași formulă, pe 96×96. 9×8 nu deosebește o poză mișcată de una clară. */
    private fun fineSharpness(src: Bitmap): Double {
        val side = 96
        val small = Bitmap.createScaledBitmap(src, side, side, true)
        val gray = DoubleArray(side * side)
        for (y in 0 until side) {
            for (x in 0 until side) gray[y * side + x] = luma(small.getPixel(x, y))
        }
        small.recycle()
        var acc = 0.0
        var n = 0
        for (y in 1 until side - 1) {
            for (x in 1 until side - 1) {
                val c = gray[y * side + x]
                val lap = gray[y * side + x - 1] + gray[y * side + x + 1] + gray[(y - 1) * side + x] + gray[(y + 1) * side + x] - 4 * c
                acc += lap * lap
                n++
            }
        }
        return (sqrt(if (n > 0) acc / n else 0.0) / 2.0).coerceIn(0.0, 100.0)
    }

    /** Aceeași formulă ca paperScoreFromRgba: lumină, paloare, muchii, pe 48×48. */
    private fun paperScore(src: Bitmap): Double {
        val side = PAPER_SIDE
        val small = Bitmap.createScaledBitmap(src, side, side, true)
        val gray = DoubleArray(side * side)
        var lumaSum = 0.0
        var satSum = 0.0
        for (y in 0 until side) {
            for (x in 0 until side) {
                val color = small.getPixel(x, y)
                val r = Color.red(color).toDouble()
                val g = Color.green(color).toDouble()
                val b = Color.blue(color).toDouble()
                val yv = luma(color)
                gray[y * side + x] = yv
                lumaSum += yv
                val maxC = max(r, max(g, b))
                val minC = min(r, min(g, b))
                satSum += if (maxC == 0.0) 0.0 else (maxC - minC) / maxC
            }
        }
        small.recycle()
        var acc = 0.0
        var n = 0
        for (y in 1 until side - 1) {
            for (x in 1 until side - 1) {
                val c = gray[y * side + x]
                val lap = gray[y * side + x - 1] + gray[y * side + x + 1] + gray[(y - 1) * side + x] + gray[(y + 1) * side + x] - 4 * c
                acc += lap * lap
                n++
            }
        }
        val count = side * side
        val lumaMean = lumaSum / count / 255.0
        val sat = satSum / count
        val edge = min(1.0, sqrt(if (n > 0) acc / n else 0.0) / 28.0)
        val bright = min(1.0, max(0.0, (lumaMean - 0.55) / 0.3))
        val pale = min(1.0, max(0.0, (0.22 - sat) / 0.22))
        return bright * 0.45 + pale * 0.3 + edge * 0.25
    }

    private fun luma(color: Int): Double {
        return 0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)
    }

    private fun jpegBase64(src: Bitmap, maxSide: Int, quality: Int): String {
        val longest = max(src.width, src.height)
        val scaled = if (longest <= maxSide) src else {
            val scale = maxSide.toFloat() / longest
            Bitmap.createScaledBitmap(src, max(1, (src.width * scale).roundToInt()), max(1, (src.height * scale).roundToInt()), true)
        }
        val stream = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, quality, stream)
        if (scaled !== src) scaled.recycle()
        return Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)
    }

    companion object {
        private const val PREVIEW_MAX = 480
        /** Același plafon ca decodarea din JS (DECODE_TIMEOUT_MS). */
        private const val PER_PHOTO_TIMEOUT_S = 30L
        // 384, nu 256: pe ecranele dese o dală are nevoie de ~300–600 px, iar miniatura mică
        // se vedea moale până venea varianta clară (raportat: „poze neclarificate”).
        private const val THUMB_MAX = 384
        private const val LQIP_MAX = 24
        private const val PAPER_SIDE = 48
    }
}
