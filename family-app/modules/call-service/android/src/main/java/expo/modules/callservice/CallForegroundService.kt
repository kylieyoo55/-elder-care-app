package expo.modules.callservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log

/** Keeps the process, microphone, CPU and Wi-Fi available while a call continues with the screen off. */
class CallForegroundService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var wifiLock: WifiManager.WifiLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        startForeground(
          NOTIFICATION_ID,
          buildNotification(),
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
      } else {
        startForeground(NOTIFICATION_ID, buildNotification())
      }
      acquireWakeLock()
    } catch (e: RuntimeException) {
      Log.w("CallService", "Could not enter foreground", e)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    try {
      wakeLock?.let { if (it.isHeld) it.release() }
    } catch (_: Exception) {}
    wakeLock = null
    try {
      wifiLock?.let { if (it.isHeld) it.release() }
    } catch (_: Exception) {}
    wifiLock = null
    super.onDestroy()
  }

  private fun acquireWakeLock() {
    try {
      if (wakeLock?.isHeld != true) {
        val power = getSystemService(POWER_SERVICE) as PowerManager
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "eldercare:call").apply {
          setReferenceCounted(false)
          acquire(MAX_CALL_MS)
        }
      }
    } catch (e: Exception) {
      Log.w("CallService", "Could not acquire wake lock", e)
    }
    try {
      if (wifiLock?.isHeld != true) {
        val wifi = applicationContext.getSystemService(WIFI_SERVICE) as? WifiManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          WifiManager.WIFI_MODE_FULL_LOW_LATENCY
        } else {
          @Suppress("DEPRECATION")
          WifiManager.WIFI_MODE_FULL_HIGH_PERF
        }
        wifiLock = wifi?.createWifiLock(mode, "eldercare:callwifi")?.apply {
          setReferenceCounted(false)
          acquire()
        }
      }
    } catch (e: Exception) {
      Log.w("CallService", "Could not acquire wifi lock", e)
    }
  }

  private fun buildNotification(): Notification {
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "통화 중 표시", NotificationManager.IMPORTANCE_LOW)
      )
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val openApp = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(
        this,
        0,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
    return builder
      .setSmallIcon(android.R.drawable.stat_sys_phone_call)
      .setContentTitle("통화 중")
      .setContentText("화면이 꺼져도 통화가 계속돼요")
      .setContentIntent(openApp)
      .setCategory(Notification.CATEGORY_CALL)
      .setOngoing(true)
      .build()
  }

  private companion object {
    const val CHANNEL_ID = "ongoing_call"
    const val NOTIFICATION_ID = 4101
    const val MAX_CALL_MS = 6 * 60 * 60 * 1000L
  }
}
