package com.luminculler.app.plugins

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Cat de ascutite sunt marginile, pe fata si in tot cadrul: masura care vede miscarea.
 *
 * Port 1:1 din src/core/edgeDetail.ts — explicatia formulei si a constantelor e acolo, pragurile sunt in
 * src/core/qualityJudge.ts. Fara dependinte Android; EdgeDetailTest compara cu valorile calculate in TS.
 */
object EdgeDetail {
    private const val COARSE = 4
    private const val EDGE_TILE = 40
    private const val FRAME_STEP = 2
    private const val DELTA = 0.05
    private const val SHARP_RATIO = 0.35
    private const val MIN_ENERGY = 20.0
    private const val MIN_TILES = 12
    private const val NOISE_EATEN = 0.06
    private const val MIN_FACE_PX = 20
    private const val FINE_MAX_NOISE = 1.0
    private const val MIN_FACE_AREA = 0.004
    private const val MAIN_FACE_SHARE = 0.35

    class Gray(val data: FloatArray, val w: Int, val h: Int)

    data class Result(val faceEdge: Double?, val faceEdgeFine: Double?, val frameEdge: Double?, val faceStreak: Double?, val sweepEdge: Double?, val sweepStreak: Double?)

    private class Tensor(val xx: Double, val yy: Double, val xy: Double)

    /** `sweepEdge`, `sweepStreak`: urma de miscare a cadrului intreg, vezi edgeDetail.ts. */
    class Frame(val noise: Double, val frameEdge: Double?, val sweepEdge: Double? = null, val sweepStreak: Double? = null)

    private fun round3(x: Double): Double = floor(x * 1000 + 0.5) / 1000

    fun halve(g: Gray): Gray {
        val hw = g.w / 2
        val hh = g.h / 2
        val out = FloatArray(hw * hh)
        for (y in 0 until hh) {
            for (x in 0 until hw) {
                val i = y * 2 * g.w + x * 2
                out[y * hw + x] = (g.data[i] + g.data[i + 1] + g.data[i + g.w] + g.data[i + g.w + 1]) / 4f
            }
        }
        return Gray(out, hw, hh)
    }

    private fun coarseOf(g: Gray, x0: Int, y0: Int, cw: Int, ch: Int): Gray {
        val out = FloatArray(max(0, cw * ch))
        for (y in 0 until ch) {
            for (x in 0 until cw) {
                var s = 0.0
                for (j in 0 until COARSE) {
                    val row = (y0 + y * COARSE + j) * g.w + x0 + x * COARSE
                    for (i in 0 until COARSE) s += g.data[row + i]
                }
                out[y * cw + x] = (s / (COARSE * COARSE)).toFloat()
            }
        }
        return Gray(out, cw, ch)
    }

    private fun tensor(g: Gray, x0: Int, y0: Int, x1: Int, y1: Int, step: Int = 1): Tensor {
        val d = g.data
        val w = g.w
        var xx = 0.0
        var yy = 0.0
        var xy = 0.0
        var n = 0
        var y = y0
        while (y < y1 - 1) {
            for (x in x0 until x1 - 1) {
                val i = y * w + x
                val a = d[i].toDouble()
                val b = d[i + 1].toDouble()
                val c = d[i + w].toDouble()
                val e = d[i + w + 1].toDouble()
                val gx = (b + e - a - c) / 2
                val gy = (c + e - a - b) / 2
                xx += gx * gx
                yy += gy * gy
                xy += gx * gy
                n++
            }
            y += step
        }
        return if (n > 0) Tensor(xx / n, yy / n, xy / n) else Tensor(0.0, 0.0, 0.0)
    }

    private fun noiseOf(g: Gray, x0: Int, y0: Int, x1: Int, y1: Int): Double {
        val d = g.data
        val w = g.w
        var s = 0.0
        var n = 0
        var y = max(1, y0)
        while (y < min(g.h - 1, y1)) {
            for (x in max(1, x0) until min(w - 1, x1)) {
                val i = y * w + x
                val v = d[i - w - 1].toDouble() - 2.0 * d[i - w] + d[i - w + 1] - 2.0 * d[i - 1] + 4.0 * d[i] -
                    2.0 * d[i + 1] + d[i + w - 1] - 2.0 * d[i + w] + d[i + w + 1]
                s += v * v
                n++
            }
            y += FRAME_STEP
        }
        return if (n > 0) s / n / 36 else 0.0
    }

    /** Raportul fin/grosier pe directia cea mai stearsa si pe cea mai clara. */
    data class Directions(val weak: Double, val strong: Double)

    private fun directions(f: Tensor, c: Tensor, noise: Double): Directions {
        val d = DELTA * (c.xx + c.yy) / 2 + 1e-6
        val fx = f.xx - noise + SHARP_RATIO * d
        val fy = f.yy - noise + SHARP_RATIO * d
        val cx = c.xx + d
        val cy = c.yy + d
        val a = cx * cy - c.xy * c.xy
        val b = -(fx * cy + fy * cx - 2 * f.xy * c.xy)
        val k = fx * fy - f.xy * f.xy
        val root = sqrt(max(0.0, b * b - 4 * a * k))
        return Directions(max(0.0, (-b - root) / (2 * a)), max(0.0, (-b + root) / (2 * a)))
    }

    private fun percentile(values: List<Double>, p: Double): Double =
        values.sorted()[floor((values.size - 1) * p).toInt()]

    fun frameEdges(g: Gray): Frame {
        val nx = g.w / EDGE_TILE
        val ny = g.h / EDGE_TILE
        if (nx * ny < MIN_TILES) return Frame(0.0, null)
        val per = EDGE_TILE / COARSE
        val coarse = coarseOf(g, 0, 0, nx * per, ny * per)
        val fine = ArrayList<Tensor>(nx * ny)
        val rough = ArrayList<Tensor>(nx * ny)
        val noises = ArrayList<Double>(nx * ny)
        val usable = ArrayList<Double>(nx * ny)
        for (ty in 0 until ny) {
            for (tx in 0 until nx) {
                val x0 = tx * EDGE_TILE
                val y0 = ty * EDGE_TILE
                fine.add(tensor(g, x0, y0, x0 + EDGE_TILE, y0 + EDGE_TILE, FRAME_STEP))
                rough.add(tensor(coarse, tx * per, ty * per, (tx + 1) * per, (ty + 1) * per))
                val v = noiseOf(g, x0, y0, x0 + EDGE_TILE, y0 + EDGE_TILE)
                var lum = 0.0
                for (y in 0 until per) for (x in 0 until per) lum += coarse.data[(ty * per + y) * coarse.w + tx * per + x]
                lum /= per * per
                noises.add(v)
                if (lum > 14 && lum < 240) usable.add(v)
            }
        }
        val noise = percentile(if (usable.size > 4) usable else noises, 0.2)
        val ratios = ArrayList<Double>(fine.size)
        val sumF = DoubleArray(3)
        val sumC = DoubleArray(3)
        for (i in fine.indices) {
            val c = rough[i]
            val energy = c.xx + c.yy
            if (energy <= MIN_ENERGY + 3 * noise) continue
            val f = fine[i]
            ratios.add(directions(f, c, noise).weak)
            sumF[0] += (f.xx - noise) / energy
            sumF[1] += (f.yy - noise) / energy
            sumF[2] += f.xy / energy
            sumC[0] += c.xx / energy
            sumC[1] += c.yy / energy
            sumC[2] += c.xy / energy
        }
        if (ratios.size < MIN_TILES) return Frame(noise, null)
        val edge = percentile(ratios, 0.9)
        if (edge < NOISE_EATEN) return Frame(noise, null)
        val sweep = directions(Tensor(sumF[0], sumF[1], sumF[2]), Tensor(sumC[0], sumC[1], sumC[2]), 0.0)
        return Frame(noise, round3(edge), round3(sweep.weak), round3(if (sweep.strong > 0) sweep.weak / sweep.strong else 1.0))
    }

    /** [x0, y0, x1, y1] in pixeli: fata, cu putin par si barbie in jur. */
    fun faceRect(box: ImageMath.FaceBox, w: Int, h: Int): IntArray = intArrayOf(
        max(0, floor((box.x - 0.1 * box.w) * w).toInt()), max(0, floor((box.y - 0.15 * box.h) * h).toInt()),
        min(w, floor((box.x + 1.1 * box.w) * w).toInt()), min(h, floor((box.y + 1.1 * box.h) * h).toInt())
    )

    fun regionEdge(g: Gray, rect: IntArray, noise: Double): Directions? {
        val (x0, y0, x1, y1) = rect
        if (min(x1 - x0, y1 - y0) < MIN_FACE_PX) return null
        val cw = (x1 - x0) / COARSE
        val ch = (y1 - y0) / COARSE
        val c = tensor(coarseOf(g, x0, y0, cw, ch), 0, 0, cw, ch)
        if (c.xx + c.yy <= MIN_ENERGY + 3 * noise) return null
        val v = directions(tensor(g, x0, y0, x1, y1), c, noise)
        return if (v.weak < NOISE_EATEN) null else v
    }

    fun mainBoxes(boxes: List<ImageMath.FaceBox>): List<ImageMath.FaceBox> {
        val big = boxes.filter { it.w * it.h >= MIN_FACE_AREA }
        val top = big.maxOfOrNull { it.w * it.h } ?: 0.0
        return big.filter { it.w * it.h >= MAIN_FACE_SHARE * top }
    }

    /**
     * `half` e poza la jumatate; `full` da zona fetei la rezolutie intreaga (dreptunghiul primit),
     * citita doar cand chiar se foloseste.
     */
    fun measure(half: Gray, fullW: Int, fullH: Int, boxes: List<ImageMath.FaceBox>, full: (IntArray) -> Gray): Result {
        val frame = frameEdges(half)
        var face: Double? = null
        var fine: Double? = null
        var streak = 1.0
        for (box in mainBoxes(boxes)) {
            val v = regionEdge(half, faceRect(box, half.w, half.h), frame.noise) ?: continue
            val best = face
            if (best != null && v.weak <= best) continue
            face = v.weak
            streak = v.weak / v.strong
            fine = null
            val rect = faceRect(box, fullW, fullH)
            if (frame.noise < FINE_MAX_NOISE && rect[2] > rect[0] && rect[3] > rect[1]) {
                val crop = full(rect)
                fine = regionEdge(crop, intArrayOf(0, 0, crop.w, crop.h), frame.noise)?.weak
            }
        }
        return Result(face?.let { round3(it) }, fine?.let { round3(it) }, frame.frameEdge, face?.let { round3(streak) }, frame.sweepEdge, frame.sweepStreak)
    }
}
