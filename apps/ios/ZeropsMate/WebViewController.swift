import Network
import UIKit
import WebKit

/// The app's one window: our live web, whole screen, above the keyboard.
final class WebViewController: UIViewController {
  private let origins: Origins
  private let web: WKWebView
  private let trip = TripBar()
  private let files = Files()
  private let bridge: Bridge
  private let network = NWPathMonitor()
  /// Stands in for WebKit's swipe back, which draws the page before under the finger, while our page
  /// holds it.
  private let heldBack = UIScreenEdgePanGestureRecognizer()
  private var letGo: Task<Void, Never>?
  private var watched: [NSKeyValueObservation] = []
  /// A window our page opened before it knew the address (`window.open("")`): it is shown, or handed
  /// to Safari, once it goes somewhere.
  private var undecided: Set<WKWebView> = []
  private(set) var ownAddress: URL?
  private var failed = false
  private var retry: Task<Void, Never>?

  init(origins: Origins) {
    self.origins = origins
    let configuration = WKWebViewConfiguration()
    configuration.allowsInlineMediaPlayback = true
    web = WKWebView(frame: .zero, configuration: configuration)
    bridge = Bridge(web, origins: origins)
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor(named: "Page")
    web.isOpaque = false
    web.backgroundColor = .clear
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsBackForwardNavigationGestures = true
    heldBack.edges = .left
    heldBack.isEnabled = false
    heldBack.delegate = self
    heldBack.addTarget(self, action: #selector(swipedBack))
    web.addGestureRecognizer(heldBack)
    bridge.onHoldBack = { [weak self] in self?.holdBack($0) }
    // The page scrolls inside itself and draws under the clock and the home bar by its own insets.
    web.scrollView.bounces = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    #if DEBUG
      web.isInspectable = true
    #endif

    trip.back = { [weak self] in self?.endTrip() }
    let stack = UIStackView(arrangedSubviews: [trip, web])
    stack.axis = .vertical
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    // The page ends where the keyboard begins, so what a person writes in stands on it.
    view.keyboardLayoutGuide.usesBottomSafeArea = false
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: view.topAnchor),
      stack.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
    let whole = stack.bottomAnchor.constraint(equalTo: view.bottomAnchor)
    let aboveKeyboard = stack.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
    whole.isActive = true
    // iOS 26 leaves the guide at the height of the bar over the keyboard once the keyboard is gone,
    // so the page stands on it only while there is one.
    for (event, up) in [
      (UIResponder.keyboardWillShowNotification, true),
      (UIResponder.keyboardWillHideNotification, false),
    ] {
      NotificationCenter.default.addObserver(forName: event, object: nil, queue: .main) {
        [weak self] note in
        let time = note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double
        MainActor.assumeIsolated {
          NSLayoutConstraint.deactivate([whole, aboveKeyboard])
          (up ? aboveKeyboard : whole).isActive = true
          UIView.animate(withDuration: time ?? 0) { self?.view.layoutIfNeeded() }
        }
      }
    }

    watched = [
      web.observe(\.url) { [weak self] _, _ in MainActor.assumeIsolated { self?.moved() } },
      web.observe(\.themeColor) { [weak self] web, _ in
        MainActor.assumeIsolated {
          self?.view.backgroundColor = web.themeColor ?? UIColor(named: "Page")
          self?.setNeedsStatusBarAppearanceUpdate()
        }
      },
    ]
    network.pathUpdateHandler = { [weak self] path in
      guard path.status == .satisfied else { return }
      Task { @MainActor in self?.retryIfFailed() }
    }
    network.start(queue: .global(qos: .utility))

    Bell.shared.sees = { [weak self] conversation, answer in
      // A window over the page hides the conversation, and the page does not know of it.
      guard let self else { return answer(false) }
      bridge.sees(presentedViewController == nil ? conversation : "", answer)
    }
    Bell.shared.onPress = { [weak self] in self?.pressed() }
  }

  /// A page counts as looked at only once it has the focus, and iOS gives it that at the first tap:
  /// until then a question another Mate asks would show no note.
  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    web.becomeFirstResponder()
  }

  /// Dark letters on a light page, whatever theme a person chose in Mate.
  override var preferredStatusBarStyle: UIStatusBarStyle {
    var white: CGFloat = 1
    (view.backgroundColor ?? .white).resolvedColor(with: traitCollection)
      .getWhite(&white, alpha: nil)
    return white > 0.5 ? .darkContent : .lightContent
  }

  func open(link: URL?) {
    loadViewIfNeeded()
    let address = link.flatMap(origins.address(ofLink:))
    if let address {
      if address != web.url { load(address) }
    } else if web.url == nil {
      load(origins.web)
    }
  }

  /// Files shared from another app: our page asks which Mate gets them.
  func share(_ files: [URL]) { bridge.share(files) }

  /// A notification was pressed: our page takes it, from wherever the window is.
  private func pressed() {
    presentedViewController?.dismiss(animated: true)
    if failed || (web.url != nil && !origins.isOurs(web.url)) {
      load(ownAddress ?? origins.web)
    } else {
      bridge.press()
    }
  }

  /// A press beside a menu may close it, and so let go of the swipe, while the same finger still
  /// swipes: WebKit gets the next one.
  private func holdBack(_ held: Bool) {
    letGo?.cancel()
    if held || heldBack.numberOfTouches == 0 {
      web.allowsBackForwardNavigationGestures = !held
      heldBack.isEnabled = held
    } else {
      letGo = Task { [weak self] in
        try? await Task.sleep(for: .milliseconds(100))
        if !Task.isCancelled { self?.holdBack(false) }
      }
    }
  }

  @objc private func swipedBack() {
    guard heldBack.state == .ended, heldBack.translation(in: web).x > 40,
      heldBack.velocity(in: web).x >= 0
    else { return }
    bridge.back()
  }

  func retryIfFailed() {
    guard failed else { return }
    load(ownAddress ?? origins.web)
  }

  private func load(_ address: URL) {
    reached()
    web.load(URLRequest(url: address))
  }

  private func reached() {
    failed = false
    retry?.cancel()
    contentUnavailableConfiguration = nil
    web.isHidden = false
  }

  private func moved() {
    guard let url = web.url else { return }
    if origins.isOurs(url) { ownAddress = url }
    trip.show(host: origins.isOurs(url) || url.scheme == "about" ? nil : url.host())
  }

  private func endTrip() { load(ownAddress ?? origins.web) }

  /// iOS says when the network is back, and nothing says when our server is: `online` asks again.
  private func unreachable(online: Bool = false) {
    failed = true
    retry?.cancel()
    if online {
      retry = Task { [weak self] in
        try? await Task.sleep(for: .seconds(3))
        guard !Task.isCancelled, let self else { return }
        // The notice stays up until our page answers.
        web.load(URLRequest(url: ownAddress ?? origins.web))
      }
    }
    var words = UIContentUnavailableConfiguration.empty()
    words.image = UIImage(systemName: online ? "exclamationmark.icloud" : "wifi.slash")
    words.text = "Mate can't be reached"
    words.secondaryText =
      online ? "It keeps trying and opens by itself." : "It opens by itself once you are back online."
    words.button = .borderedProminent()
    words.button.title = "Try again"
    words.buttonProperties.primaryAction = UIAction { [weak self] _ in self?.retryIfFailed() }
    web.isHidden = true
    contentUnavailableConfiguration = words
  }

  private func present(window child: WKWebView, signIn: Bool) {
    let window = PageWindow(child, origins: origins, signIn: signIn, files: files)
    let host = UINavigationController(rootViewController: window)
    (presentedViewController ?? self).present(host, animated: true)
  }
}

extension WebViewController: WKNavigationDelegate {
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction
  ) async -> WKNavigationActionPolicy {
    guard let url = action.request.url else { return .cancel }
    if webView !== web { return decide(webView, url) }
    guard let frame = action.targetFrame else { return .allow }
    if action.shouldPerformDownload {
      return origins.isOurs(action.sourceFrame.securityOrigin) ? .download : .cancel
    }
    guard frame.isMainFrame else { return origins.frame(url) ? .allow : .cancel }
    switch origins.main(url) {
    case .here: return .allow
    case .safari, .system:
      if action.sourceFrame.isMainFrame { await UIApplication.shared.open(url) }
      return .cancel
    case .nowhere: return .cancel
    }
  }

  /// The first address of a window that was opened empty.
  private func decide(_ child: WKWebView, _ url: URL) -> WKNavigationActionPolicy {
    if url.absoluteString == "about:blank" { return .allow }
    undecided.remove(child)
    let opened = origins.opened(by: origins.web.host() ?? "", url)
    switch opened {
    case .main:
      load(url)
      return .cancel
    case .page, .signIn:
      present(window: child, signIn: opened == .signIn)
      return .allow
    case .safari, .system:
      UIApplication.shared.open(url)
      return .cancel
    case .nowhere: return .cancel
    }
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse
  ) async -> WKNavigationResponsePolicy {
    if webView === web, response.isForMainFrame, origins.isDown(response.response) {
      unreachable(online: true)
      return .cancel
    }
    return response.canShowMIMEType ? .allow : .download
  }

  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    guard webView === web else { return }
    holdBack(false)
    if failed { reached() }
  }

  func webView(
    _ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload
  ) { files.take(download, over: self) }

  func webView(
    _ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload
  ) { files.take(download, over: self) }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: any Error
  ) {
    // Cancelled (another address, Safari, a download) is not a failure.
    let error = error as NSError
    guard webView === web, error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled
    else { return }
    unreachable(online: error.code != NSURLErrorNotConnectedToInternet)
  }

  /// iOS ends a page's process under memory pressure and leaves a white page.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    if webView === web { load(ownAddress ?? origins.web) }
  }
}

extension WebViewController: UIGestureRecognizerDelegate {
  /// The page keeps its own scrolling and presses beside the held swipe.
  func gestureRecognizer(
    _ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool { true }
}

extension WebViewController: WKUIDelegate {
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    let url = action.request.url
    switch origins.opened(by: action.sourceFrame.securityOrigin.host, url) {
    case .main: if let url { load(url) }
    case .safari, .system: if let url { UIApplication.shared.open(url) }
    case .nowhere: break
    case .signIn:
      let child = WKWebView(frame: view.bounds, configuration: configuration)
      present(window: child, signIn: true)
      return child
    case .page:
      let child = WKWebView(frame: view.bounds, configuration: configuration)
      child.navigationDelegate = self
      child.uiDelegate = self
      undecided.insert(child)
      return child
    }
    return nil
  }

  func webViewDidClose(_ webView: WKWebView) { undecided.remove(webView) }

  /// iOS asks a person once for the app; our page alone is let through without a second question.
  func webView(
    _ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin,
    initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType
  ) async -> WKPermissionDecision {
    webView === web && frame.isMainFrame && type == .microphone && origins.isOurs(origin)
      ? .grant : .deny
  }
}

extension Origins {
  @MainActor func isOurs(_ origin: WKSecurityOrigin) -> Bool {
    origin.protocol == web.scheme && origin.host == web.host() && origin.port == (web.port ?? 0)
  }
}
