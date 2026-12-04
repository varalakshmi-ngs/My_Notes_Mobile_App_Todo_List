import Foundation
import UserNotifications
import React

@objc(NuhvinNotificationBridge)
class NuhvinNotificationBridge: RCTEventEmitter, UNUserNotificationCenterDelegate {
  private let prefsKey = "nuhvin_notification_prefs_json"
  private var hasListeners = false
  private var initialPayload: [String: Any]?

  override init() {
    super.init()
    UNUserNotificationCenter.current().delegate = self
  }

  @objc override static func requiresMainQueueSetup() -> Bool {
    return true
  }

  override func supportedEvents() -> [String]! {
    return ["NuhvinNotificationTapped"]
  }

  override func startObserving() {
    hasListeners = true
  }

  override func stopObserving() {
    hasListeners = false
  }

  @objc func getPermissionStatus(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral:
        resolve("granted")
      case .denied:
        resolve("blocked")
      case .notDetermined:
        resolve("denied")
      @unknown default:
        resolve("denied")
      }
    }
  }

  @objc func requestPermission(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
      if let error = error {
        reject("E_PERMISSION_FAILED", error.localizedDescription, error)
        return
      }
      resolve(granted ? "granted" : "blocked")
    }
  }

  @objc func scheduleNotification(
    _ options: NSDictionary,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard
      let id = options["id"] as? String,
      let triggerAtMs = options["triggerAtMs"] as? Double
    else {
      reject("E_INVALID_ARGS", "Missing id or triggerAtMs", nil)
      return
    }

    let title = (options["title"] as? String) ?? "Task Reminder"
    let body = (options["body"] as? String) ?? "You have a scheduled task reminder due."
    let taskId = (options["taskId"] as? String) ?? ""
    let reminderId = (options["reminderId"] as? String) ?? ""

    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    content.userInfo = [
      "type": "task_reminder",
      "taskId": taskId,
      "reminderId": reminderId,
      "occurrenceKey": id,
    ]

    let seconds = max(1.0, (triggerAtMs / 1000.0) - Date().timeIntervalSince1970)
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
    let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)

    UNUserNotificationCenter.current().add(request) { error in
      if let error = error {
        reject("E_SCHEDULE_FAILED", error.localizedDescription, error)
      } else {
        resolve(nil)
      }
    }
  }

  @objc func cancelNotification(
    _ id: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
    resolve(nil)
  }

  @objc func cancelAllNotifications(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
    UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    resolve(nil)
  }

  @objc func getInitialNotification(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let payload = initialPayload
    initialPayload = nil
    resolve(payload)
  }

  @objc func getPreferences(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    resolve(UserDefaults.standard.string(forKey: prefsKey))
  }

  @objc func setPreferences(
    _ json: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    UserDefaults.standard.set(json, forKey: prefsKey)
    resolve(nil)
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let userInfo = response.notification.request.content.userInfo
    if
      let type = userInfo["type"] as? String,
      let taskId = userInfo["taskId"] as? String,
      let reminderId = userInfo["reminderId"] as? String
    {
      let payload: [String: Any] = [
        "type": type,
        "taskId": taskId,
        "reminderId": reminderId,
        "occurrenceKey": (userInfo["occurrenceKey"] as? String) ?? "",
      ]
      if hasListeners {
        sendEvent(withName: "NuhvinNotificationTapped", body: payload)
      } else {
        initialPayload = payload
      }
    }
    completionHandler()
  }
}
