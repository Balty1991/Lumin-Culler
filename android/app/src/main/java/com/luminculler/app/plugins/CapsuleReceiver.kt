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
import org.json.JSONObject

/**
 * „Capsula timpului”: o notificare, o singură dată, în ziua în care se deschide
 * o capsulă („Ai o capsulă din noiembrie 2026”). Atingerea deschide Azi, unde
 * capsula așteaptă. Alarmele se refac la fiecare pornire a aplicației și, după
 * repornirea telefonului, din AlarmRestoreReceiver; de aceea sunt și salvate aici.
 * Tot pe aici trece mementoul de sfârșit de probă (id TRIAL_ID, lumin/trialReminder.ts).
 */
class CapsuleReceiver : BroadcastReceiver() {

    companion object {
        private const val CHANNEL_ID = "lumin-culler-capsules"
        private const val BASE_CODE = 5300
        private const val PREFS = "cherrypic-capsules"
        private const val TRIAL_ID = 950

        private fun store(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        /** Capsulele care încă n-au sunat, după id. */
        private fun saved(context: Context): Map<Int, JSONObject> {
            val out = HashMap<Int, JSONObject>()
            for ((k, v) in store(context).all) {
                val id = k.toIntOrNull() ?: continue
                out[id] = runCatching { JSONObject(v as String) }.getOrNull() ?: continue
            }
            return out
        }

        /** Azi mai are ceva de spus o capsulă sau proba: amintirea de dimineață îi lasă locul. */
        fun dueToday(context: Context): Boolean {
            val now = System.currentTimeMillis()
            return saved(context).values.any { AlarmTimes.sameDay(it.optLong("at"), now) }
        }

        /**
         * Alarmele puse la loc (AlarmRestoreReceiver). Din cele pierdute azi pleacă una singură, întâi proba;
         * cele din alte zile, niciuna: capsula se vede oricum în aplicație. `true` = una pleacă acum.
         */
        fun rearm(context: Context): Boolean {
            val now = System.currentTimeMillis()
            val missed = HashMap<Int, JSONObject>()
            for ((id, c) in saved(context)) {
                val at = c.optLong("at")
                if (at > now) setAlarm(context, id, at, c.optString("title"), c.optString("body"))
                else if (AlarmTimes.sameDay(at, now)) missed[id] = c
            }
            val id = if (missed.containsKey(TRIAL_ID)) TRIAL_ID
                else if (NotificationDay.taken(context)) return false
                else missed.keys.maxOrNull() ?: return false
            val c = missed[id] ?: return false
            setAlarm(context, id, now + AlarmTimes.SOON_MS, c.optString("title"), c.optString("body"))
            return true
        }

        private fun setAlarm(context: Context, id: Int, at: Long, title: String, body: String) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.set(AlarmManager.RTC_WAKEUP, at, intentFor(context, id, title, body))
        }

        private fun intentFor(context: Context, id: Int, title: String?, body: String?): PendingIntent =
            PendingIntent.getBroadcast(
                context, BASE_CODE + id,
                Intent(context, CapsuleReceiver::class.java).apply {
                    putExtra("id", id); putExtra("title", title); putExtra("body", body)
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

        fun schedule(context: Context, id: Int, at: Long, title: String, body: String) {
            if (at <= System.currentTimeMillis()) return
            store(context).edit().putString(id.toString(), JSONObject().put("at", at).put("title", title).put("body", body).toString()).apply()
            setAlarm(context, id, at, title, body)
        }

        fun cancel(context: Context, id: Int) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.cancel(intentFor(context, id, null, null))
            store(context).edit().remove(id.toString()).apply()
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        // A sunat: nu se mai pune la loc după o repornire.
        store(context).edit().remove(intent.getIntExtra("id", 0).toString()).apply()
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!enabled || !permitted) return
        val id = intent.getIntExtra("id", 0)
        val title = intent.getStringExtra("title") ?: return
        val body = intent.getStringExtra("body") ?: ""
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Capsule", NotificationManager.IMPORTANCE_DEFAULT))
        val n = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(LuminWidgetProvider.launch(context, "today", BASE_CODE + 1000 + id))
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(BASE_CODE + id, n) }
        NotificationDay.take(context, "capsule")
    }
}
