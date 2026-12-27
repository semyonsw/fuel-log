package expo.modules.carautostart

import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BluetoothPermissionException :
  CodedException("ERR_BLUETOOTH_PERMISSION", "Nearby devices permission is not granted", null)

/**
 * The JS side of auto-start (modules/car-autostart/index.ts): mirror the
 * settings for the receiver, list paired devices, tell the trip service the
 * recording started or ended, and hand over a "Start trip" tap.
 */
class CarAutoStartModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** A "Start trip" tap that reached a running Activity (onNewIntent). */
  private var startRequested = false

  override fun definition() = ModuleDefinition {
    Name("CarAutoStart")

    Events("onStartRequest")

    Function("configure") { enabled: Boolean, address: String?, strings: Map<String, String> ->
      CarPrefs.configure(context, enabled, address, strings)
    }

    AsyncFunction("getPairedDevices") {
      val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
        ?: return@AsyncFunction emptyList<Map<String, String>>()
      try {
        adapter.bondedDevices.orEmpty().map {
          mapOf("name" to (it.name ?: ""), "address" to it.address)
        }
      } catch (e: SecurityException) {
        throw BluetoothPermissionException()
      }
    }

    Function("setRecording") { recording: Boolean ->
      val was = CarPrefs.setRecording(context, recording, System.currentTimeMillis())
      // Only a real stop ends the trip service. The headless task itself calls
      // restoreTracking ("not recording") right after the service started for
      // it; stopping then would kill the auto start before it begins.
      if (recording) CarNotifications.cancelPrompt(context) else if (was) CarTripService.stop()
    }

    Function("getLastStoppedAt") {
      CarPrefs.lastStoppedAt(context).toDouble()
    }

    Function("markAutoRecording") {
      CarTripService.markRecording()
    }

    Function("showStartPrompt") {
      CarNotifications.showPrompt(context)
    }

    Function("consumeStartRequest") {
      val fromLaunch = appContext.currentActivity?.intent?.let { takeStartExtra(it) } ?: false
      val requested = startRequested || fromLaunch
      startRequested = false
      if (requested) CarNotifications.cancelPrompt(context)
      requested
    }

    Function("isIgnoringBatteryOptimizations") {
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
      pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
    }

    OnNewIntent { intent ->
      if (takeStartExtra(intent)) {
        startRequested = true
        sendEvent("onStartRequest", emptyMap<String, Any?>())
      }
    }
  }

  /** Reads the extra once: a later relaunch with the same Intent must not start again. */
  private fun takeStartExtra(intent: Intent): Boolean {
    if (!intent.getBooleanExtra(CarNotifications.EXTRA_START_TRIP, false)) return false
    intent.removeExtra(CarNotifications.EXTRA_START_TRIP)
    return true
  }
}
