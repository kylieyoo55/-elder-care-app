package expo.modules.callservice

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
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

    OnDestroy {
      appContext.reactContext?.let { it.stopService(Intent(it, CallForegroundService::class.java)) }
    }
  }

  private fun startCall(): Boolean {
    // Android 14+ rejects a microphone foreground service without the mic permission
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      return false
    }
    return try {
      // The app is visible when a call starts, so a plain startService is allowed. The service
      // promotes itself, and a failed promotion cannot crash the app.
      context.startService(Intent(context, CallForegroundService::class.java)) != null
    } catch (e: IllegalStateException) {
      Log.w("CallService", "Could not start call service", e)
      false
    }
  }

  private fun stopCall() {
    context.stopService(Intent(context, CallForegroundService::class.java))
  }
}
