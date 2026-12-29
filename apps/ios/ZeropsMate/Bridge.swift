import UniformTypeIdentifiers
import WebKit

/// What the app gives our page beyond a browser: `window.mateShell`, whose shape is
/// `packages/contracts/src/shellBridge.ts`. It is there and answers only on our own address, in the
/// app's own window.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
  private static let name = "mateShell"
  private let origins: Origins
  private weak var web: WKWebView?
  /// Copies iOS made of what a person shared, until the page takes them.
  private var shared: [URL] = []
  /// Our page holds the swipe back while something of its own lies over it.
  var onHoldBack: (Bool) -> Void = { _ in }

  init(_ web: WKWebView, origins: Origins) {
    self.origins = origins
    self.web = web
    super.init()
    let page = web.configuration.userContentController
    page.addScriptMessageHandler(self, contentWorld: .page, name: Self.name)
    page.addUserScript(
      WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  }

  /// Members of `window.mateShell.bell` that ask the app, each by its own name.
  private static let bell = ["permission", "ask", "on", "turnOn", "turnOff", "takePressed"]

  private var script: String {
    """
    if (location.origin === "\(origins.origin)") {
      const ask = (what) => webkit.messageHandlers.\(Self.name).postMessage(what);
      const hears = (event) => (listener) => {
        const heard = () => listener();
        addEventListener(event, heard);
        return () => removeEventListener(event, heard);
      };
      Object.defineProperty(window, "mateShell", { value: Object.freeze({
        takeShared: () => ask("takeShared"),
        onShared: hears("mateshell:shared"),
        holdBack: (held) => ask(held ? "back.hold" : "back.release"),
        onBack: hears("mateshell:back"),
        bell: Object.freeze({
          app: "\(Bundle.main.bundleIdentifier ?? "")",
          \(Self.bell.map { "\($0): () => ask('bell.\($0)')," }.joined(separator: " "))
          onPressed: hears("mateshell:pressed"),
          onRinging: (sees) => {
            const heard = (event) => { if (sees(event.detail)) event.preventDefault(); };
            addEventListener("mateshell:ringing", heard);
            return () => removeEventListener("mateshell:ringing", heard);
          },
        }),
      }) });
    }
    """
  }

  func share(_ files: [URL]) {
    shared += files
    web?.evaluateJavaScript("dispatchEvent(new Event('mateshell:shared'))")
  }

  /// Whether our page says a notification of `conversation` (empty: of none in sight) stays quiet; not
  /// so where it gives no answer within a second, as one shown twice costs less than one missed.
  func sees(_ conversation: String, _ answer: @escaping (Bool) -> Void) {
    guard let web, origins.isOurs(web.url) else { return answer(false) }
    var waiting = true
    let once = { (seen: Bool) in
      guard waiting else { return }
      waiting = false
      answer(seen)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { once(false) }
    web.callAsyncJavaScript(
      "return !dispatchEvent(new CustomEvent('mateshell:ringing', { detail, cancelable: true }))",
      arguments: ["detail": conversation], in: nil, in: .page
    ) { said in once((try? said.get()) as? Bool == true) }
  }

  func back() { web?.evaluateJavaScript("dispatchEvent(new Event('mateshell:back'))") }

  func press() { web?.evaluateJavaScript("dispatchEvent(new Event('mateshell:pressed'))") }

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) async -> (Any?, String?) {
    guard message.webView === web, message.frameInfo.isMainFrame,
      origins.isOurs(message.frameInfo.securityOrigin)
    else { return (nil, "Not Mate's own page.") }
    switch message.body as? String {
    case "takeShared":
      let files = shared
      shared = []
      return (files.map(Self.handOver), nil)
    case "back.hold", "back.release":
      onHoldBack(message.body as? String == "back.hold")
      return (NSNull(), nil)
    case "bell.permission": return (await Bell.shared.permission(), nil)
    case "bell.ask": return (await Bell.shared.ask(), nil)
    case "bell.on": return (Bell.shared.isOn, nil)
    case "bell.turnOn": return (await Bell.shared.turnOn() ?? NSNull(), nil)
    case "bell.turnOff":
      Bell.shared.turnOff()
      return (NSNull(), nil)
    case "bell.takePressed": return (Bell.shared.takePressed() ?? NSNull(), nil)
    default: return (nil, "Not known to this app.")
    }
  }

  /// One file as the page reads it, or its name alone where it cannot be read; the app's copy goes.
  private static func handOver(_ file: URL) -> [String: Any] {
    defer { try? FileManager.default.removeItem(at: file) }
    let data = try? Data(contentsOf: file)
    var shared: [String: Any] = [
      "name": file.lastPathComponent,
      "type": UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "",
      "base64": data?.base64EncodedString() ?? "",
    ]
    if data == nil { shared["unreadable"] = true }
    return shared
  }
}
