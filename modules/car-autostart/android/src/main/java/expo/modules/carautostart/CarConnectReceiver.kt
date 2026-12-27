package expo.modules.carautostart

import android.Manifest
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.HeadlessJsTaskService

/**
 * Bluetooth link to a paired device came up. Declared in the manifest, so it
 * runs with the app closed: ACL_CONNECTED is exempt from Android 8's
 * implicit-broadcast limit, and (Android 12+) a Bluetooth broadcast that needs
 * BLUETOOTH_CONNECT lets the app start a foreground service from the
 * background. Android Auto over a cable still brings up the car's Bluetooth
 * link for calls, so this fires for the cable too.
 *
 * Only the cheap checks happen here (on, the chosen car, not already
 * recording) so a headset connecting never wakes the JS. The full decision
 * (cool-down after a stop, permissions) is `lib/autoStart`, in JS.
 */
class CarConnectReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != BluetoothDevice.ACTION_ACL_CONNECTED) return
    val device: BluetoothDevice? =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
      } else {
        @Suppress("DEPRECATION") intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
      }
    val address = device?.address ?: return
    if (!CarPrefs.enabled(context)) return
    if (!address.equals(CarPrefs.address(context), ignoreCase = true)) return
    if (CarPrefs.recording(context)) return

    // Without "Allow all the time" a location service started from the
    // background would be refused (or crash on Android 14+), so go straight to
    // the prompt, which opens the app where the permission can be fixed.
    if (!hasBackgroundLocation(context)) {
      CarNotifications.showPrompt(context)
      return
    }
    if (CarTripService.start(context, address)) {
      HeadlessJsTaskService.acquireWakeLockNow(context)
    } else {
      CarNotifications.showPrompt(context)
    }
  }

  private fun hasBackgroundLocation(ctx: Context): Boolean {
    fun granted(p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    if (!granted(Manifest.permission.ACCESS_FINE_LOCATION)) return false
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
      granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
  }
}
