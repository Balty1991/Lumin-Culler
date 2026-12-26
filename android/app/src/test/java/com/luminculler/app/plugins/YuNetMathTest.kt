package com.luminculler.app.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class YuNetMathTest {
    private fun hit(l: Float, t: Float, r: Float, b: Float, s: Float) = YuNetMath.Hit(l, t, r, b, s)

    @Test fun citesteCutiaDinPatratelulEi() {
        val n = 640 / 32
        val cls = FloatArray(n * n); val obj = FloatArray(n * n); val box = FloatArray(4 * n * n)
        val i = 3 * n + 5
        cls[i] = 0.9f; obj[i] = 0.9f; box[4 * i] = 0.5f; box[4 * i + 1] = 0.25f // latura = exp(0) * 32
        val out = mutableListOf<YuNetMath.Hit>()
        YuNetMath.decode(32, cls, obj, box, 0.6f, out)
        assertEquals(1, out.size)
        assertEquals(5.5f * 32 - 16, out[0].left, 0.01f)
        assertEquals(3.25f * 32 - 16, out[0].top, 0.01f)
        assertEquals(32f, out[0].right - out[0].left, 0.01f)
        assertEquals(0.9f, out[0].score, 0.001f)
    }

    @Test fun aceeasiFataOSinguraData_douaAlaturateRaman() {
        val r = YuNetMath.distinct(listOf(hit(0f, 0f, 40f, 40f, .7f), hit(2f, 2f, 42f, 42f, .9f), hit(38f, 0f, 78f, 40f, .8f)))
        assertEquals(listOf(.9f, .8f), r.map { it.score })
    }

    @Test fun fataTaiataDeBucataNuSePune_ceaDinMargineaPozeiDa() {
        assertTrue(YuNetMath.cutByTile(doubleArrayOf(0.0, 100.0, 30.0, 140.0), 640, 640, 200, 0, 1000, 640))
        assertFalse(YuNetMath.cutByTile(doubleArrayOf(0.0, 100.0, 30.0, 140.0), 640, 640, 0, 0, 1000, 640))
        assertFalse(YuNetMath.cutByTile(doubleArrayOf(50.0, 100.0, 90.0, 140.0), 640, 640, 200, 0, 1000, 640))
    }
}
