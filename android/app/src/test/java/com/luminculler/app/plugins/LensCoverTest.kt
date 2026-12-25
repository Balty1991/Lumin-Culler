package com.luminculler.app.plugins

import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Aceleasi date ca src/core/lensCover.test.ts. */
class LensCoverTest {
    private fun pattern(s: List<Int>): IntArray = IntArray(LensCover.SIDE * LensCover.SIDE) { i ->
        val x = i % LensCover.SIDE
        val y = i / LensCover.SIDE
        val under = 30 + ((x / 8 * 7919 + y / 8 * 104729) % 1009) % 60
        val dx = (x - s[0]).toDouble()
        val dy = (y - s[1]).toDouble()
        val far = sqrt(dx * dx + dy * dy).toInt() - s[2]
        val soft = s[3]
        val share = if (soft > 0) max(0, min(soft, soft - far)) else if (far <= 0) 1 else 0
        val all = if (soft > 0) soft else 1
        fun band(c: Int) = (c * share + under * (all - share)) / all
        (0xff shl 24) or (band(s[4]) shl 16) or (band(s[5]) shl 8) or band(s[6])
    }

    @Test
    fun paritate_cu_ts() {
        val file = listOf("../../src/core/lensCover.parity.txt", "src/core/lensCover.parity.txt").map(::File).first { it.exists() }
        val lines = file.readLines().filter { it.isNotBlank() && !it.startsWith("#") }
        assertTrue(lines.size >= 5)
        for (line in lines) {
            val p = line.split("|").map { it.trim() }
            val got = LensCover.measure(pattern(p.take(4).joinToString(" ").split(" ").map { it.toInt() }))
            if (p[4] == "-") assertNull(line, got) else assertEquals(line, p[4].toDouble(), got ?: Double.NaN, 0.0011)
        }
    }
}
