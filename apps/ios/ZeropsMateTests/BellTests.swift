import WebKit
import XCTest

@testable import ZeropsMate

final class BellTests: XCTestCase {
  func testTheAddressNamesAppleServiceForHowTheAppIsSigned() {
    let token = Data([0x00, 0x0a, 0xff])
    XCTAssertEqual(
      Bell.address(token: token, development: false), "https://api.push.apple.com/3/device/000aff")
    XCTAssertEqual(
      Bell.address(token: token, development: true),
      "https://api.sandbox.push.apple.com/3/device/000aff")
  }

  @MainActor
  func testOnlyTheConversationThePageSaysIsSeenStaysQuiet() async {
    let web = WKWebView()
    let bridge = Bridge(web, origins: .live)
    func sees(_ conversation: String) async -> Bool {
      await withCheckedContinuation { asked in
        bridge.sees(conversation) { asked.resume(returning: $0) }
      }
    }
    func show(_ script: String, at page: URL) async {
      let loaded = Loaded()
      web.navigationDelegate = loaded
      await withCheckedContinuation { done in
        loaded.done = { done.resume() }
        web.loadHTMLString("<script>\(script)</script>", baseURL: page)
      }
    }
    let nowhere = await sees("env/talk")
    XCTAssertFalse(nowhere)

    await show("mateShell.bell.onRinging((asked) => asked === 'env/talk')", at: Origins.live.web)
    let seen = await sees("env/talk")
    let other = await sees("env/other")
    let none = await sees("")
    XCTAssertTrue(seen)
    XCTAssertFalse(other)
    XCTAssertFalse(none)

    await show("mateShell.bell.onRinging(() => true)", at: Origins.live.web)
    let quietForAll = await sees("")
    XCTAssertTrue(quietForAll)

    await show("", at: Origins.live.web)
    let unsaid = await sees("env/talk")
    XCTAssertFalse(unsaid)

    await show(
      "addEventListener('mateshell:ringing', (e) => e.preventDefault())",
      at: URL(string: "https://github.com/")!)
    let elsewhere = await sees("env/talk")
    XCTAssertFalse(elsewhere)
  }
}

private final class Loaded: NSObject, WKNavigationDelegate {
  var done: () -> Void = {}
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { done() }
}
