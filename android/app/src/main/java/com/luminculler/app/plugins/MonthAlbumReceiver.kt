package com.luminculler.app.plugins

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.Calendar

/**
 * „Decembrie e gata”: o dată pe lună, pe 1 la 19:00, când albumul lunii are destule poze (hotărât în
 * JS, src/lumin/monthAlbumNotif.ts). Atingerea deschide albumul.
 *
 * O singură chemare pe zi (NotificationDay): dacă ziua de 1 e deja ocupată, trece pe 2, la aceeași
 * oră; dacă și ziua de 2 e ocupată, tace. După repornirea telefonului o reface AlarmRestoreReceiver.
 */
class MonthAlbumReceiver : BroadcastReceiver() {

    companion object {
        private const val PREFS = "cherrypic-month-album"
        private const val CHANNEL_ID = "cherrypic-month-album"
        private const val NOTIFICATION_ID = 4205
        private const val REQUEST_CODE = 4205
        /** Cu id-ul albumului după două puncte: „month_album:2026-12”. */
        const val ACTION = "month_album"

        /** A doua zi, la aceeași oră, dar numai de pe 1 pe 2: mai departe notificarea nu se plimbă. */
        fun nextTry(at: Long): Long? {
            val day = Calendar.getInstance().apply { timeInMillis = at }
            if (day.get(Calendar.DAY_OF_MONTH) != 1) return null
            day.add(Calendar.DAY_OF_YEAR, 1)
            return day.timeInMillis
        }

        fun launchAction(id: String?): String = if (id.isNullOrEmpty()) ACTION else "$ACTION:$id"

        private fun alarmIntent(context: Context): PendingIntent =
            PendingIntent.getBroadcast(
                context, REQUEST_CODE,
                Intent(context, MonthAlbumReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

        private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        fun schedule(context: Context, at: Long, title: String, body: String, id: String, channel: String?) {
            if (at <= System.currentTimeMillis() || title.isEmpty()) return
            // Albumul ăsta a fost deja anunțat: nu a doua oară.
            if (id.isNotEmpty() && prefs(context).getString("shown", null) == id) return
            prefs(context).edit()
                .putString("title", title).putString("body", body).putString("id", id).putString("channel", channel).putLong("at", at)
                .apply()
            setAlarm(context, at)
        }

        private fun setAlarm(context: Context, at: Long) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.set(AlarmManager.RTC_WAKEUP, at, alarmIntent(context))
            NotificationDay.reserveMonth(context, at)
        }

        /** Alarma pusă la loc (AlarmRestoreReceiver): ziua ei, ce s-a pierdut azi, sau a doua zi. */
        fun rearm(context: Context, lateOk: Boolean) {
            val saved = prefs(context)
            if (saved.getString("title", null) == null) return
            val at = saved.getLong("at", 0L)
            val now = System.currentTimeMillis()
            val next = when {
                at > now -> at
                lateOk && AlarmTimes.sameDay(at, now) -> now + AlarmTimes.SOON_MS
                else -> nextTry(at)?.takeIf { it > now } ?: return
            }
            setAlarm(context, next)
        }

        fun cancel(context: Context) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.cancel(alarmIntent(context))
            NotificationDay.reserveMonth(context, null)
            prefs(context).edit().remove("title").apply()
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val saved = prefs(context)
        val title = saved.getString("title", null) ?: return
        val body = saved.getString("body", null) ?: ""
        val id = saved.getString("id", null)
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!enabled || !permitted) return
        if (NotificationDay.taken(context)) {
            val later = nextTry(saved.getLong("at", 0L)) ?: return
            if (later <= System.currentTimeMillis()) return
            saved.edit().putLong("at", later).apply()
            setAlarm(context, later)
            return
        }
        NotificationDay.take(context, "month")

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, saved.getString("channel", null) ?: "Album", NotificationManager.IMPORTANCE_DEFAULT)
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(LuminWidgetProvider.launch(context, launchAction(id), REQUEST_CODE))
            .build()
        runCatching { manager.notify(NOTIFICATION_ID, notification) }
        saved.edit().putString("shown", id).remove("title").apply()
    }
}
