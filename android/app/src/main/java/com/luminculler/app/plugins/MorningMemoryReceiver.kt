package com.luminculler.app.plugins

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.Calendar

/**
 * „Acum un an”, dimineața: dacă în ziua asta, în anii trecuți, ai făcut poze,
 * o notificare cu cea mai bună dintre ele și butoanele „Trimite” și „Vezi”.
 *
 * Poza o alege aplicația (păstrată / scor AI), pentru zilele următoare, la
 * fiecare pornire (schedule). Dacă aplicația n-a mai fost deschisă de mult și
 * ziua nu e în listă, se ia prima poză găsită în MediaStore din aceeași zi.
 * Alarmă inexactă zilnică, ca DailyDigestReceiver; programarea se reface la
 * fiecare pornire și după repornirea telefonului (AlarmRestoreReceiver).
 */
class MorningMemoryReceiver : BroadcastReceiver() {

    companion object {
        private const val PREFS = "lumin-morning-memory"
        private const val CHANNEL_ID = "lumin-culler-memories"
        private const val NOTIFICATION_ID = 4204
        private const val REQUEST_CODE = 4204
        private const val MAX_YEARS = 15
        private const val HOUR = 9
        private const val MINUTE = 15
        const val ACTION_SHARE = "share_memory"
        const val ACTION_SEE = "see_memory"

        private fun alarmIntent(context: Context): PendingIntent =
            PendingIntent.getBroadcast(
                context, REQUEST_CODE,
                Intent(context, MorningMemoryReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

        fun schedule(
            context: Context, hour: Int, minute: Int,
            texts: JSONObject, picks: JSONObject
        ) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("texts", texts.toString())
                .putString("picks", picks.toString())
                .putInt("hour", hour).putInt("minute", minute).putBoolean("armed", true)
                .apply()
            setAlarm(context, AlarmTimes.next(System.currentTimeMillis(), hour, minute))
        }

        private fun setAlarm(context: Context, at: Long) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.setInexactRepeating(AlarmManager.RTC_WAKEUP, at, AlarmManager.INTERVAL_DAY, alarmIntent(context))
        }

        /** Alarma pusă la loc (AlarmRestoreReceiver) sau pe ora exactă de mâine, după fiecare rulare. */
        fun rearm(context: Context, lateOk: Boolean) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            if (!prefs.getBoolean("armed", false)) return
            val ran = prefs.getString("ran", null) == dayKey(Calendar.getInstance())
            setAlarm(context, AlarmTimes.next(System.currentTimeMillis(), prefs.getInt("hour", HOUR), prefs.getInt("minute", MINUTE), lateOk && !ran))
        }

        fun cancel(context: Context) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.cancel(alarmIntent(context))
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("armed", false).apply()
        }

        fun dayKey(cal: Calendar): String =
            String.format(java.util.Locale.US, "%02d-%02d", cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))

        /** Prima poză din aceeași zi, din anii trecuți (cel mai recent an întâi). */
        private fun fallbackPick(context: Context): Pair<String, Int>? {
            val today = Calendar.getInstance()
            for (years in 1..MAX_YEARS) {
                val start = (today.clone() as Calendar).apply {
                    add(Calendar.YEAR, -years)
                    set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
                }.timeInMillis
                val end = start + 86_400_000L
                val id = runCatching {
                    context.contentResolver.query(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                        arrayOf(MediaStore.Images.Media._ID),
                        "${MediaStore.Images.Media.DATE_TAKEN} >= ? AND ${MediaStore.Images.Media.DATE_TAKEN} < ?",
                        arrayOf(start.toString(), end.toString()),
                        "${MediaStore.Images.Media.DATE_TAKEN} ASC"
                    )?.use { c -> if (c.moveToFirst()) c.getLong(0) else null }
                }.getOrNull() ?: continue
                return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id).toString() to years
            }
            return null
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit().putString("ran", dayKey(Calendar.getInstance())).apply()
        runCatching { rearm(context, false) }
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!enabled || !permitted) return
        val texts = runCatching { JSONObject(prefs.getString("texts", "{}")!!) }.getOrDefault(JSONObject())
        val picks = runCatching { JSONObject(prefs.getString("picks", "{}")!!) }.getOrDefault(JSONObject())
        val today = picks.optJSONObject(dayKey(Calendar.getInstance()))
        // Fără o alegere a aplicației pentru ziua asta, notificarea tace (Muse val 5, V4-3): rezerva
        // nativă lua prima poză a zilei din telefon (o captură, un bon, o poză respinsă).
        if (today == null) return
        val uri = today.optString("uri")
        val years = today.optInt("years", 1)
        if (uri.isEmpty()) return
        // O singură chemare pe zi (V2-1): amintirea cedează locul capsulei, probei și serii.
        if (!NotificationDay.memoryAllowed(context)) return

        val title = (if (years == 1) texts.optString("title1", "1 year ago today") else texts.optString("titleN", "{years} years ago today"))
            .replace("{years}", years.toString())
        val body = texts.optString("body", "")
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, texts.optString("channel", "Memories"), NotificationManager.IMPORTANCE_DEFAULT)
        )
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(LuminWidgetProvider.launch(context, ACTION_SEE, REQUEST_CODE))
        texts.optString("share").takeIf { it.isNotEmpty() }?.let {
            builder.addAction(0, it, LuminWidgetProvider.launch(context, ACTION_SHARE, REQUEST_CODE + 1))
        }
        texts.optString("see").takeIf { it.isNotEmpty() }?.let {
            builder.addAction(0, it, LuminWidgetProvider.launch(context, ACTION_SEE, REQUEST_CODE + 2))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            sharpPreview(context, Uri.parse(uri), 1080)?.let { thumb ->
                builder.setLargeIcon(thumb)
                    .setStyle(NotificationCompat.BigPictureStyle().bigPicture(thumb).bigLargeIcon(null as Bitmap?).setSummaryText(body))
            }
        }
        // Ce poză a arătat notificarea: „Trimite” trimite exact poza asta.
        prefs.edit().putString("shown", uri).apply()
        runCatching { manager.notify(NOTIFICATION_ID, builder.build()) }
        NotificationDay.take(context, "memory")
    }
}
