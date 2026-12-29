import UIKit
import UserNotifications

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
    configuration.delegateClass = SceneDelegate.self
    return configuration
  }

  /// Before the start ends, so the press that started the app is heard.
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = Bell.shared
    return true
  }

  func application(
    _ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data
  ) { Bell.shared.registered(token) }

  func application(
    _ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error
  ) { Bell.shared.answer(nil) }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  private static let place = "place"
  var window: UIWindow?
  private let web = WebViewController(origins: .current)

  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions
  ) {
    guard let scene = scene as? UIWindowScene else { return }
    let window = UIWindow(windowScene: scene)
    window.rootViewController = web
    window.makeKeyAndVisible()
    self.window = window
    let link = take(options.urlContexts) ?? options.userActivities.lazy.compactMap(\.webpageURL).first
    let left = session.stateRestorationActivity?.userInfo?["address"] as? String
    web.open(link: link ?? left.flatMap(URL.init(string:)))
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    if let link = take(contexts) { web.open(link: link) }
  }

  /// Shared files go to the page; what is left is a link.
  private func take(_ contexts: Set<UIOpenURLContext>) -> URL? {
    let urls = contexts.map(\.url)
    let files = urls.filter(\.isFileURL)
    if !files.isEmpty { web.share(files) }
    return urls.first { !$0.isFileURL }
  }

  func scene(_ scene: UIScene, continue activity: NSUserActivity) {
    if let url = activity.webpageURL { web.open(link: url) }
  }

  func sceneWillEnterForeground(_ scene: UIScene) { web.retryIfFailed() }

  /// iOS ends an app it needs the memory of; the next start returns to the page a person left.
  func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
    guard let address = web.ownAddress else { return nil }
    let activity = NSUserActivity(activityType: Self.place)
    activity.userInfo = ["address": address.absoluteString]
    return activity
  }
}
