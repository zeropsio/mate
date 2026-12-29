import UIKit
import UserNotifications

/// This iPhone's own notifications: iOS's question, the address Apple takes its pushes at, and the
/// press of one. Whom they are for and where a press leads, HQ and our page decide.
@MainActor
final class Bell: NSObject, UNUserNotificationCenterDelegate {
  static let shared = Bell()

  /// What the pressed notification was sent with, until the page takes it: a press may start the app.
  private var pressed: Any?
  /// The window's way to its page after a press.
  var onPress: () -> Void = {}
  /// The page on the screen.
  var showing: () -> URL? = { nil }
  private var asking: [CheckedContinuation<String?, Never>] = []

  func permission() async -> String {
    switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
    case .notDetermined: "default"
    case .denied: "denied"
    default: "granted"
    }
  }

  func ask() async -> String {
    _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    return await permission()
  }

  /// iOS remembers it across starts of the app.
  var isOn: Bool { UIApplication.shared.isRegisteredForRemoteNotifications }

  func turnOn() async -> String? {
    await withCheckedContinuation { asked in
      asking.append(asked)
      UIApplication.shared.registerForRemoteNotifications()
    }
  }

  func turnOff() {
    UIApplication.shared.unregisterForRemoteNotifications()
    UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    answer(nil)
  }

  func registered(_ token: Data) {
    answer(Self.address(token: token, development: Self.signedForDevelopment))
  }

  func answer(_ address: String?) {
    let asked = asking
    asking = []
    for one in asked { one.resume(returning: address) }
  }

  nonisolated static func address(token: Data, development: Bool) -> String {
    let host = development ? "api.sandbox.push.apple.com" : "api.push.apple.com"
    return "https://\(host)/3/device/\(token.map { String(format: "%02x", $0) }.joined())"
  }

  /// Apple delivers to a development-signed app by its sandbox alone. The App Store and TestFlight
  /// leave no profile in the app.
  private static var signedForDevelopment: Bool {
    #if targetEnvironment(simulator)
      return true
    #else
      guard let profile = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
        let signed = try? Data(contentsOf: profile),
        let from = signed.range(of: Data("<?xml".utf8)),
        let to = signed.range(of: Data("</plist>".utf8)),
        let said = try? PropertyListSerialization.propertyList(
          from: signed[from.lowerBound..<to.upperBound], format: nil) as? [String: Any],
        let entitled = said["Entitlements"] as? [String: Any]
      else { return false }
      return entitled["aps-environment"] as? String == "development"
    #endif
  }

  func takePressed() -> Any? {
    defer { pressed = nil }
    return pressed
  }

  // iOS calls both on the main thread and wants its answer there, which their async forms do not keep.

  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
    withCompletionHandler done: @escaping () -> Void
  ) {
    if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
      let sent = response.notification.request.content.userInfo["bell"] as? [String: Any] ?? [:]
      let said = try? JSONSerialization.data(withJSONObject: sent)
      MainActor.assumeIsolated {
        pressed = said.flatMap { try? JSONSerialization.jsonObject(with: $0) }
        onPress()
      }
    }
    done()
  }

  /// Nothing over the conversation a person is looking at.
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    let about = notification.request.content.threadIdentifier
    let seen = MainActor.assumeIsolated { Self.shows(about, at: showing()) }
    done(seen ? [] : [.banner, .list, .sound])
  }

  nonisolated static func shows(_ conversation: String, at page: URL?) -> Bool {
    !conversation.isEmpty
      && page?.path(percentEncoded: false).hasSuffix("/" + conversation) == true
  }
}
