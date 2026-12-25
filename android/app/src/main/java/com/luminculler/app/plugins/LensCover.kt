package com.luminculler.app.plugins

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Un deget peste obiectiv. Port 1:1 al src/core/lensCover.ts, unde sunt explicate masura si pragurile. */
object LensCover {
    const val SIDE = 320
    private const val SMALL = 80
    private const val GRID = 20
    private const val CELL = 4
    private const val SMOOTH = 6.0
    private const val RED_CELL = 1.25
    private const val BLUE_CELL = 0.85
    private const val MIN_AREA = 0.12
    private const val MIN_SIDE = 0.4
    private const val RED = 1.75
    private const val BLUE = 0.65
    private const val REST_DETAIL = 15.0
    private const val SOFT_EDGE = 0.4
    private const val REACH = 6
    private const val MIN_STEP = 40.0
    private const val MIN_CROSSINGS = 4

    private fun at(values: List<Double>, p: Double): Double = values.sorted()[floor((values.size - 1) * p).toInt()]

    /** `pixels` = ARGB 320x320. Cat din poza e acoperit, sau null cand nu arata a deget. */
    fun measure(pixels: IntArray): Double? {
        if (pixels.size != SIDE * SIDE) return null
        val s = DoubleArray(SMALL * SMALL * 3)
        val k = SIDE / SMALL
        for (y in 0 until SIDE) for (x in 0 until SIDE) {
            val o = (y / k * SMALL + x / k) * 3
            val c = pixels[y * SIDE + x]
            s[o] += ((c shr 16) and 0xff).toDouble() / (k * k)
            s[o + 1] += ((c shr 8) and 0xff).toDouble() / (k * k)
            s[o + 2] += (c and 0xff).toDouble() / (k * k)
        }
        val g = DoubleArray(SMALL * SMALL) { 0.299 * s[it * 3] + 0.587 * s[it * 3 + 1] + 0.114 * s[it * 3 + 2] }
        val mean = DoubleArray(GRID * GRID * 3)
        val rough = DoubleArray(GRID * GRID)
        val mark = IntArray(GRID * GRID)
        for (c in mark.indices) {
            val cx = c % GRID * CELL
            val cy = c / GRID * CELL
            var e = 0.0
            for (y in cy until cy + CELL) for (x in cx until cx + CELL) {
                val i = y * SMALL + x
                for (b in 0 until 3) mean[c * 3 + b] += s[i * 3 + b] / (CELL * CELL)
                if (x > 0 && y > 0 && x < SMALL - 1 && y < SMALL - 1) {
                    val l = g[i - SMALL] + g[i + SMALL] + g[i - 1] + g[i + 1] - 4 * g[i]
                    e += l * l
                }
            }
            rough[c] = sqrt(e / (CELL * CELL))
            val r = mean[c * 3]
            val v = mean[c * 3 + 1]
            val b = mean[c * 3 + 2]
            mark[c] = if (r >= 30 && r >= RED_CELL * v && v >= BLUE_CELL * b && r - b >= 20 && rough[c] < SMOOTH) -1 else 0
        }
        val rest = rough.filterIndexed { c, _ -> mark[c] == 0 }
        var best = 0
        var size = 0
        var side = 0
        var id = 1
        for (c in mark.indices) {
            if (mark[c] != -1) continue
            val queue = ArrayList<Int>()
            val edges = IntArray(4)
            queue.add(c)
            mark[c] = id
            var q = 0
            while (q < queue.size) {
                val n = queue[q++]
                val x = n % GRID
                val y = n / GRID
                if (y == 0) edges[0]++
                if (y == GRID - 1) edges[1]++
                if (x == 0) edges[2]++
                if (x == GRID - 1) edges[3]++
                val around = intArrayOf(
                    if (x > 0) n - 1 else -1, if (x < GRID - 1) n + 1 else -1,
                    if (y > 0) n - GRID else -1, if (y < GRID - 1) n + GRID else -1
                )
                for (m in around) if (m >= 0 && mark[m] == -1) { mark[m] = id; queue.add(m) }
            }
            var touch = 0
            for (t in edges) touch = max(touch, t)
            if (touch > 0 && queue.size > size) { best = id; size = queue.size; side = touch }
            id++
        }
        val area = size.toDouble() / (GRID * GRID)
        if (area < MIN_AREA || side < MIN_SIDE * GRID || rest.isEmpty() || at(rest, 0.75) < REST_DETAIL) return null
        var r = 0.0
        var v = 0.0
        var b = 0.0
        for (c in mark.indices) if (mark[c] == best) { r += mean[c * 3]; v += mean[c * 3 + 1]; b += mean[c * 3 + 2] }
        if (r < RED * v || b < BLUE * v) return null
        val steps = ArrayList<Double>()
        for (line in 0 until GRID) for (pos in 0 until GRID - 1) for (flat in booleanArrayOf(true, false)) {
            fun cell(p: Int) = mark[if (flat) line * GRID + p else p * GRID + line] == best
            if (cell(pos) == cell(pos + 1)) continue
            val from = max(0, (pos + 1) * CELL - REACH)
            val to = min(SMALL, (pos + 1) * CELL + REACH)
            fun px(p: Int, band: Int): Double {
                var sum = 0.0
                for (j in 0 until CELL) sum += s[(if (flat) (line * CELL + j) * SMALL + p else p * SMALL + line * CELL + j) * 3 + band]
                return sum / CELL
            }
            fun diff(p: Int, q: Int) = abs(px(p, 0) - px(q, 0)) + abs(px(p, 1) - px(q, 1)) + abs(px(p, 2) - px(q, 2))
            val total = diff(from, to - 1)
            if (total <= MIN_STEP) continue
            var top = 0.0
            for (p in from until to - 1) top = max(top, diff(p, p + 1))
            steps.add(top / total)
        }
        if (steps.size < MIN_CROSSINGS || at(steps, 0.5) > SOFT_EDGE) return null
        return floor(area * 1000 + 0.5) / 1000
    }
}
