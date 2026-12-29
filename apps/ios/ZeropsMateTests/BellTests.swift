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

  func testOnlyTheConversationOnTheScreenStaysQuiet() {
    let page = URL(string: "https://mate.zerops.io/org/o/env/talk?x=1")
    XCTAssertTrue(Bell.shows("env/talk", at: page))
    XCTAssertFalse(Bell.shows("env/other", at: page))
    XCTAssertFalse(Bell.shows("", at: page))
    XCTAssertFalse(Bell.shows("env/talk", at: nil))
  }
}
