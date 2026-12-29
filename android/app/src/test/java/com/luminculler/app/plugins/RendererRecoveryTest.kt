package com.luminculler.app.plugins

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RendererRecoveryTest {
    @Test
    fun memoriaPutinaRedeschidePaginaIarCadereaRepetataSeOpreste() {
        val minute = RendererRecovery.WINDOW_MS
        // Omorâtă rar: de fiecare dată, o pagină nouă.
        for (i in 1..6) assertTrue(RendererRecovery.mayReopen(i * minute))
        // De trei ori la rând: ne oprim, iar următoarea deschidere are din nou voie.
        val t = 20 * minute
        assertTrue(RendererRecovery.mayReopen(t))
        assertTrue(RendererRecovery.mayReopen(t + 1_000))
        assertFalse(RendererRecovery.mayReopen(t + 2_000))
        assertTrue(RendererRecovery.mayReopen(t + 3_000))
    }
}
