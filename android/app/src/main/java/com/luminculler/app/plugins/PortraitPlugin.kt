package com.luminculler.app.plugins

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.nio.FloatBuffer
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private const val DEPTH_URL = "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx"
/** Amprenta SHA-256 calculată din fișierul real de pe Hugging Face (11 dec. 2026). */
private const val DEPTH_SHA256 = "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d"
private const val DEPTH_FILE = "depth_anything_v2_small_q.onnx"
private const val DEPTH_SIDE = 518

/**
 * Adâncimea pozei pentru „Poza vie” (lumin/livePhoto.ts): modelul de adâncime
 * (Apache-2.0, ~27 MB) spune ce e aproape și ce e departe.
 *
 * „Portret” (fundalul estompat din editor, cu modelul lui pentru oameni) a plecat
 * odată cu editorul; fișierul acelui model se șterge la pornire (MainActivity).
 *
 * Modelul vine de la Hugging Face la prima folosire. Nimic nu pleacă de pe telefon.
 */
@CapacitorPlugin(name = "Portrait")
class PortraitPlugin : Plugin() {
    private val executor = pluginExecutor("Portrait")
    private var env: OrtEnvironment? = null
    private var depth: OrtSession? = null
    private var lastDepth: FloatArray? = null

    override fun handleOnDestroy() {
        executor.shutdown()
        runCatching { depth?.close() }
        super.handleOnDestroy()
    }

    private fun file(name: String, url: String, min: Long, sha256: String? = null): File {
        val f = File(context.filesDir, name)
        ModelDownload.fetch(url, f, min, sha256 = sha256)
        return f
    }

    private fun depthSession(): OrtSession {
        val e = env ?: OrtEnvironment.getEnvironment().also { env = it }
        val opts = OrtSession.SessionOptions().apply { setIntraOpNumThreads(4) }
        return depth ?: e.createSession(file(DEPTH_FILE, DEPTH_URL, 20_000_000, DEPTH_SHA256).absolutePath, opts).also { depth = it }
    }

    private fun input(src: Bitmap, side: Int, mean: FloatArray, std: FloatArray): FloatBuffer {
        val s = Bitmap.createScaledBitmap(src, side, side, true)
        val px = IntArray(side * side); s.getPixels(px, 0, side, 0, 0, side, side)
        if (s !== src) s.recycle()
        val plane = side * side
        val buf = FloatBuffer.allocate(3 * plane)
        for (i in 0 until plane) {
            val p = px[i]
            buf.put(i, (((p shr 16) and 0xFF) / 255f - mean[0]) / std[0])
            buf.put(plane + i, (((p shr 8) and 0xFF) / 255f - mean[1]) / std[1])
            buf.put(2 * plane + i, ((p and 0xFF) / 255f - mean[2]) / std[2])
        }
        return buf
    }

    /** Harta „aproape”, 0..1: 1 = planul cel mai apropiat. */
    @Suppress("UNCHECKED_CAST")
    private fun nearMap(src: Bitmap): FloatArray {
        val s = depthSession()
        val e = env!!
        val buf = input(src, DEPTH_SIDE, floatArrayOf(0.485f, 0.456f, 0.406f), floatArrayOf(0.229f, 0.224f, 0.225f))
        OnnxTensor.createTensor(e, buf, longArrayOf(1, 3, DEPTH_SIDE.toLong(), DEPTH_SIDE.toLong())).use { t ->
            s.run(mapOf(s.inputNames.first() to t)).use { r ->
                val d = (r[0].value as Array<Array<FloatArray>>)[0]
                val h = d.size; val w = d[0].size
                val flat = FloatArray(w * h)
                for (y in 0 until h) for (x in 0 until w) flat[y * w + x] = d[y][x]
                val sorted = flat.copyOf().also { it.sort() }
                // Subiectul = ce e mai aproape decât ~70% din cadru, cu o trecere lină.
                val lo = sorted[(sorted.size * 0.55).toInt()]
                val hi = sorted[(sorted.size * 0.80).toInt()]
                val span = max(1e-6f, hi - lo)
                // Adâncimea brută 0..1 (1 = cel mai aproape), pentru estomparea treptată.
                val dMin = sorted[(sorted.size * 0.02).toInt()]; val dMax = sorted[(sorted.size * 0.98).toInt()]
                val dSpan = max(1e-6f, dMax - dMin)
                lastDepth = FloatArray(flat.size) { i -> ((flat[i] - dMin) / dSpan).coerceIn(0f, 1f) }
                return FloatArray(flat.size) { i -> ((flat[i] - lo) / span).coerceIn(0f, 1f) }
            }
        }
    }

    /** Estompare în cutie, separabilă, cu sume glisante: O(n) oricât de mare e raza. */
    private fun boxBlur(src: FloatArray, w: Int, h: Int, r: Int): FloatArray {
        if (r < 1) return src.copyOf()
        val tmp = FloatArray(src.size); val out = FloatArray(src.size)
        val win = (2 * r + 1).toFloat()
        for (y in 0 until h) {
            val row = y * w
            var acc = 0f
            for (k in -r..r) acc += src[row + k.coerceIn(0, w - 1)]
            for (x in 0 until w) {
                tmp[row + x] = acc / win
                acc += src[row + min(w - 1, x + r + 1)] - src[row + max(0, x - r)]
            }
        }
        for (x in 0 until w) {
            var acc = 0f
            for (k in -r..r) acc += tmp[k.coerceIn(0, h - 1) * w + x]
            for (y in 0 until h) {
                out[y * w + x] = acc / win
                acc += tmp[min(h - 1, y + r + 1) * w + x] - tmp[max(0, y - r) * w + x]
            }
        }
        return out
    }

    /** Trei treceri în cutie ≈ estompare gaussiană (ca o lentilă, nu pătrățele). */
    private fun gauss(src: FloatArray, w: Int, h: Int, r: Int): FloatArray {
        val r3 = max(1, r / 2)
        return boxBlur(boxBlur(boxBlur(src, w, h, r3), w, h, r3), w, h, r3)
    }

    /**
     * „Poza vie”: doar harta de adâncime (Depth Anything V2), ca imagine gri
     * 518×518 (alb = aproape), netezită. Mișcarea 3D se face apoi în WebView.
     * { imageUri } → { depthBase64 (PNG), side }
     */
    @PluginMethod
    fun depth(call: PluginCall) {
        if (call.getString("imageUri").isNullOrEmpty()) { call.reject("imageUri is required"); return }
        executor.ruleaza(call, "Adâncimea nu s-a putut calcula") {
            if (call.getInt("maxSide") == null) call.data.put("maxSide", 1024)
            val src = resolveInputBitmap(context, call) ?: return@ruleaza
            nearMap(src)
            val d = lastDepth ?: run { call.reject("fără adâncime"); return@ruleaza }
            val smooth = gauss(d, DEPTH_SIDE, DEPTH_SIDE, 3)
            val px = IntArray(smooth.size) { i ->
                val v = (smooth[i].coerceIn(0f, 1f) * 255).roundToInt()
                (0xFF shl 24) or (v shl 16) or (v shl 8) or v
            }
            val bmp = Bitmap.createBitmap(px, DEPTH_SIDE, DEPTH_SIDE, Bitmap.Config.ARGB_8888)
            val out = java.io.ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            bmp.recycle()
            if (src.width > 0) src.recycle()
            val res = JSObject()
            res.put("depthBase64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
            res.put("side", DEPTH_SIDE)
            call.resolve(res)
        }
    }

}
