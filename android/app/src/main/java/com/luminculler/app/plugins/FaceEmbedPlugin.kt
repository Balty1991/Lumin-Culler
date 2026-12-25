package com.luminculler.app.plugins

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import com.luminculler.app.ReleasableModel
import java.nio.FloatBuffer
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

private const val MODEL_FILE = "face_sface_int8.onnx"
private const val SIZE = 112
/** Cât de mult în jurul cutiei feței dăm modelului de puncte (are nevoie de toată fața, cu margine). */
private const val LANDMARK_CONTEXT = 1.8
/** Latura la care se caută punctele feței: destul pentru ochi și gură, rapid pe procesor. */
private const val LANDMARK_SIDE = 256
/**
 * Pozițiile ochilor, nasului și colțurilor gurii într-o față de 112×112, cum a fost antrenat
 * SFace (același șablon ca ArcFace). Ordinea: ochiul din stânga imaginii, cel din dreapta, vârful
 * nasului, colțul gurii din stânga, din dreapta.
 */
private val TEMPLATE = floatArrayOf(
    38.2946f, 51.6963f, 73.5318f, 51.5014f, 56.0252f, 71.7366f, 41.5493f, 92.3655f, 70.7299f, 92.2041f
)
/** Cât de mare decodăm poza ca să tăiem fețele din ea: destul pentru 112 px pe față. */
private const val DECODE_MAX_SIDE = 1600
/** Plafonul pentru fețele mici: destul cât o față de 3,5% din lățime să aibă 112 px. */
private const val DECODE_SMALL_FACE_MAX_SIDE = 3200

/**
 * Amprenta unei fețe (128 de numere), ca să știm că două fețe sunt același om.
 *
 * Modelul: SFace (OpenCV Zoo), licență Apache-2.0 — folosire comercială permisă,
 * spre deosebire de modelul de identitate folosit înainte (faceres), oprit pe
 * telefon tocmai din cauza licenței. Rulează cu ONNX Runtime (MIT), pe telefon:
 * nicio poză nu pleacă nicăieri.
 *
 * Fața se decupează din cutia găsită la analiză (coordonate 0..1), pătrată, cu
 * puțin spațiu în jur, apoi 112×112, RGB 0..255 — intrarea SFace.
 */
@CapacitorPlugin(name = "FaceEmbed")
class FaceEmbedPlugin : Plugin() {
    private val executor = pluginExecutor("FaceEmbed", fundal = true)
    private var env: OrtEnvironment? = null
    private var session: OrtSession? = null

    /** Modelul de puncte al feței (același fișier ca FaceMeshPlugin), o singură față pe decupaj. */
    private val landmarker = ReleasableModel<FaceLandmarker>({
        val options = FaceLandmarker.FaceLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("face_landmarker.task").setDelegate(Delegate.CPU).build())
            .setNumFaces(1)
            .setRunningMode(RunningMode.IMAGE)
            .build()
        FaceLandmarker.createFromOptions(context, options)
    }, { it.close() })

    override fun handleOnDestroy() {
        executor.shutdown()
        runCatching { session?.close() }
        session = null
        runCatching { landmarker.release() }
        super.handleOnDestroy()
    }

    private fun session(): OrtSession {
        session?.let { return it }
        val e = env ?: OrtEnvironment.getEnvironment().also { env = it }
        val bytes = context.assets.open(MODEL_FILE).use { it.readBytes() }
        val opts = OrtSession.SessionOptions().apply { setIntraOpNumThreads(2); addConfigEntry("session.intra_op.allow_spinning", "0") }
        return e.createSession(bytes, opts).also { session = it }
    }

    private fun decode(uri: Uri, maxSide: Int = DECODE_MAX_SIDE): Bitmap? {
        val resolver = context.contentResolver
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            runCatching {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
                    val w = info.size.width
                    val h = info.size.height
                    val scale = min(1f, maxSide.toFloat() / max(w, h))
                    decoder.setTargetSize(max(1, (w * scale).roundToInt()), max(1, (h * scale).roundToInt()))
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    // Peste mărimea obișnuită (fețe mici): jumătate din memorie, 565 în loc de 8888.
                    if (maxSide > DECODE_MAX_SIDE) decoder.memorySizePolicy = ImageDecoder.MEMORY_POLICY_LOW_RAM
                }
            }.getOrNull()
        } else {
            runCatching {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
                var sample = 1
                while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
                val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            }.getOrNull()
        }
    }

    /**
     * Fața îndreptată: găsește ochii, nasul și gura (MediaPipe Face Landmarker) într-un decupaj
     * larg din jurul cutiei și le aduce, printr-o asemănare (rotire + mărire + mutare), în pozițiile
     * șablonului SFace. Fără asta, o față înclinată sau culcată dădea altă amprentă decât aceeași
     * față dreaptă, iar oameni diferiți ajungeau sub același nume. Null dacă nu se găsesc punctele.
     */
    private fun alignedFace(photo: Bitmap, box: DoubleArray): Pair<Bitmap, Float>? {
        val w = photo.width.toDouble()
        val h = photo.height.toDouble()
        val cx = (box[0] + box[2] / 2) * w
        val cy = (box[1] + box[3] / 2) * h
        val side = max(box[2] * w, box[3] * h) * LANDMARK_CONTEXT
        val left = (cx - side / 2).coerceIn(0.0, w - 1).roundToInt()
        val top = (cy - side / 2).coerceIn(0.0, h - 1).roundToInt()
        val cw = min(side, w - left).roundToInt().coerceAtLeast(1)
        val ch = min(side, h - top).roundToInt().coerceAtLeast(1)
        val region = Bitmap.createBitmap(photo, left, top, cw, ch)
        val scale = LANDMARK_SIDE.toFloat() / max(cw, ch)
        val small = if (scale < 1f) Bitmap.createScaledBitmap(region, max(1, (cw * scale).roundToInt()), max(1, (ch * scale).roundToInt()), true) else region
        val k = if (scale < 1f) scale else 1f
        val points = try {
            val model = landmarker.beginUse()
            try {
                val result = model.detect(BitmapImageBuilder(small).build())
                val mesh = result.faceLandmarks().firstOrNull() ?: return null
                fun pt(i: Int) = mesh[i].x() * small.width to mesh[i].y() * small.height
                fun mid(a: Int, b: Int): Pair<Float, Float> { val p = pt(a); val q = pt(b); return (p.first + q.first) / 2 to (p.second + q.second) / 2 }
                // Ochiul din stânga imaginii: colțurile 33 și 133; din dreapta: 362 și 263.
                // Nasul: 1. Colțurile gurii: 61 (stânga imaginii) și 291.
                listOf(mid(33, 133), mid(362, 263), pt(1), pt(61), pt(291))
            } finally {
                landmarker.endUse()
            }
        } catch (_: Throwable) {
            null
        } finally {
            if (small !== region) small.recycle()
        } ?: run { if (region !== photo) region.recycle(); return null }

        // Punctele, în pixelii decupajului mare.
        val src = FloatArray(10)
        points.forEachIndexed { i, (x, y) -> src[2 * i] = x / k; src[2 * i + 1] = y / k }
        // Într-o poză de grup, decupajul larg poate prinde fața vecinului: nasul găsit trebuie să fie
        // în cutia cerută (cu o margine mică), altfel nu e fața noastră și cădem pe calea nealiniată.
        val bx0 = box[0] * w - left; val by0 = box[1] * h - top
        val bw = box[2] * w; val bh = box[3] * h
        val noseX = src[4]; val noseY = src[5]
        if (noseX < bx0 - bw * 0.1 || noseX > bx0 + bw * 1.1 || noseY < by0 - bh * 0.1 || noseY > by0 + bh * 1.1) {
            if (region !== photo) region.recycle()
            return null
        }
        // Asemănarea care duce punctele găsite cel mai aproape de șablon (cele mai mici pătrate).
        var sx = 0f; var sy = 0f; var dx = 0f; var dy = 0f
        for (i in 0 until 5) { sx += src[2 * i]; sy += src[2 * i + 1]; dx += TEMPLATE[2 * i]; dy += TEMPLATE[2 * i + 1] }
        sx /= 5; sy /= 5; dx /= 5; dy /= 5
        var num1 = 0f; var num2 = 0f; var den = 0f
        for (i in 0 until 5) {
            val px = src[2 * i] - sx; val py = src[2 * i + 1] - sy
            val qx = TEMPLATE[2 * i] - dx; val qy = TEMPLATE[2 * i + 1] - dy
            num1 += px * qx + py * qy
            num2 += px * qy - py * qx
            den += px * px + py * py
        }
        if (den <= 0f) { if (region !== photo) region.recycle(); return null }
        val a = num1 / den
        val b = num2 / den
        val tx = dx - (a * sx - b * sy)
        val ty = dy - (b * sx + a * sy)
        val m = Matrix().apply { setValues(floatArrayOf(a, -b, tx, b, a, ty, 0f, 0f, 1f)) }
        val out = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)
        Canvas(out).drawBitmap(region, m, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
        if (region !== photo) region.recycle()
        // Cât e de întoarsă: unde cade nasul față de mijlocul ochilor, pe linia lor (0 = din față).
        val ex = src[2] - src[0]; val ey = src[3] - src[1]
        val eyes = (ex * ex + ey * ey).takeIf { it > 0f } ?: 1f
        val turn = abs(((noseX - (src[0] + src[2]) / 2) * ex + (noseY - (src[1] + src[3]) / 2) * ey) / eyes)
        return out to turn
    }

    /**
     * Claritatea feței îndreptate: varianța laplacianului pe mijlocul ei, fără părul și fundalul de pe
     * margini. Aceeași măsură cu care au fost alese pragurile (docs/EVAL_IDENTITATE.md).
     */
    private fun sharpness(face: Bitmap): Double {
        val px = IntArray(SIZE * SIZE)
        face.getPixels(px, 0, SIZE, 0, 0, SIZE, SIZE)
        fun gray(x: Int, y: Int): Double { val p = px[y * SIZE + x]; return ((p shr 16) and 0xFF) * 0.299 + ((p shr 8) and 0xFF) * 0.587 + (p and 0xFF) * 0.114 }
        var sum = 0.0; var sq = 0.0; var n = 0
        for (y in 21..98) for (x in 21..90) {
            val l = 4 * gray(x, y) - gray(x - 1, y) - gray(x + 1, y) - gray(x, y - 1) - gray(x, y + 1)
            sum += l; sq += l * l; n++
        }
        val mean = sum / n
        return sq / n - mean * mean
    }

    /** `turn` negativ: fața n-a putut fi îndreptată (decupaj simplu). `side`: latura ei, în pixelii pozei citite. */
    private class Prepared(val face: Bitmap, val turn: Float, val side: Double) { val aligned get() = turn >= 0f }

    /**
     * Pregătește fața de 112×112 pentru amprentă: îndreptată după trăsături
     * când se poate (true), altfel decuparea simplă în jurul cutiei (false);
     * null dacă fața nu se poate pregăti (prea mică). Bitmap-ul returnat e al
     * apelantului — el îl eliberează după inferență.
     */
    private fun prepareFace(photo: Bitmap, box: DoubleArray): Prepared? {
        val aligned = runCatching { alignedFace(photo, box) }.getOrNull()
        val w = photo.width.toDouble()
        val h = photo.height.toDouble()
        val own = max(box[2] * w, box[3] * h)
        if (aligned != null) return Prepared(aligned.first, aligned.second, own)
        val cx = (box[0] + box[2] / 2) * w
        val cy = (box[1] + box[3] / 2) * h
        val side = max(box[2] * w, box[3] * h) * 1.15
        if (side < 24) return null // prea mică pentru o amprentă de încredere
        val left = (cx - side / 2).coerceIn(0.0, w - 1)
        val top = (cy - side / 2).coerceIn(0.0, h - 1)
        val cw = min(side, w - left).roundToInt().coerceAtLeast(1)
        val ch = min(side, h - top).roundToInt().coerceAtLeast(1)
        val crop = Bitmap.createBitmap(photo, left.roundToInt(), top.roundToInt(), cw, ch)
        val face = Bitmap.createScaledBitmap(crop, SIZE, SIZE, true)
        if (crop !== photo && crop !== face) crop.recycle()
        return Prepared(face, -1f, own)
    }

    /** Amprenta și lungimea ei brută: scurtă (sub ~7,8) când modelul nu vede un om — pisică, mască, desen. */
    private class Print(val vec: FloatArray, val norm: Float)

    /** Vectorul brut al modelului, adus la lungime 1 (amprentele se compară prin cosinus). */
    private fun normalize(raw: FloatArray): Print? {
        var norm = 0.0
        for (v in raw) norm += v * v
        val n = sqrt(norm).toFloat().takeIf { it > 0f } ?: return null
        return Print(FloatArray(raw.size) { raw[it] / n }, n)
    }

    /** Scrie pixelii unei fețe în tensorul de intrare, la rândul `row` din lot. */
    private fun writeFace(input: FloatBuffer, face: Bitmap, row: Int) {
        val pixels = IntArray(SIZE * SIZE)
        face.getPixels(pixels, 0, SIZE, 0, 0, SIZE, SIZE)
        val plane = SIZE * SIZE
        val base = row * 3 * plane
        for (i in 0 until plane) {
            val p = pixels[i]
            input.put(base + i, ((p shr 16) and 0xFF).toFloat())
            input.put(base + plane + i, ((p shr 8) and 0xFF).toFloat())
            input.put(base + 2 * plane + i, (p and 0xFF).toFloat())
        }
    }

    /** Amprenta unei singure fețe (calea de rezervă, fără lot). Nu eliberează bitmap-ul. */
    private fun embedOne(face: Bitmap): Print? {
        val input = FloatBuffer.allocate(3 * SIZE * SIZE)
        writeFace(input, face, 0)
        val s = session()
        val e = env ?: return null
        OnnxTensor.createTensor(e, input, longArrayOf(1, 3, SIZE.toLong(), SIZE.toLong())).use { tensor ->
            s.run(mapOf(s.inputNames.first() to tensor)).use { out ->
                @Suppress("UNCHECKED_CAST")
                val raw = (out[0].value as Array<FloatArray>)[0]
                return normalize(raw)
            }
        }
    }

    /**
     * Amprentele tuturor fețelor pregătite dintr-o poză, cu O SINGURĂ rulare a
     * modelului (lotul [N, 3, 112, 112]). Înainte, fiecare față plătea o
     * rulare separată — costul fix al inferenței se repeta de N ori pe poză,
     * iar pozele de grup (cele mai multe fețe) erau cele mai lente. Dacă
     * rularea în lot eșuează (un model fără axă de lot dinamică), se cade pe
     * rularea pe rând, cu aceleași bitmap-uri: același rezultat, doar mai lent.
     */
    private fun embedBatch(faces: List<Bitmap>): List<Print?> {
        if (faces.isEmpty()) return emptyList()
        val e = env ?: OrtEnvironment.getEnvironment().also { env = it }
        val input = FloatBuffer.allocate(faces.size * 3 * SIZE * SIZE)
        faces.forEachIndexed { idx, face -> writeFace(input, face, idx) }
        val batched = runCatching {
            val s = session()
            OnnxTensor.createTensor(e, input, longArrayOf(faces.size.toLong(), 3, SIZE.toLong(), SIZE.toLong())).use { tensor ->
                s.run(mapOf(s.inputNames.first() to tensor)).use { out ->
                    @Suppress("UNCHECKED_CAST")
                    val rows = out[0].value as Array<FloatArray>
                    rows.map { normalize(it) }
                }
            }
        }.getOrNull()
        if (batched != null && batched.size == faces.size) return batched
        return faces.map { embedOne(it) }
    }

    /** { uri, boxes: [[x,y,w,h], …] } → { embeddings: [[…128], …] } (listă goală pentru o față ratată). */
    @PluginMethod
    fun embedFaces(call: PluginCall) {
        executor.ruleaza(call, "Amprenta fețelor a eșuat") {
            val uri = call.getString("uri") ?: run { call.reject("Lipsește uri"); return@ruleaza }
            val boxes = call.getArray("boxes") ?: JSArray()
            // Fețele mici (pozele „în larg”) se citesc din poza mai mare, ca fața să aibă
            // destui pixeli pentru 112×112; altfel amprenta e prea slabă ca s-o recunoască.
            var smallest = 1.0
            for (i in 0 until boxes.length()) {
                val b = boxes.getJSONArray(i)
                smallest = min(smallest, max(b.getDouble(2), b.getDouble(3)))
            }
            val need = if (smallest > 0) (SIZE / smallest).roundToInt() else DECODE_MAX_SIDE
            val maxSide = need.coerceIn(DECODE_MAX_SIDE, DECODE_SMALL_FACE_MAX_SIDE)
            val photo = decode(Uri.parse(uri), maxSide) ?: run { call.reject("Poza nu s-a putut citi"); return@ruleaza }
            val result = JSArray()
            val alignedFlags = JSArray()
            val quality = JSArray()
            try {
                // Mai întâi se pregătesc toate fețele, apoi o singură inferență
                // pentru toată poza (vezi embedBatch). Fețele care nu se pot
                // pregăti rămân cu amprentă goală, ca înainte.
                val prepared = ArrayList<Prepared?>(boxes.length())
                for (i in 0 until boxes.length()) {
                    val b = boxes.getJSONArray(i)
                    val box = DoubleArray(4) { b.getDouble(it) }
                    prepared.add(runCatching { prepareFace(photo, box) }.getOrNull())
                }
                val vecs = embedBatch(prepared.mapNotNull { it?.face })
                var v = 0
                for (p in prepared) {
                    val arr = JSArray()
                    if (p == null) {
                        alignedFlags.put(false)
                        quality.put(org.json.JSONObject.NULL)
                    } else {
                        val print = vecs.getOrNull(v++)
                        print?.vec?.forEach { arr.put(it.toDouble()) }
                        alignedFlags.put(p.aligned)
                        quality.put(JSObject().put("px", p.side.roundToInt()).put("turn", (max(0f, p.turn) * 1000).roundToInt() / 1000.0).put("sharp", sharpness(p.face).roundToInt())
                            .put("norm", ((print?.norm ?: 0f) * 100).roundToInt() / 100.0))
                    }
                    result.put(arr)
                }
                prepared.forEach { it?.face?.recycle() }
            } finally {
                photo.recycle()
            }
            // `aligned`: proveniența fiecărei amprente; cele nealiniate nu devin repere de numire.
            // `quality`: mărimea, întoarcerea, claritatea feței și lungimea amprentei brute; o față slabă nu începe un grup (core/faceSpace.ts).
            call.resolve(JSObject().put("embeddings", result).put("aligned", alignedFlags).put("quality", quality))
        }
    }
}
