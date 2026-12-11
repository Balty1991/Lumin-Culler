package com.luminculler.app.plugins

/**
 * Ce produse Play dau Premium pe viață. Funcții pure, ca să se poată testa fără Play
 * (vezi EntitlementTest).
 *
 * `lumin_premium_lifetime` e produsul unic vândut de vechiul Lumin Culler, același pachet
 * Play: cine l-a plătit nu trebuie să plătească din nou în Cherrypic (audit 11 dec. 2026).
 * ID-urile nu se redenumesc niciodată: Play leagă achizițiile de ele.
 */
object Entitlement {
    const val LIFETIME_ID = "cherrypic_pro_forever"
    const val LEGACY_LIFETIME_ID = "lumin_premium_lifetime"
    val LIFETIME_IDS = setOf(LIFETIME_ID, LEGACY_LIFETIME_ID)

    fun ownsLifetime(products: Collection<String>): Boolean = products.any { it in LIFETIME_IDS }
}
