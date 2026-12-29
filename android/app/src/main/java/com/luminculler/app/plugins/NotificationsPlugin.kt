package com.luminculler.app.plugins

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * Notificari locale native.
 *
 * De ce exista: setarea "Notificari inteligente" folosea Notification API din
 * pagina, care in WebView-ul Android nu e disponibila — utilizatorul apasa
 * comutatorul si primea "Browserul de aici nu poate trimite notificari", un
 * mesaj despre un browser pe care el nu-l vede nicaieri, la o setare care nu
 * facea nimic. Aici notificarea e a sistemului: apare in bara de sus, ca
 * oricare alta, si merge offline.
 *
 * Scris de mana peste NotificationManager, fara @capacitor/local-notifications:
 * acelasi tipar ca restul plugin-urilor din proiect (vezi BillingPlugin.kt) —
 * androidx.core e deja dependinta, deci nu se adauga nimic in APK.
 *
 * NU e un push de fundal: aplicatia trebuie sa ruleze ca sa decida ca merita
 * o notificare (vezi state/smartNotification.ts). Un push adevarat ar cere
 * server + abonament, adica exact ce aplicatia asta nu are si nu vrea.
 */
@CapacitorPlugin(
    name = "Notifications",
    // Alias scris ca literal, nu ca referinta la constanta din companion-ul
    // aceleiasi clase: argumentele de adnotare trebuie sa fie constante de
    // compilare, iar referinta ar fi circulara.
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])]
)
class NotificationsPlugin : Plugin() {

    companion object {
        const val ALIAS = "notifications"
        private const val CHANNEL_ID = "lumin-culler-reminders"
        private const val NOTIFICATION_ID = 4201
    }

    /**
     * "Chiar pot trimite o notificare acum?" — nu doar permisiunea de la Android
     * 13 incoace, ci si comutatorul din setarile sistemului, pe care omul il
     * poate opri oricand din afara aplicatiei. Amandoua trebuie sa fie da.
     */
    private fun canNotify(): Boolean {
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return enabled
        val permitted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        return enabled && permitted
    }

    private fun statusResult(): JSObject {
        val result = JSObject()
        result.put("granted", canNotify())
        return result
    }

    /** Widgetul de pe ecranul telefonului (LuminWidgetProvider): text și poza zilei. */
    @PluginMethod
    fun updateWidget(call: PluginCall) {
        // Prinsă, ca la „Rama vie”: pe telefoane fără widget-uri excepția închidea aplicația.
        runCatching {
            LuminWidgetProvider.save(
                context,
                call.getString("title") ?: "Lumin AI",
                call.getString("subtitle") ?: "",
                call.getString("uri"),
                call.getString("shareLabel")
            )
        }
        call.resolve()
    }

    /** „Rama vie”: pozele de pe widget ({items: [{uri, label}]}). */
    @PluginMethod
    fun updateFrameWidget(call: PluginCall) {
        runCatching { FrameWidgetProvider.save(context, call.getArray("items") ?: com.getcapacitor.JSArray()) }
        call.resolve()
    }

    /** Poate lansatorul telefonului să fixeze widgetul la cererea aplicației? (Android 8+, nu toate lansatoarele.) */
    @PluginMethod
    fun canPinFrameWidget(call: PluginCall) {
        val ok = runCatching {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                android.appwidget.AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported
        }.getOrDefault(false)
        call.resolve(JSObject().put("supported", ok))
    }

    /** Cere lansatorului să pună „Rama vie” pe ecranul principal; omul confirmă în dialogul sistemului. */
    @PluginMethod
    fun pinFrameWidget(call: PluginCall) {
        val asked = runCatching {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) false
            else {
                val manager = android.appwidget.AppWidgetManager.getInstance(context)
                manager.isRequestPinAppWidgetSupported &&
                    manager.requestPinAppWidget(android.content.ComponentName(context, FrameWidgetProvider::class.java), null, null)
            }
        }.getOrDefault(false)
        call.resolve(JSObject().put("asked", asked))
    }

    /** Widgetul care spune câte poze așteaptă, cerut din aplicație; omul confirmă în dialogul sistemului. */
    @PluginMethod
    fun pinSortWidget(call: PluginCall) {
        val asked = runCatching {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) false
            else {
                val manager = android.appwidget.AppWidgetManager.getInstance(context)
                manager.isRequestPinAppWidgetSupported &&
                    manager.requestPinAppWidget(android.content.ComponentName(context, LuminWidgetProvider::class.java), null, null)
            }
        }.getOrDefault(false)
        call.resolve(JSObject().put("asked", asked))
    }

    /** Butonul din panoul rapid se poate cere doar de la Android 13. */
    @PluginMethod
    fun canAddSortTile(call: PluginCall) {
        call.resolve(JSObject().put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU))
    }

    @PluginMethod
    fun addSortTile(call: PluginCall) {
        val asked = runCatching {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) false
            else {
                val bar = context.getSystemService(android.app.StatusBarManager::class.java)
                bar.requestAddTileService(
                    android.content.ComponentName(context, SortTileService::class.java),
                    context.getString(com.luminculler.app.R.string.tile_label),
                    android.graphics.drawable.Icon.createWithResource(context, com.luminculler.app.R.drawable.ic_tile_cherry),
                    context.mainExecutor
                ) { }
                true
            }
        }.getOrDefault(false)
        call.resolve(JSObject().put("asked", asked))
    }

    @PluginMethod
    fun checkAccess(call: PluginCall) {
        call.resolve(statusResult())
    }

    @PluginMethod
    fun requestAccess(call: PluginCall) {
        if (canNotify()) {
            call.resolve(statusResult())
            return
        }
        // Sub Android 13 nu exista nicio permisiune de cerut: daca notificarile
        // sunt oprite, sunt oprite din setarile sistemului si doar de acolo se
        // pot reporni. Raspundem cinstit "nu", in loc sa deschidem un dialog
        // care nu exista.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            call.resolve(statusResult())
            return
        }
        requestPermissionForAlias(ALIAS, call, "accessCallback")
    }

    @PermissionCallback
    private fun accessCallback(call: PluginCall) {
        call.resolve(statusResult())
    }

    /**
     * Numele canalului vine din JS ca sa fie in limba aplicatiei — utilizatorul
     * il vede in Setari > Aplicatii > Notificari, unde poate opri exact acest
     * tip de notificare fara sa le opreasca pe toate.
     */
    /** Notificarea de seară „Ziua de azi” — vezi DailyDigestReceiver. Textele au {n} pentru numărul de poze. */
    @PluginMethod
    fun scheduleDailyDigest(call: PluginCall) {
        runCatching {
            DailyDigestReceiver.schedule(
                context,
                call.getInt("hour") ?: 20,
                call.getInt("minute") ?: 30,
                call.getString("title") ?: "{n}",
                call.getString("body") ?: "",
                call.getString("channelName") ?: "Today",
                call.getString("shareLabel"),
                call.getString("dayLabel")
            )
        }
        call.resolve()
    }

    /** Mesajul de seară al copiei, din datele zilei — vezi DailyDigestReceiver.setAssistant. */
    @PluginMethod
    fun setDailyAssistant(call: PluginCall) {
        runCatching {
            DailyDigestReceiver.setAssistant(
                context,
                call.getString("day") ?: "",
                call.getString("title") ?: "",
                call.getString("body") ?: "",
                call.getString("action") ?: DailyDigestReceiver.ACTION_TODAY,
                call.getInt("known") ?: 0
            )
        }
        call.resolve()
    }

    /** Mesajul pentru duminica următoare, dacă aplicația nu e deschisă până atunci — vezi DailyDigestReceiver.setWeekNote. */
    @PluginMethod
    fun setWeekNote(call: PluginCall) {
        runCatching {
            DailyDigestReceiver.setWeekNote(context, call.getString("day") ?: "", call.getString("title") ?: "", call.getString("body") ?: "")
        }
        call.resolve()
    }

    /**
     * „Acum un an” dimineața: textele (în limba aplicației) și poza aleasă
     * pentru fiecare din zilele următoare ({"MM-DD": {uri, years}}).
     */
    @PluginMethod
    fun scheduleMorningMemory(call: PluginCall) {
        runCatching {
            MorningMemoryReceiver.schedule(
                context,
                call.getInt("hour") ?: 9,
                call.getInt("minute") ?: 15,
                org.json.JSONObject(call.getObject("texts")?.toString() ?: "{}"),
                org.json.JSONObject(call.getObject("picks")?.toString() ?: "{}")
            )
        }
        call.resolve()
    }

    /** Capsula timpului: o notificare la data deschiderii ({id, at, title, body}). */
    @PluginMethod
    fun scheduleCapsule(call: PluginCall) {
        runCatching {
            CapsuleReceiver.schedule(
                context,
                call.getInt("id") ?: 0,
                call.getLong("at") ?: 0L,
                call.getString("title") ?: "",
                call.getString("body") ?: ""
            )
        }
        call.resolve()
    }

    @PluginMethod
    fun cancelCapsule(call: PluginCall) {
        runCatching { CapsuleReceiver.cancel(context, call.getInt("id") ?: 0) }
        call.resolve()
    }

    /** „Decembrie e gata”: {at, title, body, id, channelName} — vezi MonthAlbumReceiver.kt. */
    @PluginMethod
    fun scheduleMonthAlbum(call: PluginCall) {
        runCatching {
            MonthAlbumReceiver.schedule(
                context,
                call.getLong("at") ?: 0L,
                call.getString("title") ?: "",
                call.getString("body") ?: "",
                call.getString("id") ?: "",
                call.getString("channelName")
            )
        }
        call.resolve()
    }

    @PluginMethod
    fun cancelMonthAlbum(call: PluginCall) {
        runCatching { MonthAlbumReceiver.cancel(context) }
        call.resolve()
    }

    @PluginMethod
    fun cancelDailyDigest(call: PluginCall) {
        runCatching { DailyDigestReceiver.cancel(context) }
        call.resolve()
    }

    /**
     * Cu ce a fost deschisă aplicația (ex. „today” din notificarea de seară).
     * Se citește o singură dată: după răspuns, extra-ul e șters.
     */
    @PluginMethod
    fun consumeLaunchAction(call: PluginCall) {
        val result = JSObject()
        val intent = activity?.intent
        val action = intent?.getStringExtra(DailyDigestReceiver.EXTRA_ACTION)
        if (action != null) {
            intent.removeExtra(DailyDigestReceiver.EXTRA_ACTION)
            result.put("action", action)
        }
        call.resolve(result)
    }

    override fun handleOnNewIntent(intent: android.content.Intent) {
        super.handleOnNewIntent(intent)
        val action = intent.getStringExtra(DailyDigestReceiver.EXTRA_ACTION) ?: return
        activity?.intent = intent
        val data = JSObject()
        data.put("action", action)
        notifyListeners("launchAction", data)
        // Primită de pagină: altfel o reîncărcare a paginii o făcea încă o dată.
        if (hasListeners("launchAction")) intent.removeExtra(DailyDigestReceiver.EXTRA_ACTION)
    }

    @PluginMethod
    fun show(call: PluginCall) {
        val title = call.getString("title")
        if (title == null) {
            call.reject("title is required")
            return
        }
        val body = call.getString("body") ?: ""
        val channelName = call.getString("channelName") ?: "Reminders"

        val result = JSObject()
        if (!canNotify()) {
            result.put("shown", false)
            call.resolve(result)
            return
        }

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, channelName, NotificationManager.IMPORTANCE_DEFAULT)
            )
        }

        // La atingere se deschide aplicatia, nu se pierde tapul. FLAG_IMMUTABLE
        // e obligatoriu de la Android 12 incolo pentru orice PendingIntent fara
        // date variabile.
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val pending = if (launch != null) {
            PendingIntent.getActivity(
                context, 0, launch,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        } else {
            null
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(context.applicationInfo.icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
        if (pending != null) builder.setContentIntent(pending)

        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
            result.put("shown", true)
        } catch (e: SecurityException) {
            // Permisiunea poate fi retrasa intre verificare si trimitere.
            result.put("shown", false)
        }
        call.resolve(result)
    }
}
