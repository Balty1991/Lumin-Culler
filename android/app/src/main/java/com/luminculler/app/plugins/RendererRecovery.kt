package com.luminculler.app.plugins

/**
 * Procesul de randare al WebView-ului a murit: se poate redeschide pagina sau ne oprim?
 *
 * Memoria puțină îl omoară o dată, iar o pagină nouă merge. O cădere care se repetă imediat (un driver
 * grafic stricat) ar reporni însă pagina la nesfârșit: după a treia într-un minut, aplicația se închide,
 * iar la următoarea deschidere o ia de la capăt. Folosit din MainActivity.
 */
internal object RendererRecovery {
    const val WINDOW_MS = 60_000L
    const val MAX_REOPENS = 2
    private val deaths = ArrayList<Long>()

    /** `now`: SystemClock.elapsedRealtime(), nu ora telefonului, care se poate muta. */
    @Synchronized
    fun mayReopen(now: Long): Boolean {
        deaths.removeAll { now - it >= WINDOW_MS }
        deaths.add(now)
        if (deaths.size <= MAX_REOPENS) return true
        deaths.clear()
        return false
    }
}
