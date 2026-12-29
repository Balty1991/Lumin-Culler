package com.luminculler.app.plugins

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.ContentUris
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.util.Size
import android.os.Build
import android.provider.MediaStore
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * „Ziua de azi”: seara, dacă azi s-au făcut poze, o notificare care spune câte
 * și deschide aplicația direct pe sortarea lor.
 *
 * Scopul aplicației, în cuvintele utilizatorului: „fac multe poze, dar uit să
 * le sortez; din 20–30 pe zi aș opri 3–5”. Uitarea e problema, deci aplicația
 * trebuie să vină ea, o dată pe zi, nu să aștepte să fie deschisă.
 *
 * Alarmă inexactă zilnică (fără permisiunea de alarme exacte), numărare
 * MediaStore pe ziua de azi, fără să citească nicio poză. Sub MIN_PHOTOS nu
 * deranjează. Textele vin din JS, în limba aplicației (scheduleDailyDigest).
 * Programarea se reface la fiecare pornire a aplicației și, după repornirea
 * telefonului, din AlarmRestoreReceiver.
 *
 * Când aplicația a văzut deja ziua, vorbește copia: „Azi am sortat 23 de poze
 * ca tine. Pe 19 sunt sigur — te întreb doar de 4.” (setAssistant), iar
 * atingerea duce la pozele de ales.
 */
class DailyDigestReceiver : BroadcastReceiver() {

    companion object {
        private const val PREFS = "lumin-daily-digest"
        private const val CHANNEL_ID = "lumin-culler-daily"
        private const val NOTIFICATION_ID = 4203
        private const val REQUEST_CODE = 4203
        private const val MIN_PHOTOS = 3
        private const val HOUR = 20
        private const val MINUTE = 30
        const val EXTRA_ACTION = "lumin_action"
        const val ACTION_TODAY = "today"
        /** „Trimite familiei”: deschide aplicația direct pe trimiterea pozei zilei. */
        const val ACTION_SHARE = "share_pod"
        /** „Vezi ziua”: deschide pozele zilei, fără sortare. */
        const val ACTION_DAY = "see_day"

        private fun alarmIntent(context: Context): PendingIntent =
            PendingIntent.getBroadcast(
                context, REQUEST_CODE,
                Intent(context, DailyDigestReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

        fun schedule(
            context: Context, hour: Int, minute: Int, title: String, body: String, channelName: String,
            shareLabel: String? = null, dayLabel: String? = null
        ) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("title", title)
                .putString("body", body)
                .putString("channel", channelName)
                .putString("share", shareLabel)
                .putString("day", dayLabel)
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
            val ran = prefs.getString("ran", null) == todayKey()
            setAlarm(context, AlarmTimes.next(System.currentTimeMillis(), prefs.getInt("hour", HOUR), prefs.getInt("minute", MINUTE), lateOk && !ran))
        }

        /**
         * Mesajul copiei pentru ziua `day` („2026-11-27”), compus în JS din datele
         * zilei (lumin/dailyAssistant.ts). Titlu gol = azi n-a fost nimic nou.
         * `known` = pozele de azi deja văzute de aplicație.
         */
        fun setAssistant(context: Context, day: String, title: String, body: String, action: String, known: Int) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("ai_day", day)
                .putString("ai_title", title)
                .putString("ai_body", body)
                .putString("ai_action", action)
                .putInt("ai_known", known)
                .apply()
        }

        /**
         * Mesajul pentru duminica `day` („2027-01-03”), dacă aplicația nu e deschisă până atunci. Se mută la
         * fiecare deschidere; spus o dată, tace până la următoarea.
         */
        fun setWeekNote(context: Context, day: String, title: String, body: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("week_day", day).putString("week_title", title).putString("week_body", body)
                .apply()
        }

        private fun todayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

        fun cancel(context: Context) {
            val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarms.cancel(alarmIntent(context))
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("armed", false).apply()
        }

        private fun photosToday(context: Context): Int {
            val start = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }.timeInMillis
            return runCatching {
                context.contentResolver.query(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    arrayOf(MediaStore.Images.Media._ID),
                    // Fără capturi de ecran: „Ai făcut 5 poze azi” ducea la o zi doar cu capturi.
                    "${MediaStore.Images.Media.DATE_TAKEN} >= ? AND (${MediaStore.Images.Media.BUCKET_DISPLAY_NAME} IS NULL" +
                        " OR ${MediaStore.Images.Media.BUCKET_DISPLAY_NAME} NOT LIKE '%screenshot%')",
                    arrayOf(start.toString()),
                    null
                )?.use { it.count } ?: 0
            }.getOrDefault(0)
        }

        /** Data fotografierii (MediaStore), 0 dacă nu se poate citi. */
        private fun takenAt(context: Context, uri: android.net.Uri): Long = runCatching {
            context.contentResolver.query(uri, arrayOf(MediaStore.Images.Media.DATE_TAKEN), null, null, null)
                ?.use { c -> if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else 0L } ?: 0L
        }.getOrDefault(0L)

        /**
         * Miniatura ultimei poze de azi, pentru notificarea mare. Doar Android 10+
         * (loadThumbnail); fără ea notificarea rămâne text, ca înainte.
         */
        private fun latestThumbToday(context: Context): Bitmap? {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
            val start = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }.timeInMillis
            // Întâi poza aleasă de AI azi (cea de pe widget): pe ea o trimite „Trimite familiei”.
            // Doar dacă e chiar o poză de azi: alegerea widget-ului putea fi o amintire mai veche,
            // salvată azi (raportat: „Ai făcut 23 de poze azi” cu pisica din altă zi).
            LuminWidgetProvider.bestUriToday(context, start)?.let { best ->
                val uri = android.net.Uri.parse(best)
                if (takenAt(context, uri) >= start) sharpPreview(context, uri, 1080)?.let { return it }
            }
            return runCatching {
                val id = context.contentResolver.query(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    arrayOf(MediaStore.Images.Media._ID),
                    "${MediaStore.Images.Media.DATE_TAKEN} >= ?",
                    arrayOf(start.toString()),
                    "${MediaStore.Images.Media.DATE_TAKEN} DESC"
                )?.use { c -> if (c.moveToFirst()) c.getLong(0) else null } ?: return null
                val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                sharpPreview(context, uri, 1080)
            }.getOrNull()
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit().putString("ran", todayKey()).apply()
        runCatching { rearm(context, false) }
        val count = photosToday(context)
        // Aplicația a văzut ziua de azi: vorbește copia, cu cifrele ei. Fără nimic de spus
        // tace, afară de cazul în care s-au mai făcut destule poze pe care nu le-a văzut.
        val aiToday = prefs.getString("ai_day", null) == todayKey()
        val aiTitle = if (aiToday) prefs.getString("ai_title", null)?.takeIf { it.isNotBlank() } else null
        // Duminica, fără aplicație deschisă azi și fără destule poze ca seara să vorbească despre ele.
        val week = if (!aiToday && count < MIN_PHOTOS && prefs.getString("week_day", null) == todayKey())
            prefs.getString("week_title", null)?.takeIf { it.isNotBlank() } else null
        if (aiTitle == null && week == null) {
            if (count < MIN_PHOTOS) return
            if (aiToday && count - prefs.getInt("ai_known", 0) < MIN_PHOTOS) return
        }
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!enabled || !permitted) return
        // O singură chemare pe zi (Muse val 5, V2-1): dacă a vorbit deja capsula sau proba, seara tace.
        if (NotificationDay.taken(context)) return
        NotificationDay.take(context, "evening")
        if (week != null) prefs.edit().remove("week_day").apply()

        val title = aiTitle ?: week ?: (prefs.getString("title", null) ?: "{n} photos today").replace("{n}", count.toString())
        val body = if (aiTitle != null) {
            prefs.getString("ai_body", null) ?: ""
        } else if (week != null) {
            prefs.getString("week_body", null) ?: ""
        } else {
            (prefs.getString("body", null) ?: "Tap and the AI picks the best ones.").replace("{n}", count.toString())
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, prefs.getString("channel", null) ?: "Today", NotificationManager.IMPORTANCE_DEFAULT)
        )
        val action = if (aiTitle != null) {
            prefs.getString("ai_action", null)?.takeIf { it.isNotBlank() } ?: ACTION_TODAY
        } else {
            ACTION_TODAY
        }
        val open = LuminWidgetProvider.launch(context, action, REQUEST_CODE)
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(open)
        // Cu poza zilei în notificare: îți amintește de ce merită deschisă.
        if (week == null) latestThumbToday(context)?.let { thumb ->
            builder.setLargeIcon(thumb)
                .setStyle(NotificationCompat.BigPictureStyle().bigPicture(thumb).bigLargeIcon(null as Bitmap?).setSummaryText(body))
        }
        // Butoanele de sub poză: trimisă familiei sau văzută, fără să cauți prin aplicație.
        if (week == null) prefs.getString("share", null)?.takeIf { it.isNotEmpty() }?.let {
            builder.addAction(0, it, LuminWidgetProvider.launch(context, ACTION_SHARE, REQUEST_CODE + 1))
        }
        if (week == null) prefs.getString("day", null)?.takeIf { it.isNotEmpty() }?.let {
            builder.addAction(0, it, LuminWidgetProvider.launch(context, ACTION_DAY, REQUEST_CODE + 2))
        }
        val notification = builder.build()
        runCatching { manager.notify(NOTIFICATION_ID, notification) }
    }
}
