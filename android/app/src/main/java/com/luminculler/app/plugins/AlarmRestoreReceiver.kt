package com.luminculler.app.plugins

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.util.Calendar

/** Ora următoarei alarme zilnice, pe ceasul de acum al telefonului (Calendar, nu +24 h: ora de vară nu o mută). */
object AlarmTimes {
    /** Atât poate întârzia un mesaj ca să mai aibă sens în ziua lui (telefonul repornea exact atunci). */
    private const val LATE_MS = 2L * 60L * 60L * 1000L
    const val SOON_MS = 60_000L

    /** `lateOk`: ora de azi tocmai a trecut fără mesaj, deci mai poate pleca acum. Altfel, mâine. */
    fun next(now: Long, hour: Int, minute: Int, lateOk: Boolean = false): Long {
        val slot = Calendar.getInstance().apply {
            timeInMillis = now
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (slot.timeInMillis > now) return slot.timeInMillis
        if (lateOk && now - slot.timeInMillis <= LATE_MS) return now + SOON_MS
        slot.add(Calendar.DAY_OF_YEAR, 1)
        return slot.timeInMillis
    }

    fun sameDay(a: Long, b: Long): Boolean {
        val x = Calendar.getInstance().apply { timeInMillis = a }
        val y = Calendar.getInstance().apply { timeInMillis = b }
        return x.get(Calendar.YEAR) == y.get(Calendar.YEAR) && x.get(Calendar.DAY_OF_YEAR) == y.get(Calendar.DAY_OF_YEAR)
    }
}

/**
 * Android pierde alarmele la repornirea telefonului, iar o schimbare de fus sau de ceas le lasă pe ora veche.
 * Până la prima deschidere a aplicației nu mai venea nimic: nici mementoul că se termină proba gratuită.
 *
 * Doar pune alarmele la loc, din ce au salvat receptoarele lor; nu citește poze și nu arată nimic. Ce a oprit
 * omul nu e salvat ca pornit, deci rămâne oprit. Ce s-a pierdut azi mai poate pleca o dată, cel mult un mesaj
 * (NotificationDay); ce era pentru alte zile, nu.
 */
class AlarmRestoreReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_TIME_CHANGED -> Unit
            else -> return
        }
        val sendsNow = runCatching { CapsuleReceiver.rearm(context) }.getOrDefault(false)
        runCatching { DailyDigestReceiver.rearm(context, !sendsNow) }
        runCatching { MonthAlbumReceiver.rearm(context, !sendsNow) }
        runCatching { MorningMemoryReceiver.rearm(context, !sendsNow) }
    }
}
