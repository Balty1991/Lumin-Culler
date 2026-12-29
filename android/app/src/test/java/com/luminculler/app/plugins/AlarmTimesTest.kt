package com.luminculler.app.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class AlarmTimesTest {
    private fun at(month: Int, day: Int, hour: Int, minute: Int): Long =
        Calendar.getInstance().apply { clear(); set(2027, month, day, hour, minute, 0) }.timeInMillis

    @Test
    fun oraDeAziSauDeMaine() {
        assertEquals(at(Calendar.JANUARY, 5, 20, 30), AlarmTimes.next(at(Calendar.JANUARY, 5, 9, 0), 20, 30))
        assertEquals(at(Calendar.JANUARY, 6, 20, 30), AlarmTimes.next(at(Calendar.JANUARY, 5, 20, 30), 20, 30))
    }

    @Test
    fun repornitChiarAtunciMaiPoateSpuneCevaDarNuDimineataUrmatoare() {
        val now = at(Calendar.JANUARY, 5, 21, 0)
        assertEquals(now + AlarmTimes.SOON_MS, AlarmTimes.next(now, 20, 30, lateOk = true))
        assertEquals(at(Calendar.JANUARY, 6, 20, 30), AlarmTimes.next(at(Calendar.JANUARY, 5, 23, 0), 20, 30, lateOk = true))
        assertEquals(at(Calendar.JANUARY, 6, 20, 30), AlarmTimes.next(at(Calendar.JANUARY, 6, 0, 10), 20, 30, lateOk = true))
    }

    @Test
    fun oraDeVaraNuMutaSeara() {
        val before = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Europe/Bucharest"))
            // 28 martie 2027: ceasul sare o oră.
            assertEquals(at(Calendar.MARCH, 28, 20, 30), AlarmTimes.next(at(Calendar.MARCH, 27, 20, 31), 20, 30))
        } finally {
            TimeZone.setDefault(before)
        }
    }

    @Test
    fun aceeasiZi() {
        assertTrue(AlarmTimes.sameDay(at(Calendar.JANUARY, 5, 0, 1), at(Calendar.JANUARY, 5, 23, 59)))
        assertFalse(AlarmTimes.sameDay(at(Calendar.JANUARY, 5, 23, 59), at(Calendar.JANUARY, 6, 0, 1)))
    }
}
