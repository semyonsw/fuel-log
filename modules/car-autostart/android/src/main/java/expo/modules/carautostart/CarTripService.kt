package expo.modules.carautostart

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Starts a trip when the car connects, and then holds the trip's foreground
 * service while it records.
 *
 * WHY OUR OWN SERVICE: expo-location refuses to start its foreground service
 * unless an Activity is on screen, and Android throttles background location
 * to a few fixes an hour without one. So this service goes foreground (type
 * location) at once, which Android allows from the Bluetooth broadcast, then
 * wakes the JS (a headless task) to run the same recording code as the Start
 * button, minus expo's own service. With this one in the foreground the
 * process counts as foreground and location arrives at full rate.
 *
 * It stops when JS says the trip ended (`stop`), or when the headless task
 * finishes without having started a recording (already recording, refused,
 * failed: JS then posts the "Start trip" prompt).
 */
class CarTripService : HeadlessJsTaskService() {
  @Volatile private var keepAlive = false
  private val main = Handler(Looper.getMainLooper())

  override fun onCreate() {
    super.onCreate()
    instance = this
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (keepAlive) return START_NOT_STICKY // a trip is already recording
    try {
      goForeground()
    } catch (e: Exception) {
      // Android 12+ refused the background start, or location is not
      // allowed "all the time": fall back to the one-tap prompt.
      Log.w(TAG, "Could not go foreground", e)
      CarNotifications.showPrompt(this)
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      val data = Arguments.createMap()
      data.putString("address", intent?.getStringExtra(EXTRA_ADDRESS) ?: "")
      startTask(HeadlessJsTaskConfig(TASK_KEY, data, TASK_TIMEOUT_MS, true))
    } catch (e: Exception) {
      Log.w(TAG, "Could not start the headless task", e)
      CarNotifications.showPrompt(this)
      stopNow()
    }
    // Not sticky: if Android kills the process mid-trip, the recorded part
    // is kept by the JS and shown on the next launch; restarting a recording
    // nobody asked for again would be worse.
    return START_NOT_STICKY
  }

  private fun goForeground() {
    val notification = CarNotifications.recording(this, starting = true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        CarNotifications.ID_SERVICE,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
      )
    } else {
      startForeground(CarNotifications.ID_SERVICE, notification)
    }
  }

  override fun onHeadlessJsTaskFinish(taskId: Int) {
    // A started recording outlives the task that started it.
    if (!keepAlive) super.onHeadlessJsTaskFinish(taskId)
  }

  private fun markRecordingNow() {
    keepAlive = true
    CarNotifications.updateRecording(this)
    CarNotifications.cancelPrompt(this)
  }

  private fun stopNow() {
    keepAlive = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(Service.STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION") stopForeground(true)
    }
    stopSelf()
  }

  companion object {
    private const val TAG = "FuelLogCarTrip"
    const val TASK_KEY = "FuelLogCarAutoStart"
    private const val EXTRA_ADDRESS = "address"
    private const val TASK_TIMEOUT_MS = 60_000L

    @Volatile private var instance: CarTripService? = null

    /** False when Android refused to start the service from the background. */
    fun start(ctx: Context, address: String): Boolean {
      val intent = Intent(ctx, CarTripService::class.java).putExtra(EXTRA_ADDRESS, address)
      return try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          ctx.startForegroundService(intent)
        } else {
          ctx.startService(intent)
        }
        true
      } catch (e: Exception) {
        Log.w(TAG, "Background start refused", e)
        false
      }
    }

    /** JS started the recording: keep the service and say so. False if not running. */
    fun markRecording(): Boolean {
      val s = instance ?: return false
      s.main.post { s.markRecordingNow() }
      return true
    }

    fun stop() {
      val s = instance ?: return
      s.main.post { s.stopNow() }
    }
  }
}
