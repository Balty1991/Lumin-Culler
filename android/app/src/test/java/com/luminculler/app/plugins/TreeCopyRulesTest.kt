package com.luminculler.app.plugins

import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TreeCopyRulesTest {
    @Test
    fun poza_e_copiata_doar_cu_toti_octetii() {
        assertTrue(TreeCopyRules.complete(100, 100, 100))
        assertTrue(TreeCopyRules.complete(-1, 100, -1))
        assertFalse(TreeCopyRules.complete(100, 90, 90))
        assertFalse(TreeCopyRules.complete(100, 100, 64))
        assertFalse(TreeCopyRules.complete(-1, 0, 0))
    }

    @Test
    fun calea_ramane_in_folderul_ales() {
        assertEquals(listOf("Cherrypic", "2026", "12 Decembrie"), TreeCopyRules.segments("Cherrypic/2026//12 Decembrie/"))
        assertEquals(listOf("a"), TreeCopyRules.segments("../a/."))
        assertEquals(emptyList<String>(), TreeCopyRules.segments(""))
    }

    @Test
    fun cardul_plin_se_recunoaste() {
        assertTrue(TreeCopyRules.full(IOException("x", RuntimeException("write failed: ENOSPC (No space left on device)")), null, 5))
        assertTrue(TreeCopyRules.full(IllegalStateException("Failed to touch"), 2_000_000, 5_000_000))
        assertFalse(TreeCopyRules.full(IOException("EIO"), 50_000_000, 5_000_000))
        assertFalse(TreeCopyRules.full(IOException("EIO"), null, 5_000_000))
    }

    @Test
    fun jurnalul_si_stergerea() {
        val uri = "content://a/tree/1%3Ax/document/1%3Ax%2Fp|q.jpg"
        assertEquals(42L to uri, TreeCopyRules.journalParse(TreeCopyRules.journalLine(42, uri)))
        assertEquals(-1L to uri, TreeCopyRules.journalParse(TreeCopyRules.journalLine(-1, uri)))
        assertNull(TreeCopyRules.journalParse("stricat"))
        assertTrue(TreeCopyRules.mayDelete(100, 40))
        assertFalse(TreeCopyRules.mayDelete(100, 100))
    }
}
