package com.luminculler.app.plugins

import android.content.Context
import java.util.Calendar

/**
 * Registrul comun al notificărilor de chemare (raportul Muse val 5, V2-1): cel mult UNA pe zi,
 * în total. Amintirea de la 9:15, capsula sau proba de la 10:00 și rezumatul de la 20:30 nu se
 * știau între ele și puteau cădea în aceeași zi.
 *
 * Priorități:
 * 1. capsula și mementoul de probă (rare, cerute de om): pleacă mereu și ocupă ziua;
 * 2. rezumatul de seară: doar pe o zi încă liberă;
 * 3. amintirea de dimineață: doar pe o zi liberă, fără capsulă/probă programată în ziua aceea,
 *    și cel mult 3 pe săptămână.
 * 4. „Decembrie e gata” (ziua 1, seara): își ține ziua față de amintirea de dimineață; dacă ziua
 *    s-a ocupat totuși, trece pe 2 (vezi MonthAlbumReceiver).
 * Progresul analizei din fundal nu e o chemare și nu trece pe aici.
 */
object NotificationDay {
    private const val PREFS = "lumin_notification_day"
    private const val MEMORY_PER_WEEK = 3

    private fun key(cal: Calendar): String =
        "%04d-%02d-%02d".format(cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))

    private fun todayKey(): String = key(Calendar.getInstance())

    fun taken(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("day", null) == todayKey()

    fun take(context: Context, kind: String) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val edit = prefs.edit().putString("day", todayKey()).putString("kind", kind)
        if (kind == "memory") {
            val now = System.currentTimeMillis()
            val recent = (prefs.getString("memories", "") ?: "").split(',').mapNotNull { it.toLongOrNull() }
                .filter { now - it < 7L * 86_400_000L }
            edit.putString("memories", (recent + now).joinToString(","))
        }
        edit.apply()
    }

    /** Capsula sau proba programate pentru ziua de `at` (ca amintirea de dimineață să le lase locul). */
    fun reserve(context: Context, at: Long) {
        val cal = Calendar.getInstance().apply { timeInMillis = at }
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val days = (prefs.getStringSet("reserved", emptySet()) ?: emptySet()).toMutableSet()
        days.add(key(cal))
        prefs.edit().putStringSet("reserved", days).apply()
    }

    /** Ziua albumului lunar (una singură, separat de capsule, ca să poată fi și eliberată); null = niciuna. */
    fun reserveMonth(context: Context, at: Long?) {
        val edit = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        if (at == null) edit.remove("reserved_month") else edit.putString("reserved_month", key(Calendar.getInstance().apply { timeInMillis = at }))
        edit.apply()
    }

    fun reservedToday(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("reserved_month", null) == todayKey() ||
            (context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("reserved", emptySet()) ?: emptySet()).contains(todayKey())

    fun memoryAllowed(context: Context): Boolean {
        if (taken(context) || reservedToday(context)) return false
        val now = System.currentTimeMillis()
        val recent = (context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("memories", "") ?: "")
            .split(',').mapNotNull { it.toLongOrNull() }.count { now - it < 7L * 86_400_000L }
        return recent < MEMORY_PER_WEEK
    }
}
