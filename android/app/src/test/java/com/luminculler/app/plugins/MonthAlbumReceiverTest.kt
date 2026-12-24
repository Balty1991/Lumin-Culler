package com.luminculler.app.plugins

import java.util.Calendar
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MonthAlbumReceiverTest {
    private fun at(day: Int): Long =
        Calendar.getInstance().apply { clear(); set(2027, Calendar.JANUARY, day, 19, 0, 0) }.timeInMillis

    @Test
    fun ziua_ocupata_trece_pe_2_si_atat() {
        assertEquals(at(2), MonthAlbumReceiver.nextTry(at(1)))
        assertNull(MonthAlbumReceiver.nextTry(at(2)))
    }

    @Test
    fun actiunea_poarta_albumul() {
        assertEquals("month_album:2026-12", MonthAlbumReceiver.launchAction("2026-12"))
        assertEquals("month_album", MonthAlbumReceiver.launchAction(null))
    }
}
