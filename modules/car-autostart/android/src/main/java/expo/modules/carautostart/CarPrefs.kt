package expo.modules.carautostart

import android.content.Context
import android.content.SharedPreferences

/**
 * What the Bluetooth receiver needs to decide without JS: is auto-start on,
 * which car, and is a trip already recording. The JS settings store is the
 * source of truth and mirrors itself here (`configure`, `setRecording`),
 * because the receiver runs in a process that may have no JS at all.
 *
 * The notification texts live here too, set from JS, so every user-facing
 * string stays in `src/i18n/strings`.
 */
internal object CarPrefs {
  private const val FILE = "fuel-log-car-autostart"
  private const val ENABLED = "enabled"
  private const val ADDRESS = "address"
  private const val RECORDING = "recording"
  private const val LAST_STOPPED_AT = "lastStoppedAt"
  private const val STRING_PREFIX = "str."

  private fun prefs(ctx: Context): SharedPreferences =
    ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

  fun configure(ctx: Context, enabled: Boolean, address: String?, strings: Map<String, String>) {
    val edit = prefs(ctx).edit()
      .putBoolean(ENABLED, enabled)
      .putString(ADDRESS, address)
    for ((key, value) in strings) edit.putString(STRING_PREFIX + key, value)
    edit.apply()
  }

  fun enabled(ctx: Context) = prefs(ctx).getBoolean(ENABLED, false)

  fun address(ctx: Context): String? = prefs(ctx).getString(ADDRESS, null)

  fun recording(ctx: Context) = prefs(ctx).getBoolean(RECORDING, false)

  /** Returns what it was before, so a caller can tell a real stop from a repeat. */
  fun setRecording(ctx: Context, recording: Boolean, now: Long): Boolean {
    val p = prefs(ctx)
    val wasRecording = p.getBoolean(RECORDING, false)
    val edit = p.edit().putBoolean(RECORDING, recording)
    // Only a real stop counts; restoring "not recording" on launch is not one.
    if (wasRecording && !recording) edit.putLong(LAST_STOPPED_AT, now)
    edit.apply()
    return wasRecording
  }

  fun lastStoppedAt(ctx: Context): Long = prefs(ctx).getLong(LAST_STOPPED_AT, 0L)

  fun string(ctx: Context, key: String, fallback: String): String =
    prefs(ctx).getString(STRING_PREFIX + key, null)?.takeIf { it.isNotEmpty() } ?: fallback
}
