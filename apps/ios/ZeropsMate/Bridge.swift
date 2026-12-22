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

  init(_ web: WKWebView, origins: Origins) {
    self.origins = origins
    self.web = web
    super.init()
    let page = web.configuration.userContentController
    page.addScriptMessageHandler(self, contentWorld: .page, name: Self.name)
    page.addUserScript(
      WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  }

  private var script: String {
    """
    if (location.origin === "\(origins.origin)") {
      Object.defineProperty(window, "mateShell", { value: Object.freeze({
        takeShared: () => webkit.messageHandlers.\(Self.name).postMessage("takeShared"),
        onShared: (listener) => {
          const heard = () => listener();
          addEventListener("mateshell:shared", heard);
          return () => removeEventListener("mateshell:shared", heard);
        },
      }) });
    }
    """
  }

  func share(_ files: [URL]) {
    shared += files
    web?.evaluateJavaScript("dispatchEvent(new Event('mateshell:shared'))")
  }

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) async -> (Any?, String?) {
    guard message.webView === web, message.frameInfo.isMainFrame,
      origins.isOurs(message.frameInfo.securityOrigin)
    else { return (nil, "Not Mate's own page.") }
    guard message.body as? String == "takeShared" else { return (nil, "Not known to this app.") }
    let files = shared
    shared = []
    return (files.map(Self.handOver), nil)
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
