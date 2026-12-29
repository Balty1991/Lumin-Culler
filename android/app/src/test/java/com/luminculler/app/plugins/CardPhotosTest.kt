package com.luminculler.app.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CardPhotosTest {
    private val phone = setOf(CardPhotos.PHONE)
    private val both = setOf(CardPhotos.PHONE, "1a2b-3c4d")
    private val mia = "/storage/1A2B-3C4D/DCIM/Mia.jpg"
    private val luca = "/storage/1A2B-3C4D/DCIM/Luca.jpg"
    private val known = mapOf(1L to mia, 2L to luca)

    private fun judge(missing: List<Long>, mounted: Set<String>, away: Boolean = false, at: Map<String, Long> = emptyMap(), files: Set<String> = emptySet()) =
        CardPhotos.judge(missing, known, mounted, away, { paths -> at.filterKeys { it in paths } }, { it in files })

    @Test
    fun volumulDinCale() {
        assertEquals("1a2b-3c4d", CardPhotos.volumeOf(mia))
        assertEquals(CardPhotos.PHONE, CardPhotos.volumeOf("/storage/emulated/0/DCIM/Rex.jpg"))
        assertEquals(CardPhotos.PHONE, CardPhotos.volumeOf(null))
        assertTrue(CardPhotos.isAway(mia, phone))
        assertFalse(CardPhotos.isAway(mia, both))
        assertFalse(CardPhotos.isAway(null, phone))
    }

    @Test
    fun cardulScosNuInseamnaPozeSterse() {
        // 1 și 2 sunt pe card; 9 e o poză din telefon, ștearsă chiar atunci.
        val v = judge(listOf(1, 2, 9), phone)
        assertEquals(setOf(9L), v.gone)
        assertTrue(v.moved.isEmpty())
        // Un card scos înainte să fi apucat să ținem minte ce e pe el: nu se știe, deci rămân.
        assertTrue(judge(listOf(1, 2, 9), phone, away = true).gone.isEmpty())
        // Telefonul abia pornește: nici memoria lui nu e gata.
        assertTrue(judge(listOf(1, 9), emptySet()).gone.isEmpty())
    }

    @Test
    fun cardulIntorsRegasestePozele() {
        val v = judge(listOf(1, 2), both, at = mapOf(mia to 71L))
        assertEquals(mapOf(1L to 71L), v.moved)
        assertEquals(setOf(2L), v.gone)
        // Fișierul e acolo, dar galeria încă îl citește.
        assertTrue(judge(listOf(2), both, files = setOf(luca)).gone.isEmpty())
    }

    @Test
    fun randulDinFisier() {
        assertEquals(1L to mia, CardPhotos.parse(CardPhotos.line(1, mia)))
        assertNull(CardPhotos.parse("stricat"))
        assertNull(CardPhotos.parse("7\t"))
    }
}
