package com.luminculler.app.plugins

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import java.nio.FloatBuffer
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Fețele din profil, pe jumătate acoperite sau departe, pe care FaceLandmarker nu le vede: la o serbare rămâneau
 * copii neacoperiți în „Trimite protejat” (raportat). Măsurat pe 194 de poze cu 334 de fețe: 75% găsite înainte,
 * 94% împreună cu YuNet (OpenCV Zoo, licență MIT, 230 KB).
 */
object YuNetMath {
    const val SIDE = 640
    const val MIN_SCORE = 0.6f

    /** O față găsită, în pixelii intrării de 640 × 640. */
    class Hit(val left: Float, val top: Float, val right: Float, val bottom: Float, val score: Float)

    /** Un nivel al modelului: `stride` 8, 16 sau 32; câte un scor și o cutie pentru fiecare pătrățel. */
    fun decode(stride: Int, cls: FloatArray, obj: FloatArray, box: FloatArray, minScore: Float, out: MutableList<Hit>) {
        val n = SIDE / stride
        for (i in 0 until n * n) {
            val score = sqrt(cls[i].coerceIn(0f, 1f) * obj[i].coerceIn(0f, 1f))
            if (score < minScore) continue
            val cx = (i % n + box[4 * i]) * stride
            val cy = (i / n + box[4 * i + 1]) * stride
            val w = exp(box[4 * i + 2]) * stride
            val h = exp(box[4 * i + 3]) * stride
            out.add(Hit(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, score))
        }
    }

    /** Aceeași față văzută de mai multe pătrățele: rămâne cea mai sigură. */
    fun distinct(hits: List<Hit>): List<Hit> {
        val kept = mutableListOf<Hit>()
        for (a in hits.sortedByDescending { it.score }) {
            if (kept.none { overlap(a, it) > 0.6f }) kept.add(a)
        }
        return kept
    }

    /** Cât din fața mai mică stă peste cealaltă. */
    private fun overlap(a: Hit, b: Hit): Float {
        val w = min(a.right, b.right) - max(a.left, b.left)
        val h = min(a.bottom, b.bottom) - max(a.top, b.top)
        if (w <= 0 || h <= 0) return 0f
        return w * h / min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top))
    }

    /** Fața e tăiată de marginea unei bucăți, nu a pozei: o vede întreagă bucata vecină. `box` în pixelii bucății. */
    fun cutByTile(box: DoubleArray, tileW: Int, tileH: Int, offX: Int, offY: Int, photoW: Int, photoH: Int): Boolean {
        val edge = 4.0 * max(tileW, tileH) / SIDE
        return (offX > 0 && box[0] < edge) || (offY > 0 && box[1] < edge) ||
            (offX + tileW < photoW && box[2] > tileW - edge) || (offY + tileH < photoH && box[3] > tileH - edge)
    }
}

/** Ține modelul doar cât se caută; `close()` la sfârșit. Se folosește pe un singur fir. */
class SharpFaces(private val context: Context) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private val session: OrtSession by lazy {
        OrtSession.SessionOptions().use { opts ->
            opts.setIntraOpNumThreads(2)
            opts.addConfigEntry("session.intra_op.allow_spinning", "0")
            env.createSession(context.assets.open(MODEL).use { it.readBytes() }, opts)
        }
    }
    private val side = YuNetMath.SIDE
    private val sheet = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    private val pixels = IntArray(side * side)
    private val input = FloatArray(3 * side * side)

    /** Casetele [stânga, sus, dreapta, jos], în pixelii lui `img`. */
    fun find(img: Bitmap): List<DoubleArray> {
        val k = side.toFloat() / max(img.width, img.height)
        sheet.eraseColor(Color.BLACK)
        Canvas(sheet).drawBitmap(img, null, RectF(0f, 0f, img.width * k, img.height * k), Paint(Paint.FILTER_BITMAP_FLAG))
        sheet.getPixels(pixels, 0, side, 0, 0, side, side)
        val area = side * side
        // Intrarea YuNet: albastru, verde, roșu, 0..255.
        for (i in 0 until area) {
            val p = pixels[i]
            input[i] = (p and 0xFF).toFloat()
            input[area + i] = ((p shr 8) and 0xFF).toFloat()
            input[2 * area + i] = ((p shr 16) and 0xFF).toFloat()
        }
        val hits = mutableListOf<YuNetMath.Hit>()
        OnnxTensor.createTensor(env, FloatBuffer.wrap(input), longArrayOf(1, 3, side.toLong(), side.toLong())).use { tensor ->
            session.run(mapOf(session.inputNames.first() to tensor)).use { r ->
                fun read(name: String): FloatArray {
                    val b = (r.get(name).get() as OnnxTensor).floatBuffer
                    return FloatArray(b.remaining()).also { b.get(it) }
                }
                for (s in intArrayOf(8, 16, 32)) YuNetMath.decode(s, read("cls_$s"), read("obj_$s"), read("bbox_$s"), YuNetMath.MIN_SCORE, hits)
            }
        }
        return YuNetMath.distinct(hits).map {
            doubleArrayOf(
                (it.left / k).toDouble().coerceIn(0.0, img.width.toDouble()), (it.top / k).toDouble().coerceIn(0.0, img.height.toDouble()),
                (it.right / k).toDouble().coerceIn(0.0, img.width.toDouble()), (it.bottom / k).toDouble().coerceIn(0.0, img.height.toDouble())
            )
        }.filter { it[2] > it[0] && it[3] > it[1] }
    }

    override fun close() {
        runCatching { session.close() }
        sheet.recycle()
    }

    private companion object { const val MODEL = "face_yunet.onnx" }
}
