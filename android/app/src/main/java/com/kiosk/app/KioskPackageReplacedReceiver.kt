package com.kiosk.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Automatically relaunches MainActivity immediately after an OTA APK update
 * (ACTION_MY_PACKAGE_REPLACED) or device boot (ACTION_BOOT_COMPLETED, LOCKED_BOOT_COMPLETED, etc.),
 * ensuring unattended kiosk continuity. Starts KioskWatchdogService to guarantee continuous
 * retry until the kiosk app is successfully popped up and active on screen.
 */
class KioskPackageReplacedReceiver : BroadcastReceiver() {
    companion object {
        private const val TAG = "KioskBootReceiver"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: "UNKNOWN"
        Log.i(TAG, "Received broadcast action: $action")

        // 1. Start the watchdog service to continuously retry launching until the app is confirmed open
        KioskWatchdogService.startWatchdog(context, "System event: $action")

        // 2. Dispatch immediate foreground launch + BAL PendingIntent via shared helper
        KioskWatchdogService.launchMainActivityNow(context, "EXTRA_RESTARTED_POST_UPDATE")

        // 3. Schedule backup AlarmManager launch in case early boot window is not ready yet
        KioskWatchdogService.scheduleAlarmRestart(context, 2500L, "EXTRA_RESTARTED_POST_UPDATE")

        // 4. Shell or root fallback
        try {
            val cmd = "am start -n ${context.packageName}/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER --activity-brought-to-front"
            Runtime.getRuntime().exec(arrayOf("sh", "-c", cmd))
        } catch (_: Exception) {}
    }
}
