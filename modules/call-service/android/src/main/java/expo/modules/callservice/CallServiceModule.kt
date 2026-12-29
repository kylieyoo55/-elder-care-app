package expo.modules.callservice

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebView
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CallServiceModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CallService")

    Function("start") {
      startCall()
    }

    Function("stop") {
      stopCall()
    }

    Function("keepWebViewsAlive") {
      keepWebViewsAlive()
    }

    Function("isIgnoringBatteryOptimizations") {
      isIgnoringBatteryOptimizations()
    }

    Function("openBatteryOptimizationSettings") {
      openBatteryOptimizationSettings()
    }

    OnDestroy {
      setWebViewKeepAlive(false)
      setKeepScreenOn(false)
      appContext.reactContext?.let { it.stopService(Intent(it, CallForegroundService::class.java)) }
    }
  }

  private fun setWebViewKeepAlive(enabled: Boolean) {
    try {
      val cls = Class.forName("com.reactnativecommunity.webview.RNCWebView")
      val field = cls.getField("keepAliveInBackground")
      field.setBoolean(null, enabled)
    } catch (_: Throwable) {
      // Field is added by withBackgroundCallWebView config plugin during prebuild.
    }
  }

  private fun setKeepScreenOn(enabled: Boolean) {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      try {
        if (enabled) {
          activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
          activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
      } catch (e: Exception) {
        Log.w("CallService", "Could not update FLAG_KEEP_SCREEN_ON", e)
      }
    }
  }

  private fun keepWebViewsAlive(): Boolean {
    val activity = appContext.currentActivity ?: return false
    activity.runOnUiThread {
      try {
        resumeWebViewsIn(activity.window.decorView)
      } catch (e: Exception) {
        Log.w("CallService", "Could not keep WebViews alive", e)
      }
    }
    return true
  }

  private fun resumeWebViewsIn(view: View) {
    if (view is WebView) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        view.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
      }
      view.onResume()
      view.resumeTimers()
      return
    }
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) {
        resumeWebViewsIn(view.getChildAt(i))
      }
    }
  }

  private fun startCall(): Boolean {
    // Android 14+ rejects a microphone foreground service without the mic permission.
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      return false
    }
    setWebViewKeepAlive(true)
    setKeepScreenOn(true)
    keepWebViewsAlive()
    val intent = Intent(context, CallForegroundService::class.java)
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent) != null
      } else {
        context.startService(intent) != null
      }
    } catch (e: RuntimeException) {
      Log.w("CallService", "Could not start call service", e)
      false
    }
  }

  private fun stopCall() {
    setWebViewKeepAlive(false)
    setKeepScreenOn(false)
    context.stopService(Intent(context, CallForegroundService::class.java))
  }

  private fun isIgnoringBatteryOptimizations(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
      return true
    }
    val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return true
    return power.isIgnoringBatteryOptimizations(context.packageName)
  }

  private fun openBatteryOptimizationSettings(): Boolean {
    return try {
      val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    } catch (e: Exception) {
      Log.w("CallService", "Could not open battery optimization settings", e)
      false
    }
  }
}
