package com.nuhvin.todo.notifications

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener

class NuhvinNotificationModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext), PermissionListener {

  private var pendingPermissionPromise: Promise? = null

  init {
    activeInstance = this
    NuhvinNotificationReceiver.ensureChannel(reactContext)
  }

  override fun getName(): String = "NuhvinNotificationBridge"

  override fun invalidate() {
    if (activeInstance === this) {
      activeInstance = null
    }
    super.invalidate()
  }

  @ReactMethod
  fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
    // Required for NativeEventEmitter compatibility
  }

  @ReactMethod
  fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Double) {
    // Required for NativeEventEmitter compatibility
  }

  @ReactMethod
  fun getPermissionStatus(promise: Promise) {
    promise.resolve(resolvePermissionStatus())
  }

  @ReactMethod
  fun requestPermission(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      promise.resolve(resolvePermissionStatus())
      return
    }

    val granted =
      ContextCompat.checkSelfPermission(reactContext, Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED
    if (granted) {
      promise.resolve("granted")
      return
    }

    val activity = reactContext.currentActivity
    if (activity !is PermissionAwareActivity) {
      promise.resolve("denied")
      return
    }

    pendingPermissionPromise?.resolve("denied")
    pendingPermissionPromise = promise
    activity.requestPermissions(
      arrayOf(Manifest.permission.POST_NOTIFICATIONS),
      PERMISSION_REQUEST_CODE,
      this,
    )
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<String>,
    grantResults: IntArray,
  ): Boolean {
    if (requestCode != PERMISSION_REQUEST_CODE) {
      return false
    }
    val promise = pendingPermissionPromise ?: return true
    pendingPermissionPromise = null

    val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
    if (granted) {
      promise.resolve("granted")
    } else {
      val activity = reactContext.currentActivity
      val shouldShow =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && activity != null) {
          activity.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
        } else {
          true
        }
      promise.resolve(if (shouldShow) "denied" else "blocked")
    }
    return true
  }

  @ReactMethod
  fun scheduleNotification(options: ReadableMap, promise: Promise) {
    try {
      val id = options.getString("id") ?: throw IllegalArgumentException("Missing id")
      val triggerAtMs = options.getDouble("triggerAtMs").toLong()
      val title = options.getString("title") ?: "Task Reminder"
      val body = options.getString("body") ?: "You have a scheduled task reminder due."
      val taskId = options.getString("taskId") ?: ""
      val reminderId = options.getString("reminderId") ?: ""

      val alarmManager =
        reactContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
          ?: throw IllegalStateException("AlarmManager unavailable")

      val pendingIntent = buildAlarmPendingIntent(id, title, body, taskId, reminderId)

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent)
      } else {
        alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent)
      }

      val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val existing = prefs.getStringSet(KEY_SCHEDULED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
      existing.add(id)
      prefs.edit().putStringSet(KEY_SCHEDULED_IDS, existing).apply()

      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_SCHEDULE_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun cancelNotification(id: String, promise: Promise) {
    cancelSingleInternal(id)
    promise.resolve(null)
  }

  @ReactMethod
  fun cancelAllNotifications(promise: Promise) {
    val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val existing = prefs.getStringSet(KEY_SCHEDULED_IDS, emptySet())?.toList() ?: emptyList()
    for (id in existing) {
      cancelSingleInternal(id)
    }
    prefs.edit().remove(KEY_SCHEDULED_IDS).apply()
    NotificationManagerCompat.from(reactContext).cancelAll()
    promise.resolve(null)
  }

  @ReactMethod
  fun getInitialNotification(promise: Promise) {
    val intent = reactContext.currentActivity?.intent
    val payload = extractPayloadFromIntent(intent)
    if (payload != null) {
      intent?.removeExtra(NuhvinNotificationReceiver.EXTRA_TAP_TYPE)
    }
    promise.resolve(payload)
  }

  @ReactMethod
  fun getPreferences(promise: Promise) {
    val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    promise.resolve(prefs.getString(KEY_PREFS_JSON, null))
  }

  @ReactMethod
  fun setPreferences(json: String, promise: Promise) {
    val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putString(KEY_PREFS_JSON, json).apply()
    promise.resolve(null)
  }

  private fun resolvePermissionStatus(): String {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted =
        ContextCompat.checkSelfPermission(reactContext, Manifest.permission.POST_NOTIFICATIONS) ==
          PackageManager.PERMISSION_GRANTED
      return if (granted) "granted" else "denied"
    }
    return if (NotificationManagerCompat.from(reactContext).areNotificationsEnabled()) {
      "granted"
    } else {
      "blocked"
    }
  }

  private fun buildAlarmPendingIntent(
    id: String,
    title: String?,
    body: String?,
    taskId: String?,
    reminderId: String?,
  ): PendingIntent {
    val intent = Intent(reactContext, NuhvinNotificationReceiver::class.java).apply {
      putExtra(NuhvinNotificationReceiver.EXTRA_NOTIFICATION_ID, id)
      if (title != null) putExtra(NuhvinNotificationReceiver.EXTRA_TITLE, title)
      if (body != null) putExtra(NuhvinNotificationReceiver.EXTRA_BODY, body)
      if (taskId != null) putExtra(NuhvinNotificationReceiver.EXTRA_TASK_ID, taskId)
      if (reminderId != null) putExtra(NuhvinNotificationReceiver.EXTRA_REMINDER_ID, reminderId)
    }
    return PendingIntent.getBroadcast(
      reactContext,
      id.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun cancelSingleInternal(id: String) {
    val alarmManager = reactContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
    val pendingIntent = buildAlarmPendingIntent(id, null, null, null, null)
    alarmManager?.cancel(pendingIntent)
    pendingIntent.cancel()
    NotificationManagerCompat.from(reactContext).cancel(id.hashCode())

    val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val existing = prefs.getStringSet(KEY_SCHEDULED_IDS, emptySet())?.toMutableSet()
    if (existing != null && existing.remove(id)) {
      prefs.edit().putStringSet(KEY_SCHEDULED_IDS, existing).apply()
    }
  }

  private fun emitTapEvent(intent: Intent?) {
    val payload = extractPayloadFromIntent(intent) ?: return
    if (reactContext.hasActiveReactInstance()) {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_NOTIFICATION_TAPPED, payload)
    }
  }

  companion object {
    private const val PERMISSION_REQUEST_CODE = 4401
    private const val PREFS_NAME = "nuhvin_notification_prefs"
    private const val KEY_PREFS_JSON = "preferences_json"
    private const val KEY_SCHEDULED_IDS = "scheduled_ids"
    private const val EVENT_NOTIFICATION_TAPPED = "NuhvinNotificationTapped"

    @Volatile
    private var activeInstance: NuhvinNotificationModule? = null

    fun onNewIntent(intent: Intent?) {
      activeInstance?.emitTapEvent(intent)
    }

    private fun extractPayloadFromIntent(intent: Intent?): WritableMap? {
      if (intent == null) return null
      val type = intent.getStringExtra(NuhvinNotificationReceiver.EXTRA_TAP_TYPE) ?: return null
      val taskId = intent.getStringExtra(NuhvinNotificationReceiver.EXTRA_TASK_ID) ?: return null
      val reminderId =
        intent.getStringExtra(NuhvinNotificationReceiver.EXTRA_REMINDER_ID) ?: return null
      val notificationId =
        intent.getStringExtra(NuhvinNotificationReceiver.EXTRA_NOTIFICATION_ID) ?: ""
      return Arguments.createMap().apply {
        putString("type", type)
        putString("taskId", taskId)
        putString("reminderId", reminderId)
        putString("occurrenceKey", notificationId)
      }
    }
  }
}
