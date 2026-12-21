import UIKit
import WebKit

/// A second window: a step of signing in, or a file our page opened. It is the page's own window,
/// so a sign-in page finds the page that opened it and closes itself when it is done.
final class PageWindow: UIViewController {
  private let web: WKWebView
  private let origins: Origins
  private let signIn: Bool
  private let files: Files
  private var watched: NSKeyValueObservation?

  init(_ web: WKWebView, origins: Origins, signIn: Bool, files: Files) {
    self.web = web
    self.origins = origins
    self.signIn = signIn
    self.files = files
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  override func loadView() { view = web }

  override func viewDidLoad() {
    super.viewDidLoad()
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsBackForwardNavigationGestures = true
    navigationItem.leftBarButtonItem = UIBarButtonItem(
      systemItem: signIn ? .cancel : .close,
      primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    // Whose page a person types a password into is always on the screen.
    watched = web.observe(\.url, options: .initial) { [weak self] web, _ in
      MainActor.assumeIsolated { self?.title = web.url?.host() }
    }
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    // Closed by hand: the page that opened it waits for exactly this.
    if navigationController?.isBeingDismissed ?? true { web.evaluateJavaScript("window.close()") }
  }

  private func googleRefuses() {
    let words = UIAlertController(
      title: "Google doesn't sign in inside apps",
      message: "Type your password here instead, or go back and log in with your email.",
      preferredStyle: .alert)
    words.addAction(UIAlertAction(title: "OK", style: .default))
    present(words, animated: true)
  }
}

extension PageWindow: WKNavigationDelegate, WKUIDelegate {
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction
  ) async -> WKNavigationActionPolicy {
    guard let url = action.request.url else { return .cancel }
    if action.shouldPerformDownload { return signIn ? .cancel : .download }
    if let frame = action.targetFrame, !frame.isMainFrame {
      return origins.frame(url) ? .allow : .cancel
    }
    if !signIn, url.scheme == "blob" { return .allow }
    switch origins.signInStep(url) {
    case .here: return .allow
    case .googleRefuses:
      googleRefuses()
      return .cancel
    case .safari:
      await UIApplication.shared.open(url)
      // A window that never showed anything here has nothing to stay for.
      if webView.url == nil { dismiss(animated: true) }
      return .cancel
    case .nowhere: return .cancel
    }
  }

  func webView(
    _ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload
  ) { files.take(download, over: self) }

  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url, ["https", "http"].contains(url.scheme) {
      if origins.signInStep(url) == .googleRefuses { googleRefuses() } else { UIApplication.shared.open(url) }
    }
    return nil
  }

  func webViewDidClose(_ webView: WKWebView) { dismiss(animated: true) }
}
