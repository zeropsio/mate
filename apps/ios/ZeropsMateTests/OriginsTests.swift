import XCTest

@testable import ZeropsMate

final class OriginsTests: XCTestCase {
  private let origins = Origins.live
  private func url(_ text: String) -> URL { URL(string: text)! }

  func testTheWindowHoldsOnlyOurWebAndTheTripToGitHub() {
    let cases: [(String, Origins.Main)] = [
      ("https://mate.zerops.io/mate/abc", .here),
      ("https://github.com/apps/x/installations/new", .here),
      ("https://mate-hq.zerops.io/api/github/app/created", .here),
      ("http://mate.zerops.io/", .safari),
      ("https://mate.zerops.io.evil.example/", .safari),
      ("https://mate.zerops.io:8443/", .safari),
      ("https://github.com.evil.example/", .safari),
      ("mailto:a@example.com", .system),
      ("javascript:alert(1)", .nowhere),
      ("file:///etc/hosts", .nowhere),
      ("otherapp://x", .nowhere),
    ]
    for (address, place) in cases { XCTAssertEqual(origins.main(url(address)), place, address) }
  }

  func testAnErrorOfOurServerIsNotOurPage() {
    let cases: [(String, Int, Bool)] = [
      ("https://mate.zerops.io/org/abc", 523, true),
      ("https://mate.zerops.io/", 500, true),
      ("https://mate.zerops.io/", 200, false),
      ("https://mate.zerops.io/missing", 404, false),
      ("https://github.com/apps/x", 503, false),
    ]
    for (address, status, down) in cases {
      let answer = HTTPURLResponse(
        url: url(address), statusCode: status, httpVersion: nil, headerFields: nil)!
      XCTAssertEqual(origins.isDown(answer), down, "\(address) \(status)")
    }
  }

  func testAWindowIsASignInOnlyWhenTheSignInPageAsksForIt() {
    let cases: [(String, String?, Origins.Opened)] = [
      ("hq.zerops.io", "https://hq.zerops.io/embed/oauth/github", .signIn),
      ("mate.zerops.io", "https://hq.zerops.io/login?app=mate", .signIn),
      ("preview.example", "https://hq.zerops.io/login", .safari),
      ("mate.zerops.io", "https://github.com/zeropsio/mate/pull/1", .safari),
      ("mate.zerops.io", "https://mate.zerops.io/mate/abc", .main),
      ("mate.zerops.io", nil, .page),
      ("mate.zerops.io", "about:blank", .page),
      ("mate.zerops.io", "blob:https://mate.zerops.io/1", .page),
      ("preview.example", nil, .nowhere),
      ("preview.example", "https://example.com/", .safari),
      ("preview.example", "tel:1", .nowhere),
    ]
    for (opener, address, place) in cases {
      XCTAssertEqual(
        origins.opened(by: opener, address.map(url)), place, "\(opener) \(address ?? "none")")
    }
  }

  func testASignInWindowStaysWithTheSignIn() {
    let cases: [(String, Origins.Step)] = [
      ("https://hq.zerops.io/embed/oauth/github", .here),
      ("https://github.com/login", .here),
      ("https://gitlab.com/users/sign_in", .here),
      ("https://accounts.google.com/o/oauth2/auth", .googleRefuses),
      ("https://example.com/", .safari),
      ("http://github.com/login", .nowhere),
    ]
    for (address, step) in cases { XCTAssertEqual(origins.signInStep(url(address)), step, address) }
  }

  func testALinkOpensOnlyOurOwnAddress() {
    XCTAssertEqual(
      origins.address(ofLink: url("zeropsmate://open/mate/abc?x=1#y"))?.absoluteString,
      "https://mate.zerops.io/mate/abc?x=1#y")
    XCTAssertEqual(
      origins.address(ofLink: url("zeropsmate://open//evil.example/x"))?.host(), "mate.zerops.io")
    XCTAssertNil(origins.address(ofLink: url("zeropsmate://other/x")))
    XCTAssertNil(origins.address(ofLink: url("https://example.com/")))
  }
}
