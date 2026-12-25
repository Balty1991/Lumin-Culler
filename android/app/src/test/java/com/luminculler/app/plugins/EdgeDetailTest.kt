package com.luminculler.app.plugins

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Aceleasi date ca src/core/edgeDetail.test.ts: formula din Kotlin trebuie sa dea aceleasi cifre ca in TS. */
class EdgeDetailTest {
    private fun hash(a: Long, b: Long, c: Long, seed: Long): Long =
        ((a * 7919 + b * 104729 + c * 1299709 + seed * 15485863) % 1000003) * 37 % 1009

    private fun pattern(w: Int, h: Int, cell: Int, len: Int, noise: Int, seed: Long): EdgeDetail.Gray {
        val out = FloatArray(w * h)
        for (y in 0 until h) for (x in 0 until w) {
            var s = 0L
            for (k in 0 until len) s += 30 + hash(((x + k) / cell).toLong(), (y / cell).toLong(), 1, seed) % 200
            val n = if (noise > 0) hash(x.toLong(), y.toLong(), 2, seed) % (2 * noise + 1) - noise else 0L
            out[y * w + x] = ((s.toDouble() / len).toFloat().toDouble() + n).toFloat()
        }
        return EdgeDetail.Gray(out, w, h)
    }

    private fun measure(g: EdgeDetail.Gray, box: ImageMath.FaceBox): EdgeDetail.Result =
        EdgeDetail.measure(EdgeDetail.halve(g), g.w, g.h, listOf(box)) { (x0, y0, x1, y1) ->
            val w = x1 - x0
            val h = y1 - y0
            EdgeDetail.Gray(FloatArray(w * h) { g.data[(y0 + it / w) * g.w + x0 + it % w] }, w, h)
        }

    private fun same(line: String, want: String, got: Double?) {
        if (want == "-") assertNull(line, got) else assertEquals(line, want.toDouble(), got ?: Double.NaN, 0.0011)
    }

    @Test
    fun paritate_cu_ts() {
        val file = listOf("../../src/core/edgeDetail.parity.txt", "src/core/edgeDetail.parity.txt").map(::File).first { it.exists() }
        val lines = file.readLines().filter { it.isNotBlank() && !it.startsWith("#") }
        assertTrue(lines.size >= 5)
        for (line in lines) {
            val (spec, box, want) = line.split("|").map { it.trim().split(" ") }
            val s = spec.map { it.toInt() }
            val b = box.map { it.toDouble() }
            val got = measure(pattern(s[0], s[1], s[2], s[3], s[4], s[5].toLong()), ImageMath.FaceBox(b[0], b[1], b[2], b[3]))
            same(line, want[0], got.faceEdge)
            same(line, want[1], got.faceEdgeFine)
            same(line, want[2], got.frameEdge)
            same(line, want[3], got.faceStreak)
            same(line, want[4], got.sweepEdge)
            same(line, want[5], got.sweepStreak)
        }
    }
}
