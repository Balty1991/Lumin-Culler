package com.luminculler.app.plugins

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EntitlementTest {
    @Test
    fun pro_pe_viata_cherrypic() = assertTrue(Entitlement.ownsLifetime(listOf("cherrypic_pro_forever")))

    @Test
    fun pro_pe_viata_din_lumin_culler_vechi() = assertTrue(Entitlement.ownsLifetime(listOf("lumin_premium_lifetime")))

    @Test
    fun alte_produse_nu_dau_premium_pe_viata() {
        assertFalse(Entitlement.ownsLifetime(listOf("cherrypic_pro_lifetime")))
        assertFalse(Entitlement.ownsLifetime(listOf("lumin_premium_monthly")))
        assertFalse(Entitlement.ownsLifetime(emptyList()))
    }
}
