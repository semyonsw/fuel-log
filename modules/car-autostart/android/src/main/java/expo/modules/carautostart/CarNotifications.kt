package expo.modules.carautostart

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.Icon
import android.os.Build

/**
 * The two notifications of auto-start: the recording one the foreground
 * service shows (which doubles as "Trip recording started"), and the
 * fallback prompt with a "Start trip" action for when Android would not let
 * the recording start from the background. Tapping either opens the app; the
 * prompt's action also asks it to start the trip (EXTRA_START_TRIP).
 */
internal object CarNotifications {
  private const val CHANNEL_RECORDING = "fuel-log-car-trip"
  private const val CHANNEL_PROMPT = "fuel-log-car-prompt"
  const val ID_SERVICE = 73011
  private const val ID_PROMPT = 73012
  const val EXTRA_START_TRIP = "fuellog.startTrip"
  private val ACCENT = Color.parseColor("#F5A524")

  private fun manager(ctx: Context) =
    ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun ensureChannels(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val m = manager(ctx)
    m.createNotificationChannel(
      NotificationChannel(
        CHANNEL_RECORDING,
        CarPrefs.string(ctx, "channelRecording", "Trip recording"),
        NotificationManager.IMPORTANCE_LOW
      )
    )
    // High importance so the prompt pops up over Android Auto's phone screen
    // and the user sees it before driving off.
    m.createNotificationChannel(
      NotificationChannel(
        CHANNEL_PROMPT,
        CarPrefs.string(ctx, "channelPrompt", "Car connected"),
        NotificationManager.IMPORTANCE_HIGH
      )
    )
  }

  private fun openApp(ctx: Context, startTrip: Boolean): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    if (startTrip) launch.putExtra(EXTRA_START_TRIP, true)
    return PendingIntent.getActivity(
      ctx,
      if (startTrip) 2 else 1,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  @Suppress("DEPRECATION")
  private fun builder(ctx: Context, channel: String): Notification.Builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(ctx, channel)
    } else {
      Notification.Builder(ctx)
    }

  /** The foreground service's notification; `starting` until JS confirms the recording. */
  fun recording(ctx: Context, starting: Boolean): Notification {
    ensureChannels(ctx)
    val title =
      if (starting) CarPrefs.string(ctx, "startingTitle", "Car connected")
      else CarPrefs.string(ctx, "recordingTitle", "Trip recording started")
    val body =
      if (starting) CarPrefs.string(ctx, "startingBody", "Starting the trip…")
      else CarPrefs.string(ctx, "recordingBody", "Open Fuel Log to end the trip.")
    return builder(ctx, CHANNEL_RECORDING)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(ctx.applicationInfo.icon)
      .setColor(ACCENT)
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setContentIntent(openApp(ctx, false))
      .build()
  }

  fun updateRecording(ctx: Context) {
    manager(ctx).notify(ID_SERVICE, recording(ctx, starting = false))
  }

  fun showPrompt(ctx: Context) {
    ensureChannels(ctx)
    val start = openApp(ctx, true)
    val b = builder(ctx, CHANNEL_PROMPT)
      .setContentTitle(CarPrefs.string(ctx, "promptTitle", "Car connected"))
      .setContentText(CarPrefs.string(ctx, "promptBody", "Tap Start trip to record this drive."))
      .setSmallIcon(ctx.applicationInfo.icon)
      .setColor(ACCENT)
      .setAutoCancel(true)
      .setCategory(Notification.CATEGORY_REMINDER)
      .setContentIntent(start)
    @Suppress("DEPRECATION")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) b.setPriority(Notification.PRIORITY_HIGH)
    if (start != null) {
      b.addAction(
        Notification.Action.Builder(
          Icon.createWithResource(ctx, ctx.applicationInfo.icon),
          CarPrefs.string(ctx, "promptAction", "Start trip"),
          start
        ).build()
      )
    }
    try {
      manager(ctx).notify(ID_PROMPT, b.build())
    } catch (_: SecurityException) {
      // POST_NOTIFICATIONS refused: nothing more we can do from here.
    }
  }

  fun cancelPrompt(ctx: Context) {
    manager(ctx).cancel(ID_PROMPT)
  }
}
