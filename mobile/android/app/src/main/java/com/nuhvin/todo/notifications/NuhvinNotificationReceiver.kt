package com.nuhvin.todo.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.nuhvin.todo.MainActivity
import com.nuhvin.todo.R

class NuhvinNotificationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val notificationId = intent.getStringExtra(EXTRA_NOTIFICATION_ID) ?: return
    val title = intent.getStringExtra(EXTRA_TITLE) ?: "Task Reminder"
    val body = intent.getStringExtra(EXTRA_BODY) ?: "You have a scheduled task reminder due."
    val taskId = intent.getStringExtra(EXTRA_TASK_ID) ?: ""
    val reminderId = intent.getStringExtra(EXTRA_REMINDER_ID) ?: ""

    ensureChannel(context)

    val launchIntent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NEW_TASK
      putExtra(EXTRA_TAP_TYPE, "task_reminder")
      putExtra(EXTRA_TASK_ID, taskId)
      putExtra(EXTRA_REMINDER_ID, reminderId)
      putExtra(EXTRA_NOTIFICATION_ID, notificationId)
    }

    val pendingIntent = PendingIntent.getActivity(
      context,
      notificationId.hashCode(),
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(title)
      .setContentText(body)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()

    try {
      NotificationManagerCompat.from(context).notify(notificationId.hashCode(), notification)
    } catch (_: SecurityException) {
      // Permission revoked after scheduling; fail safely without crashing
    }
  }

  companion object {
    const val CHANNEL_ID = "nuhvin_reminders_high"
    const val CHANNEL_NAME = "Task Reminders"
    const val EXTRA_NOTIFICATION_ID = "nuhvin_notification_id"
    const val EXTRA_TITLE = "nuhvin_title"
    const val EXTRA_BODY = "nuhvin_body"
    const val EXTRA_TASK_ID = "nuhvin_task_id"
    const val EXTRA_REMINDER_ID = "nuhvin_reminder_id"
    const val EXTRA_TAP_TYPE = "nuhvin_tap_type"

    fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing == null) {
          val channel = NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH,
          ).apply {
            description = "Scheduled reminders for To-Do tasks"
          }
          manager.createNotificationChannel(channel)
        }
      }
    }
  }
}
