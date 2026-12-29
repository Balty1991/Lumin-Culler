package com.luminculler.app.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Închiderea aplicației în timpul analizei: nimic nu aruncă, modelul se închide abia după treaba începută. */
class PluginWorkTest {

    @Test
    fun raspunsulSositDupaOprireNuArunca() {
        val fir = Executors.newSingleThreadExecutor()
        val ascultatori = fir.pentruAscultatori()
        fir.shutdown()
        var rulat = false
        ascultatori.execute { rulat = true }
        assertEquals(false, rulat)
    }

    @Test
    fun modelulSeInchideDupaTreabaInceputa() {
        val fir = Executors.newSingleThreadExecutor()
        val pasi = Collections.synchronizedList(mutableListOf<String>())
        val drum = CountDownLatch(1)
        fir.execute { drum.await(5, TimeUnit.SECONDS); pasi.add("inferenta") }
        fir.opresteSiInchide { pasi.add("inchis") }
        assertTrue(pasi.isEmpty())
        drum.countDown()
        assertTrue(fir.awaitTermination(5, TimeUnit.SECONDS))
        assertEquals(listOf("inferenta", "inchis"), pasi)
    }

    @Test
    fun aDouaOprireNuArunca() {
        val fir = Executors.newSingleThreadExecutor()
        fir.opresteSiInchide { }
        fir.opresteSiInchide { }
    }
}
