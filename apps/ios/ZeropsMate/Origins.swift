import Foundation

/// Where an address opens. The shell's one security decision: a page that is not ours, and not a
/// step of signing in, never opens inside the app.
struct Origins: Sendable {
  /// The web this app is a window over.
  let web: URL

  /// Where our own page sends the whole window and gets it back from: GitHub's connection, through HQ.
  static let trips: Set<String> = ["github.com", "mate-hq.zerops.io", "hq.zerops.io"]

  /// The page that signs in, and the only one whose windows are sign-in windows.
  static let signIn = "hq.zerops.io"

  /// What a sign-in window may show: Zerops, GitHub, GitLab, and the Apple account they offer.
  static let signInSteps: Set<String> = [signIn, "github.com", "gitlab.com", "appleid.apple.com"]

  /// Google refuses to sign anyone in inside an app's window (its `disallowed_useragent` answer).
  static let refusesApps = "accounts.google.com"

  /// As a page names it (`location.origin`).
  var origin: String { "\(web.scheme ?? "")://\(web.host() ?? "")\(web.port.map { ":\($0)" } ?? "")" }

  static let live = Origins(web: URL(string: "https://mate.zerops.io/")!)

  static var current: Origins {
    #if DEBUG
      if let other = ProcessInfo.processInfo.environment["MATE_WEB"].flatMap(URL.init(string:)) {
        return Origins(web: other)
      }
    #endif
    return live
  }

  enum Main { case here, safari, system, nowhere }
  enum Opened { case main, signIn, page, safari, system, nowhere }
  enum Step { case here, googleRefuses, safari, nowhere }

  func isOurs(_ url: URL?) -> Bool {
    guard let url else { return false }
    return url.scheme == web.scheme && url.host() == web.host() && url.port == web.port
  }

  /// Our web did not answer, and what came is the error page of whatever stands before it.
  func isDown(_ response: URLResponse) -> Bool {
    guard let status = (response as? HTTPURLResponse)?.statusCode else { return false }
    return isOurs(response.url) && status >= 500
  }

  /// The main window's own address.
  func main(_ url: URL) -> Main {
    if isOurs(url) || url.absoluteString == "about:blank" { return .here }
    if url.scheme == "https", let host = url.host(), Self.trips.contains(host) { return .here }
    return outside(url)
  }

  /// A frame inside a page: a Mate's preview may show any site, but never start another app.
  func frame(_ url: URL) -> Bool {
    ["https", "http", "about", "blob", "data"].contains(url.scheme ?? "")
  }

  /// A window a page asks for. `opener` is the host of the frame that asked.
  func opened(by opener: String, _ url: URL?) -> Opened {
    if opener == Self.signIn { return .signIn }
    guard let url, !url.absoluteString.isEmpty, url.absoluteString != "about:blank" else {
      return opener == web.host() ? .page : .nowhere
    }
    if isOurs(url) { return .main }
    if url.scheme == "https", url.host() == Self.signIn, opener == web.host() { return .signIn }
    if url.scheme == "blob" { return opener == web.host() ? .page : .nowhere }
    switch outside(url) {
    case .safari: return .safari
    case .system: return opener == web.host() ? .system : .nowhere
    default: return .nowhere
    }
  }

  /// Each address a sign-in window goes to.
  func signInStep(_ url: URL) -> Step {
    if isOurs(url) || url.absoluteString == "about:blank" { return .here }
    guard url.scheme == "https", let host = url.host() else { return .nowhere }
    if host == Self.refusesApps { return .googleRefuses }
    return Self.signInSteps.contains(host) ? .here : .safari
  }

  /// The address an outside link names in our web: `zeropsmate://open/<path>`, or our own https one.
  func address(ofLink link: URL) -> URL? {
    if isOurs(link) { return link }
    guard link.scheme == "zeropsmate", link.host() == "open",
      let parts = URLComponents(url: link, resolvingAgainstBaseURL: false),
      var ours = URLComponents(url: web, resolvingAgainstBaseURL: false)
    else { return nil }
    ours.percentEncodedPath = parts.percentEncodedPath
    ours.percentEncodedQuery = parts.percentEncodedQuery
    ours.percentEncodedFragment = parts.percentEncodedFragment
    return ours.url.flatMap { isOurs($0) ? $0 : nil }
  }

  private func outside(_ url: URL) -> Main {
    switch url.scheme {
    case "https", "http": .safari
    case "mailto", "tel", "sms": .system
    default: .nowhere
    }
  }
}
