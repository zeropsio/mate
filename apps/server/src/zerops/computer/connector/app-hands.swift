// Sees and operates one app on this Mac for Zerops Mate.
//
// app-hands   reads one JSON line for each step from stdin and answers each with one on stdout.
//
// It stays for as long as the connector does, so what a snapshot named (@e12) still means the same thing
// steps later. Input goes to the app's own process, behind whatever the person has in front; the front is
// taken only for what macOS gives no other way, and given back. A step that typed reads the field again
// and says what stands there. It ends with its stdin, or at SIGTERM, letting go of every key first.
//
// Whether a click or a key may be made is asked here alone, right before each (`mine`). The connector
// only carries what the person said: a line {"yes": …} goes past the steps and is answered {"heard": …}.
import AppKit
import ApplicationServices
import Carbon
import Foundation

// MARK: Ending

nonisolated(unsafe) var ending: sig_atomic_t = 0
/// The keys and the button that are down now, let go however this ends.
struct Held {
  let up: CGEvent
  /// The process it went to; none for one that went to the screen.
  let pid: pid_t?
}
nonisolated(unsafe) var held: [Held] = []

func letGo() {
  let down = held
  held = []
  for one in down.reversed() { post(one.up, to: one.pid) }
}
func post(_ event: CGEvent, to pid: pid_t?) {
  if let pid { event.postToPid(pid) } else {
    count(own: event.type)
    event.post(tap: .cghidEventTap)
  }
  sent = true
}
/// Told to end: every key is let go, the front is given back, and nothing more is made.
func leave() -> Never {
  leaving = true
  letGo()
  giveBack()
  exit(0)
}
nonisolated(unsafe) var leaving = false

/// Waits without holding up what AppKit hears meanwhile; ends the program where it was told to.
func rest(_ seconds: Double) {
  let until = Date().addingTimeInterval(seconds)
  repeat {
    if ending != 0, !leaving { leave() }
    RunLoop.current.run(mode: .default, before: min(until, Date().addingTimeInterval(0.02)))
    let left = until.timeIntervalSinceNow
    if left > 0 { usleep(UInt32(min(left, 0.01) * 1_000_000)) }
  } while until.timeIntervalSinceNow > 0
}

// MARK: What goes wrong, in words for the Mate

struct Failure: Error {
  let words: String
  var code = 1
  var withheld = false
  /// The person's word would let it on.
  var waits = false
  /// It ended between two keys, so part of a text may stand there.
  var midway = false
  /// What to do about it, said last.
  var next = ""
}

func fail(_ words: String) -> Failure { Failure(words: words) }

// MARK: Reading elements

func value(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
  var found: CFTypeRef?
  return AXUIElementCopyAttributeValue(element, name as CFString, &found) == .success ? found : nil
}
func text(_ element: AXUIElement, _ name: String) -> String? {
  guard let found = value(element, name) else { return nil }
  if let string = found as? String { return string }
  if let rich = found as? NSAttributedString { return rich.string }
  if let number = found as? NSNumber { return number.stringValue }
  return nil
}
func flag(_ element: AXUIElement, _ name: String) -> Bool { (value(element, name) as? Bool) ?? false }
func child(_ from: AXUIElement, _ name: String) -> AXUIElement? {
  guard let found = value(from, name), CFGetTypeID(found) == AXUIElementGetTypeID() else { return nil }
  return (found as! AXUIElement)
}
func children(_ from: AXUIElement, _ name: String) -> [AXUIElement] { (value(from, name) as? [AXUIElement]) ?? [] }
func actions(_ element: AXUIElement) -> [String] {
  var names: CFArray?
  return AXUIElementCopyActionNames(element, &names) == .success ? (names as? [String]) ?? [] : []
}
func settable(_ element: AXUIElement, _ name: String) -> Bool {
  var may = DarwinBoolean(false)
  return AXUIElementIsAttributeSettable(element, name as CFString, &may) == .success && may.boolValue
}
func rect(_ position: CFTypeRef?, _ size: CFTypeRef?) -> CGRect? {
  guard let position, let size, CFGetTypeID(position) == AXValueGetTypeID(), CFGetTypeID(size) == AXValueGetTypeID()
  else { return nil }
  var origin = CGPoint.zero
  var extent = CGSize.zero
  guard AXValueGetValue(position as! AXValue, .cgPoint, &origin), AXValueGetValue(size as! AXValue, .cgSize, &extent)
  else { return nil }
  return CGRect(origin: origin, size: extent)
}
func frame(_ element: AXUIElement) -> CGRect? { rect(value(element, "AXPosition"), value(element, "AXSize")) }
func selection(_ element: AXUIElement) -> CFRange? {
  guard let found = value(element, "AXSelectedTextRange"), CFGetTypeID(found) == AXValueGetTypeID() else { return nil }
  var range = CFRange()
  return AXValueGetValue(found as! AXValue, .cfRange, &range) ? range : nil
}

/// Reads several attributes in one question, which is what makes a page of thousands of elements quick.
let read = ["AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXValue", "AXPosition", "AXSize", "AXEnabled", "AXFocused", "AXPlaceholderValue", "AXChildren", "AXSelected", "AXHelp"]
struct Node {
  let element: AXUIElement
  let role: String
  let subrole: String
  let title: String
  let value: String
  let placeholder: String
  let frame: CGRect?
  let enabled: Bool
  let focused: Bool
  let selected: Bool
  let children: [AXUIElement]
  var secure: Bool { subrole == "AXSecureTextField" }
}
func node(_ element: AXUIElement) -> Node? {
  var values: CFArray?
  guard AXUIElementCopyMultipleAttributeValues(element, read as CFArray, AXCopyMultipleAttributeOptions(), &values) == .success,
    let found = values as? [AnyObject], found.count == read.count
  else { return nil }
  func string(_ at: Int) -> String {
    if let string = found[at] as? String { return string }
    if let rich = found[at] as? NSAttributedString { return rich.string }
    if let number = found[at] as? NSNumber { return number.stringValue }
    return ""
  }
  let title = [string(2), string(3), string(12)].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.first { !$0.isEmpty } ?? ""
  return Node(
    element: element, role: string(0), subrole: string(1),
    title: title,
    value: string(4), placeholder: string(9), frame: rect(found[5], found[6]),
    enabled: (found[7] as? Bool) ?? true, focused: (found[8] as? Bool) ?? false,
    selected: (found[11] as? Bool) ?? false, children: (found[10] as? [AXUIElement]) ?? [])
}

let roles: [String: String] = [
  "AXButton": "button", "AXLink": "link", "AXTextField": "text field", "AXTextArea": "text area",
  "AXCheckBox": "checkbox", "AXRadioButton": "radio button", "AXPopUpButton": "popup button", "AXMenuButton": "menu button",
  "AXComboBox": "combo box", "AXSlider": "slider", "AXStaticText": "text", "AXHeading": "heading", "AXImage": "image",
  "AXMenuItem": "menu item", "AXMenuBarItem": "menu", "AXTabGroup": "tabs", "AXRow": "row", "AXCell": "cell",
  "AXDisclosureTriangle": "disclosure", "AXIncrementor": "stepper", "AXSwitch": "switch", "AXWebArea": "page",
  "AXWindow": "window", "AXSheet": "sheet", "AXDialog": "dialog", "AXToggle": "toggle", "AXColorWell": "color well",
  "AXDateField": "date field", "AXSearchField": "search field", "AXTable": "table", "AXList": "list", "AXOutline": "outline",
]
let operated: Set<String> = [
  "AXButton", "AXLink", "AXTextField", "AXTextArea", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXMenuButton",
  "AXComboBox", "AXSlider", "AXMenuItem", "AXDisclosureTriangle", "AXIncrementor", "AXSwitch", "AXToggle", "AXColorWell",
  "AXDateField", "AXSearchField",
]
let fields: Set<String> = ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField", "AXDateField"]
let spoken: Set<String> = ["AXStaticText", "AXHeading", "AXImage"]

func clip(_ words: String, _ length: Int = 200) -> String {
  let flat = words.replacingOccurrences(of: "\n", with: "\\n")
  return flat.count > length ? "\(flat.prefix(length))… (\(flat.count) characters)" : flat
}

// MARK: The app

struct Window {
  let number: Int
  let bounds: CGRect
  let onscreen: Bool
}

final class App {
  let running: NSRunningApplication
  let element: AXUIElement
  var pid: pid_t { running.processIdentifier }
  var name: String { running.localizedName ?? running.bundleIdentifier ?? "The app" }
  /// The names a snapshot gave: one element keeps its own for as long as it stands.
  private var refs: [Int: AXUIElement] = [:]
  private var known: [CFHashCode: [(AXUIElement, Int)]] = [:]
  private var last = firstRef
  /// The window each conversation chose, until it is gone, and the one it was in last.
  var chosen: [String: AXUIElement] = [:]
  private var wasIn: [String: AXUIElement] = [:]
  /// The conversation that clicked or typed in it last: the focus is where that one left it.
  private var movedLast: String? { didSet { if movedLast != oldValue { turns += 1 } } }
  /// How often the focus became somebody else's by their own click: another conversation's, or the person's in the tab.
  private(set) var turns = 0
  /// Where each conversation's last click or key left the focus.
  var left: [String: Place] = [:]
  /// Drawn by Chromium (a browser, an Electron app): it says a text was set and drops it, but takes keys behind others.
  let chromium: Bool

  init(_ running: NSRunningApplication) {
    self.running = running
    let frameworks = running.bundleURL.map { $0.appendingPathComponent("Contents/Frameworks").path } ?? ""
    chromium = ((try? FileManager.default.contentsOfDirectory(atPath: frameworks)) ?? []).contains { name in
      name.hasPrefix("Electron Framework") || name.hasPrefix("Chromium")
        || FileManager.default.fileExists(atPath: "\(frameworks)/\(name)/Versions/Current/Helpers")
    }
    element = AXUIElementCreateApplication(running.processIdentifier)
    AXUIElementSetMessagingTimeout(element, 3)
    // A browser shows its page only to a reader that says it is there.
    if AXUIElementSetAttributeValue(element, "AXManualAccessibility" as CFString, kCFBooleanTrue) != .success {
      AXUIElementSetAttributeValue(element, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
    }
  }

  func ref(_ element: AXUIElement) -> Int {
    let hash = CFHash(element)
    if let found = known[hash]?.first(where: { CFEqual($0.0, element) }) { return found.1 }
    last += 1
    refs[last] = element
    known[hash, default: []].append((element, last))
    return last
  }

  func at(_ ref: Int) throws -> AXUIElement {
    guard let element = refs[ref] else { throw fail("There is no @e\(ref) here. Take a new snapshot -i.") }
    var role: CFTypeRef?
    let answer = AXUIElementCopyAttributeValue(element, "AXRole" as CFString, &role)
    guard answer == .success else { throw fail("@e\(ref) is gone from the window. Take a new snapshot -i.") }
    return element
  }

  /// Its ordinary windows as the window server has them, front to back; helper bars never count.
  func placed() -> [Window] {
    let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? [])
      + (CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? [])
    var seen = Set<Int>()
    var windows: [Window] = []
    for one in list {
      guard (one[kCGWindowOwnerPID as String] as? Int) == Int(pid), (one[kCGWindowLayer as String] as? Int) == 0,
        let number = one[kCGWindowNumber as String] as? Int, seen.insert(number).inserted,
        let raw = one[kCGWindowBounds as String] as? NSDictionary, let bounds = CGRect(dictionaryRepresentation: raw),
        bounds.width > 40, bounds.height > 40, (one[kCGWindowAlpha as String] as? Double ?? 1) > 0
      else { continue }
      windows.append(Window(number: number, bounds: bounds, onscreen: (one[kCGWindowIsOnscreen as String] as? Bool) ?? false))
    }
    let whole = windows.filter { $0.bounds.width >= 160 && $0.bounds.height >= 100 }
    return whole.isEmpty ? windows : whole
  }

  func windows() -> [AXUIElement] {
    children(element, "AXWindows").filter { one in
      guard let place = frame(one) else { return false }
      return place.width > 40 && place.height > 40
    }
  }

  /// The window the steps are about: the one this conversation chose, the one it was in before another
  /// conversation worked in the app, the one with the focus, the main one, or any.
  func window() throws -> AXUIElement {
    if let own = own(chosen[by]) { return own }
    chosen[by] = nil
    if let movedLast, movedLast != by, let own = own(wasIn[by]) { return own }
    let found = try anyWindow()
    wasIn[by] = found
    return found
  }
  private func own(_ window: AXUIElement?) -> AXUIElement? { window.flatMap { text($0, "AXRole") == nil ? nil : $0 } }

  /// Before a click or a key: the focus goes back to this conversation's window where another one had it since.
  func comeBack() throws {
    // The person's own press in the tab goes where they pressed.
    if by.isEmpty {
      turns += 1
      return
    }
    if let movedLast, movedLast != by, let own = own(chosen[by]) ?? own(wasIn[by]),
      child(element, "AXFocusedWindow").map({ !CFEqual($0, own) }) ?? true
    {
      try raise(own)
      rest(0.15)
      // Where the app does not say so of itself, its window is named from here on.
      if child(element, "AXFocusedWindow").map({ !CFEqual($0, own) }) ?? true { chosen[by] = own }
    }
    movedLast = by
  }
  /// The focus is where another conversation put it.
  var focusIsAnothers: Bool { !by.isEmpty && movedLast != nil && movedLast != by }
  /// It chose a window, or opened a page in the one the app used last.
  func stay(in window: AXUIElement?) {
    chosen[by] = window
    wasIn[by] = nil
    movedLast = by
  }

  private func anyWindow() throws -> AXUIElement {
    let all = windows()
    let candidates = [child(element, "AXFocusedWindow"), child(element, "AXMainWindow")].compactMap { $0 }
    func whole(_ one: AXUIElement) -> Bool { frame(one).map { $0.width >= 160 && $0.height >= 100 } ?? false }
    if let found = (candidates + all).first(where: whole) ?? candidates.first ?? all.first { return found }
    var ignored: CFTypeRef?
    let answer = AXUIElementCopyAttributeValue(element, "AXWindows" as CFString, &ignored)
    if answer == .apiDisabled || (answer != .success && !placed().isEmpty) {
      throw Failure(words: "macOS does not show \(name)'s window to this program.", withheld: true)
    }
    throw fail("\(name) has no window open.")
  }

  func focused() -> AXUIElement? { child(element, "AXFocusedUIElement") }

  /// The number of the window the app's keys go to; what no reader tells is taken from the window server.
  func number(of window: AXUIElement?) -> Int? {
    let all = placed()
    let place = window.flatMap(frame)
    return (all.first { one in place.map { close($0, one.bounds) } ?? false } ?? all.first { $0.onscreen })?.number
  }

  /// Sure that a click at the place reaches this app, and the window of the picture where one is named.
  func under(_ at: CGPoint, window: Int?) throws {
    // The pointer itself and the screen's own covers stand above everything else.
    let top = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []).first { one in
      guard let raw = one[kCGWindowBounds as String] as? NSDictionary, let bounds = CGRect(dictionaryRepresentation: raw) else { return false }
      return bounds.contains(at) && (one[kCGWindowLayer as String] as? Int ?? 0) < 1000 && (one[kCGWindowAlpha as String] as? Double ?? 1) > 0
    }
    if let top, (top[kCGWindowOwnerPID as String] as? Int) != Int(pid) {
      // A cover nobody sees lets a click through, which the reader of the screen knows.
      var found: AXUIElement?
      var owner: pid_t = 0
      AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(at.x), Float(at.y), &found)
      if let found { AXUIElementGetPid(found, &owner) }
      if owner != pid {
        throw moved("\(top[kCGWindowOwnerName as String] as? String ?? "Another app") lies over that place in \(name).", "Take a new screenshot, or ask the person to make room.")
      }
    }
    if let window, let one = placed().first(where: { $0.onscreen && $0.bounds.contains(at) }), one.number != window {
      throw moved("Another window of \(name) lies over that place.", "Name the window you mean (windows, then window 2) and take a new screenshot.")
    }
  }
}

func apps() -> [NSRunningApplication] { NSWorkspace.shared.runningApplications }
func find(_ wanted: String) -> NSRunningApplication? {
  if let app = NSRunningApplication.runningApplications(withBundleIdentifier: wanted).first { return app }
  let low = wanted.lowercased()
  return apps().first { app in
    let name = (app.localizedName ?? "").lowercased()
    return name == low || name + ".app" == low || app.bundleURL?.path == wanted
  }
}
/// Each app met, so that what a snapshot named in one still stands after steps in another.
var met: [pid_t: App] = [:]
/// The conversation whose step this is.
var by = ""
func app(_ wanted: String) throws -> App {
  guard let running = find(wanted) else { throw fail("\(wanted) is not running. Open it first: open \"\(wanted)\".") }
  if let app = met[running.processIdentifier], !app.running.isTerminated { return app }
  met = met.filter { !$0.value.running.isTerminated }
  let app = App(running)
  met[app.pid] = app
  return app
}

// MARK: Whether a click or a key may be made

/// A yes of the person's: of one conversation, or pressed on the page, which is for all of them.
struct Yes {
  let who: String?
  let until: Date
}
/// Held while what they said is taken and while one click or key is made: once an end is heard, none follows.
let table = NSLock()
nonisolated(unsafe) var yeses: [Yes] = []
/// How often a yes of each conversation was ended; "" are those for all.
nonisolated(unsafe) var ended: [String: Int] = [:]
/// Where the names of a snapshot start: those of a hand that ended name nothing in this one.
nonisolated(unsafe) var firstRef = 0
/// How often the asker's yes had been ended when its command began.
var began = 0
/// How long after their last touch the Mac is still the person's.
let atItSeconds = 60.0

/// Something was clicked or typed in this step, and whether any key or click was sent for it.
var did = false
var sent = false

/// Every kind of input macOS counts. What goes to an app's process alone is in none of them, so all of it
/// is the person's but what this program put on the screen itself. It tells up to half a second late.
let kinds = (1...31).compactMap { CGEventType(rawValue: $0) }
func counts() -> [Int] { kinds.map { Int(CGEventSource.counterForEventType(.hidSystemState, eventType: $0)) } }
func since(_ kind: CGEventType) -> Double { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: kind) }
var counted = counts()
/// Its own that macOS has not counted yet, when the last was made, and which kinds it began to count.
var owed = kinds.map { _ in 0 }
var owedAt = Date.distantPast
var paying = kinds.map { _ in false }
/// The buttons and the keys, which can move the focus: a pointer that only moves cannot.
let acts: Set<UInt32> = [1, 2, 3, 4, 10, 11, 12, 25, 26]
/// When a person last touched the mouse or a key, and how often a button or a key of theirs was seen.
var touchedAt = Date().addingTimeInterval(-(kinds.map(since).min() ?? 0))
var touches = 0

func count(own kind: CGEventType) {
  notice()
  owed[Int(kind.rawValue) - 1] += 1
  owedAt = Date()
}
/// Looks whose input came since the last look; what cannot be told apart counts as the person's.
func notice() {
  let now = counts()
  let late = Date().timeIntervalSince(owedAt) > 1.5
  for at in kinds.indices {
    let grew = max(0, now[at] - counted[at])
    counted[at] = now[at]
    let own = min(grew, owed[at])
    owed[at] -= own
    if own > 0 { paying[at] = true }
    var theirs = grew > own
    if late, owed[at] > 0 {
      theirs = theirs || paying[at]
      owed[at] = 0
    }
    if owed[at] == 0 { paying[at] = false }
    if theirs {
      if acts.contains(kinds[at].rawValue) { touches += 1 }
      touchedAt = max(touchedAt, Date().addingTimeInterval(-since(kinds[at])))
    }
  }
}
/// Seconds since a person touched the mouse or a key.
func quiet() -> Double {
  notice()
  return Date().timeIntervalSince(touchedAt)
}

/// Makes one click, key or change in an app, or says why not. Every one goes through here, right before it is
/// made: was it ended, is the person at the Mac without a yes for this conversation, and did what `place`
/// asks after stay where it was.
@discardableResult
func mine<T>(_ place: () throws -> Void = {}, _ make: () -> T) throws -> T {
  table.lock()
  defer { table.unlock() }
  if ending != 0 { leave() }
  if !pressedByPerson {
    if ended["", default: 0] + (by.isEmpty ? 0 : ended[by, default: 0]) != began {
      throw Failure(words: "The person ended their yes to you clicking and typing now.", code: 75, waits: true, midway: true)
    }
    if quiet() < atItSeconds, !yeses.contains(where: { ($0.who == nil || $0.who == by) && $0.until > Date() }) {
      throw Failure(words: "The person is using this Mac right now.", code: 75, waits: true, midway: true)
    }
  }
  try place()
  return make()
}
func send(_ event: CGEvent, to pid: pid_t?, _ place: () throws -> Void) throws {
  try mine(place) { post(event, to: pid) }
}
@discardableResult
func does(_ element: AXUIElement, _ action: String, changes: Bool = true) throws -> AXError {
  try mine {
    if changes { did = true }
    return AXUIElementPerformAction(element, action as CFString)
  }
}
@discardableResult
func puts(_ element: AXUIElement, _ name: String, _ value: CFTypeRef, changes: Bool = true, _ place: () throws -> Void = {}) throws -> AXError {
  try mine(place) {
    if changes { did = true }
    return AXUIElementSetAttributeValue(element, name as CFString, value)
  }
}
func raise(_ window: AXUIElement) throws {
  try puts(window, "AXMain", kCFBooleanTrue, changes: false)
  try does(window, "AXRaise", changes: false)
}

/// What stands elsewhere now, and what to do about it.
func moved(_ what: String, _ next: String) -> Failure { Failure(words: what, midway: true, next: next) }

/// Where the keys of a conversation go: the app's window and focus as its last click or key left them.
final class Place {
  let app: App
  /// It types with the app in front, so nothing else may come before it.
  var inFront = false
  private var window: AXUIElement?
  private var number: Int?
  private var focus: AXUIElement?
  private var role: String?
  private var at: CGRect?
  private var touched = 0
  private var turns = 0

  init(_ app: App) {
    self.app = app
    look()
  }
  private func look() {
    window = child(app.element, "AXFocusedWindow")
    number = app.number(of: window)
    focus = app.focused()
    role = focus.flatMap { text($0, "AXRole") }
    at = focus.flatMap(frame)
    touched = touches
    turns = app.turns
  }

  private func change() -> String? {
    let now = child(app.element, "AXFocusedWindow")
    if let window, let now {
      if !CFEqual(window, now) {
        return "\(app.name) has the window \"\(clip(text(now, "AXTitle") ?? "", 60))\" in use now, not \"\(clip(text(window, "AXTitle") ?? "", 60))\"."
      }
    } else if let number, let front = app.placed().first(where: { $0.onscreen })?.number, number != front {
      return "\(app.name) has another window in use now."
    }
    // A focus that cannot be read has not moved: the window alone says where the keys go.
    // Another one in the same place is the same field drawn anew, but where the person or another conversation was meanwhile.
    if let focus, let now = app.focused(), !CFEqual(focus, now),
      text(now, "AXRole") != role || frame(now) != at || touches != touched || app.turns != turns {
      return "The focus in \(app.name) is in \(named(now)) now, no more where you left it."
    }
    return nil
  }

  /// Fails where the keys would go elsewhere. Between two steps what the app moves by itself, as a page does
  /// after a click, is followed.
  func still(midText: Bool = true) throws {
    let next = "Press the field you mean, or name the window, then go on."
    if inFront, let other = front(), other.processIdentifier != app.pid {
      throw moved("\(other.localizedName ?? "Another app") came in front of \(app.name).", next)
    }
    guard let change = change() else { return }
    // In the middle of a text the rest of it would land in what the page itself went to, which others may read.
    if midText { throw moved(change, next) }
    // A touch of the person's is told late.
    for _ in 0..<12 where touches == touched && app.turns == turns {
      usleep(50_000)
      notice()
    }
    if touches != touched || app.turns != turns { throw moved(change, next) }
    look()
  }
}

// MARK: The front

var borrowed: NSRunningApplication?
/// The app it was taken for.
var tookFor: pid_t?
/// The person themselves pressed this, in the picture: it is their own click.
var pressedByPerson = false

func front() -> NSRunningApplication? { NSWorkspace.shared.frontmostApplication }

func toFront(_ app: NSRunningApplication) {
  AXUIElementSetAttributeValue(AXUIElementCreateApplication(app.processIdentifier), "AXFrontmost" as CFString, kCFBooleanTrue)
  app.activate(options: [])
}
func cameToFront(_ app: NSRunningApplication) -> Bool {
  for _ in 0..<100 {
    if front()?.processIdentifier == app.processIdentifier { return true }
    rest(0.02)
  }
  return false
}

/// Puts the app in front for what goes nowhere else, once the person's hands rest for a moment.
func takeFront(_ app: App, raising: AXUIElement? = nil) throws {
  if let window = raising ?? (try? app.window()) { try does(window, "AXRaise", changes: false) }
  if front()?.processIdentifier == app.pid { return }
  let until = Date().addingTimeInterval(15)
  while !pressedByPerson && quiet() < 2 {
    if Date() > until {
      throw Failure(words: "This needs \(app.name) in front for a moment, and the person is typing or moving the mouse just now. Nothing was done.", code: 75)
    }
    rest(0.2)
  }
  let before = front()
  try mine { toFront(app.running) }
  guard cameToFront(app.running) else { throw fail("\(app.name) did not come to the front, so nothing was done.") }
  if borrowed == nil { borrowed = before }
  tookFor = app.pid
  rest(0.1)
}

/// Gives the front back to the app the person was in, unless they went elsewhere themselves.
func giveBack() {
  guard let was = borrowed else { return }
  borrowed = nil
  guard !was.isTerminated, front()?.processIdentifier == tookFor else { return }
  toFront(was)
  _ = cameToFront(was)
}

// MARK: Keys

let source = CGEventSource(stateID: .privateState)

struct Stroke {
  let code: CGKeyCode
  let shift: Bool
}
/// Which key writes each character on the layout the Mac has now.
func layout() -> [Character: Stroke] {
  var found: [Character: Stroke] = [:]
  guard let input = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(),
    let raw = TISGetInputSourceProperty(input, kTISPropertyUnicodeKeyLayoutData)
  else { return found }
  let data = Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue() as Data
  data.withUnsafeBytes { bytes in
    guard let keys = bytes.baseAddress?.assumingMemoryBound(to: UCKeyboardLayout.self) else { return }
    for shift in [false, true] {
      for code in 0..<UInt16(51) where code != 36 && code != 48 && code != 10 {
        var dead: UInt32 = 0
        var length = 0
        var units = [UniChar](repeating: 0, count: 4)
        let answer = UCKeyTranslate(
          keys, code, UInt16(kUCKeyActionDown), shift ? UInt32(shiftKey >> 8) & 0xff : 0, UInt32(LMGetKbdType()),
          OptionBits(1 << kUCKeyTranslateNoDeadKeysBit), &dead, 4, &length, &units)
        guard answer == noErr, length > 0 else { continue }
        let string = String(utf16CodeUnits: units, count: length)
        if string.count == 1, let character = string.first, found[character] == nil {
          found[character] = Stroke(code: code, shift: shift)
        }
      }
    }
  }
  return found
}

func stroke(_ code: CGKeyCode, _ flags: CGEventFlags, _ down: Bool, _ units: [UInt16]? = nil, again: Bool = false) -> CGEvent {
  let event = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down)!
  event.flags = flags
  if let units {
    event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
  }
  if again { event.setIntegerValueField(.keyboardEventAutorepeat, value: 1) }
  return event
}

/// Presses one key for as long as asked, as a keyboard does: with repeats once it is held.
func hit(_ code: CGKeyCode, _ flags: CGEventFlags, _ units: [UInt16]?, for seconds: Double, at place: Place) throws {
  let pid = place.app.pid
  let up = stroke(code, flags, false, units)
  try send(stroke(code, flags, true, units), to: pid) { try place.still() }
  held.append(Held(up: up, pid: pid))
  defer {
    held.removeAll { $0.up === up }
    post(up, to: pid)
  }
  let until = Date().addingTimeInterval(seconds)
  rest(min(seconds, 0.4))
  while Date() < until {
    try send(stroke(code, flags, true, units, again: true), to: pid) { try place.still() }
    rest(min(0.08, max(0.001, until.timeIntervalSinceNow)))
  }
}

/// Types the words as keys: each on its own key where the layout has one, else as the character alone.
func typeKeys(_ words: String, at place: Place, newline: CGEventFlags) throws {
  let keys = layout()
  let all = words.count
  written = (0, all)
  // One key per UTF-16 unit, also in a long text and in an emoji: Chrome drops a key that carries more.
  let pause = words.count > 300 ? 0.001 : 0.003
  for character in words {
    if character == "\n" || character == "\r\n" {
      try hit(36, newline, [13], for: 0.004, at: place)
    } else {
      let key = keys[character]
      for unit in character.utf16 {
        try hit(key?.code ?? 10, key?.shift == true ? .maskShift : [], [unit], for: pause, at: place)
      }
    }
    written?.count += 1
    rest(pause)
  }
}
/// How much of a text went out as keys, for one that is stopped on the way.
var written: (count: Int, of: Int)?

// MARK: Typing, read back

/// What two readings of one text may differ in: a page writes some spaces as unbreakable ones.
func plain(_ words: String) -> String {
  var words = words
  for (from, to) in [("\u{a0}", " "), ("\u{200b}", ""), ("\u{feff}", ""), ("\r\n", "\n"), ("\r", "\n"), ("\u{2028}", "\n")] {
    words = words.replacingOccurrences(of: from, with: to)
  }
  return words
}
/// The text without the last break some editors read behind it, which nobody typed.
func shown(_ words: String) -> String {
  let words = plain(words)
  return words.hasSuffix("\n") ? String(words.dropLast()) : words
}
enum Reading { case same, spread, joined, other }
/// How what stands there compares with what was meant: the same, the same words with more breaks between them
/// (an editor's paragraphs read so), with fewer, or something else.
func reading(_ now: String, _ meant: String) -> Reading {
  if plain(now) == plain(meant) || shown(now) == plain(meant) { return .same }
  func lines(_ words: String) -> (words: [String], breaks: [Int]) {
    var words_: [String] = []
    var breaks = [0]
    for line in plain(words).components(separatedBy: "\n") {
      if line.isEmpty { breaks[breaks.count - 1] += 1; continue }
      words_.append(line)
      breaks.append(1)
    }
    breaks[breaks.count - 1] -= 1
    return (words_, breaks)
  }
  let (one, other) = (lines(now), lines(meant))
  if one.words != other.words { return .other }
  return zip(one.breaks, other.breaks).allSatisfy { $0 >= $1 } ? .spread : .joined
}

func named(_ element: AXUIElement) -> String {
  guard let node = node(element) else { return "the field" }
  let kind = node.secure ? "password field" : roles[node.role] ?? "field"
  return node.title.isEmpty ? "the \(kind)" : "\(kind) \"\(clip(node.title, 60))\""
}

/// What stands in the field, without what the app itself proposes behind the caret (an address bar's completion).
func stands(_ field: AXUIElement) -> (all: String, own: String) {
  let all = text(field, "AXValue") ?? ""
  let units = all.utf16
  guard let range = selection(field), range.length > 0, range.location + range.length == units.count else { return (all, all) }
  return (all, String(decoding: units.prefix(range.location), as: UTF16.self))
}

enum Way { case set, keys }
/// As a key a tab leaves the field, and the rest of the text lands in the next one.
let noTab = "Nothing was typed: a tab in the text would be the Tab key, so give spaces in its place, or type up to there and then key tab where you mean the key."
/// As a key a line break sends the form or leaves the field, with the rest of the text still to come.
let noBreak = "Nothing was typed: this field holds one line and a line break in the text would be the Return key, so leave it out, or type up to there and then key return where you mean the key."

/// Whether it stands in a web page, in any browser.
func inPage(_ element: AXUIElement) -> Bool {
  var next: AXUIElement? = element
  for _ in 0..<60 {
    guard let one = next else { return false }
    if text(one, "AXRole") == "AXWebArea" { return true }
    next = child(one, "AXParent")
  }
  return false
}

/// Writes into the field that has the focus and says what then stands there.
func write(_ words: String, over whole: Bool, in app: App) throws -> String {
  if words.isEmpty && !whole { return "There was nothing to type." }
  let focus = app.focused()
  let role = focus.flatMap { text($0, "AXRole") } ?? ""
  let tab = words.contains("\t")
  if fields.contains(role), role != "AXTextArea", words.contains(where: \.isNewline) { throw fail(noBreak) }
  let place = Place(app)
  // Only a browser takes keys behind the app in front.
  func toKeys() throws {
    if app.chromium { return }
    try takeFront(app)
    place.inFront = true
  }
  guard let field = focus, fields.contains(role) || settable(field, "AXValue") else {
    if whole { throw fail("No field has the focus, so nothing was filled.") }
    if tab { throw fail(noTab) }
    try toKeys()
    try typeKeys(words, at: place, newline: [])
    return "Sent \(words.count) keys to \(app.name). No field has the focus there, so what they did cannot be read here: look at a picture (screenshot)."
  }
  if text(field, "AXSubrole") == "AXSecureTextField" {
    if tab { throw fail(noTab) }
    if whole { try selectAll(field, at: place) }
    try toKeys()
    try typeKeys(words, at: place, newline: [])
    rest(0.2)
    return "Typed into \(named(field)). What stands there cannot be read; it holds \(text(field, "AXNumberOfCharacters") ?? "an unknown number of") characters."
  }
  let inFront = front()?.processIdentifier == app.pid
  // Keys that went out may have done something this field does not say, a terminal's or a sent message's:
  // they are the last way, and never sent twice.
  let ways: [Way] = tab ? (app.chromium ? [] : [.set]) : app.chromium || inFront ? [.keys] : [.set, .keys]
  if tab, ways.isEmpty || !settable(field, "AXSelectedText") { throw fail(noTab) }
  if whole { try selectAll(field, at: place) }
  var stood = text(field, "AXValue") ?? ""
  if whole && (words.isEmpty || plain(stood) == plain(words)) {
    // Nothing would show that the same words were written, so the field is emptied first and read.
    if stood.isEmpty { return "\(named(field)) is empty now." }
    stood = try empty(field, at: place, front: inFront)
    if words.isEmpty {
      return stood.isEmpty ? "\(named(field)) is empty now." : "\(named(field)) reads as one line break, which an editor also says of nothing: look at a picture where it matters."
    }
    try selectAll(field, at: place)
  }
  let before = shown(stood).isEmpty ? "" : stood
  let units = Array(before.utf16)
  var range = selection(field) ?? CFRange(location: units.count, length: 0)
  if whole { range = CFRange(location: 0, length: units.count) }
  let start = min(max(0, range.location), units.count)
  let end = min(units.count, start + max(0, range.length))
  let expected = String(decoding: units[..<start], as: UTF16.self) + words + String(decoding: units[end...], as: UTF16.self)
  for way in ways {
    switch way {
    case .set:
      guard settable(field, "AXSelectedText") else { continue }
      try puts(field, "AXSelectedText", words as CFString) { try place.still() }
    case .keys:
      try toKeys()
      if whole, !app.chromium, !inFront { try hit(try key("a"), .maskCommand, nil, for: 0.02, at: place) }
      // In a chat Return sends, so a line inside the words is a line, not the end of them.
      try typeKeys(words, at: place, newline: role == "AXTextArea" && inPage(field) ? .maskShift : [])
    }
    // A page may write the words a moment later: what counts is what stands there once it is still.
    var last = ""
    var still = 0
    for _ in 0..<30 {
      rest(0.05)
      let now = stands(field)
      let reads = "\(named(field)) now reads: \"\(clip(plain(now.all)))\""
      // The same words over the same: the value never changes, but nothing is selected any more.
      if range.length > 0, now.all == stood, plain(expected) == plain(stood), selection(field)?.length == 0 { return reads }
      if now.all != stood {
        if app.chromium && now.all.utf16.count >= chromeTells {
          // What stands behind those is not told, so they alone never say that all of it is there.
          if still >= 2 && plain(expected).hasPrefix(plain(now.all)) {
            return "\(named(field)) reads as given for its first \(chromeTells) characters. \(app.name) tells no more of a field, so read the end in a picture."
          }
          still = now.all == last ? still + 1 : 0
          last = now.all
          continue
        }
        let found = [reading(now.all, expected), reading(now.own, expected)]
        if found.contains(.same) { return reads }
        if still >= 2 && found.contains(.spread) {
          return reads + " It reads with more line breaks than given: where they matter, look at a picture."
        }
      }
      still = now.all == last ? still + 1 : 0
      last = now.all
      if still >= 12 && now.all != stood { break }
    }
    // Something came of it: another try would write it twice.
    if text(field, "AXValue") ?? "" != stood { break }
  }
  let now = text(field, "AXValue") ?? ""
  if tab && now == stood { throw fail(noTab) }
  throw fail(
    now == stood
      ? "The keys were sent, and \(named(field)) still reads \"\(clip(now))\": whether they did anything cannot be read here. Look at a picture before you type again."
      : reading(now, expected) == .joined
      ? "\(named(field)) has the words with fewer line breaks than given: it now reads \"\(clip(now))\". Look at a picture before you go on."
      : "Not what was typed: \(named(field)) now reads \"\(clip(now))\", expected \"\(clip(expected))\".")
}

/// Takes out all that is selected, which is all of it, and says what the field then reads: nothing, or one
/// line break.
func empty(_ field: AXUIElement, at place: Place, front: Bool) throws -> String {
  let app = place.app
  if !app.chromium && !front && settable(field, "AXSelectedText") {
    try puts(field, "AXSelectedText", "" as CFString) { try place.still() }
    rest(0.1)
    if let now = text(field, "AXValue"), now.isEmpty { return now }
  }
  if !app.chromium && !front {
    try takeFront(app)
    place.inFront = true
    try hit(try key("a"), .maskCommand, nil, for: 0.02, at: place)
  }
  try hit(51, [], [8], for: 0.004, at: place)
  var last: String?
  for _ in 0..<20 {
    rest(0.05)
    let now = text(field, "AXValue") ?? ""
    if now.isEmpty || (shown(now).isEmpty && now == last) { return now }
    last = now
  }
  throw fail("\(named(field)) could not be emptied, so nothing was typed: it reads \"\(clip(last ?? ""))\". Look at a picture.")
}

/// Chrome tells and marks the first characters of a field, up to this many, and no more.
let chromeTells = 10000

func selectAll(_ field: AXUIElement, at place: Place) throws {
  let app = place.app
  let length = (text(field, "AXValue") ?? "").utf16.count
  if app.chromium && length >= chromeTells {
    // Its keys with a modifier need the app in front.
    try takeFront(app)
    try hit(try key("a"), .maskCommand, nil, for: 0.02, at: place)
    rest(0.1)
    return
  }
  var whole = CFRange(location: 0, length: length)
  if let range = AXValueCreate(.cfRange, &whole) {
    try puts(field, "AXSelectedTextRange", range, changes: false) { try place.still() }
    rest(0.05)
  }
}
func key(_ character: Character) throws -> CGKeyCode {
  guard let found = layout()[character] else { throw fail("This Mac's keyboard has no key \(character).") }
  return found.code
}

/// Gives the field the focus, and is sure of it.
func focus(_ field: AXUIElement, in app: App) throws {
  func has() -> Bool {
    guard let now = app.focused() else { return false }
    if CFEqual(now, field) { return true }
    var up: AXUIElement? = now
    for _ in 0..<6 {
      up = up.flatMap { child($0, "AXParent") }
      if let up, CFEqual(up, field) { return true }
    }
    return false
  }
  if has() { return }
  try does(field, "AXScrollToVisible", changes: false)
  try puts(field, "AXFocused", kCFBooleanTrue, changes: false)
  for _ in 0..<15 {
    rest(0.03)
    if has() { return }
  }
  try point(frame(field), app, clicks: 1, right: false, raising: child(field, "AXWindow"))
  for _ in 0..<15 {
    rest(0.03)
    if has() { return }
  }
  throw fail("\(named(field)) did not take the focus, so nothing was typed.")
}

// MARK: Pressing

func screens() -> [CGRect] {
  var count: UInt32 = 0
  var ids = [CGDirectDisplayID](repeating: 0, count: 16)
  CGGetActiveDisplayList(16, &ids, &count)
  return ids.prefix(Int(count)).map { CGDisplayBounds($0) }
}

/// Clicks the middle of a place on the screen with the pointer, and puts the pointer back.
func point(_ place: CGRect?, _ app: App, clicks: Int, right: Bool, raising: AXUIElement?, window: Int? = nil) throws {
  guard let place else { throw fail("It has no place on the screen, so it was not pressed.") }
  let at = CGPoint(x: place.midX, y: place.midY)
  guard screens().contains(where: { $0.contains(at) }) else {
    throw fail("It lies off the person's screen (at \(Int(at.x)), \(Int(at.y))): the window stands partly outside. Nothing was pressed. Scroll it into view, or ask the person to move the window.")
  }
  try takeFront(app, raising: raising)
  let was = CGEvent(source: nil)?.location
  let (down, up, button): (CGEventType, CGEventType, CGMouseButton) =
    right ? (.rightMouseDown, .rightMouseUp, .right) : (.leftMouseDown, .leftMouseUp, .left)
  func mouse(_ type: CGEventType, _ click: Int) -> CGEvent {
    let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: button)!
    event.setIntegerValueField(.mouseEventClickState, value: Int64(click))
    return event
  }
  try mine { post(mouse(.mouseMoved, 0), to: nil) }
  defer { if let was { CGWarpMouseCursorPosition(was) } }
  rest(0.03)
  for click in 1...clicks {
    // The first of two may open something else at that place, so each looks again.
    try send(mouse(down, click), to: nil) { try app.under(at, window: window) }
    held.append(Held(up: mouse(up, click), pid: nil))
    rest(0.05)
    letGo()
    rest(0.05)
  }
}

/// One element by the words on it: the only one that says them, or none.
func called(_ words: String, in app: App) throws -> AXUIElement {
  let low = plain(words).lowercased()
  var exact: [Node] = []
  var part: [Node] = []
  _ = walk(try app.window()) { node, _, _ in
    guard operated.contains(node.role) || ["AXRow", "AXCell"].contains(node.role)
      || (node.role == "AXGroup" && !node.title.isEmpty && actions(node.element).contains("AXPress"))
    else { return true }
    let name = plain(node.title.isEmpty ? node.placeholder.isEmpty ? node.value : node.placeholder : node.title).lowercased()
    if name == low { exact.append(node) } else if name.contains(low) { part.append(node) }
    return true
  }
  let found = exact.isEmpty ? part : exact
  if found.count == 1 { return found[0].element }
  if found.isEmpty { throw fail("Nothing in \(app.name)'s window that can be pressed says \"\(clip(words, 60))\". Take a snapshot -i.") }
  throw fail("\(found.count) things there say \"\(clip(words, 60))\", so nothing was done. Name one:\n" + found.prefix(12).map { line($0, app) }.joined(separator: "\n"))
}

func press(_ element: AXUIElement, in app: App, clicks: Int, right: Bool) throws -> String {
  guard let before = node(element) else { throw fail("It is gone from the window. Take a new snapshot -i.") }
  guard before.enabled else { throw fail("\(named(element)) is disabled there now, so it was not pressed.") }
  let can = actions(element)
  if clicks == 1 && !right && fields.contains(before.role) {
    try focus(element, in: app)
    return "The focus is in \(named(element))."
  }
  try does(element, "AXScrollToVisible", changes: false)
  if right && can.contains("AXShowMenu") {
    try does(element, "AXShowMenu")
    return "Opened the menu of \(named(element))."
  }
  var pressed = false
  if clicks == 1 && !right && can.contains("AXPress") {
    let answer = try does(element, "AXPress")
    // One that opens a menu or a question answers only when that closes.
    pressed = answer == .success || answer == .cannotComplete
  }
  if !pressed {
    rest(0.05)
    try point(frame(element), app, clicks: clicks, right: right, raising: child(element, "AXWindow"))
  }
  rest(0.1)
  let states: Set<String> = ["AXCheckBox", "AXRadioButton", "AXSwitch", "AXToggle"]
  let name = before.title.isEmpty ? "the \(roles[before.role] ?? "element")" : "\(roles[before.role] ?? "element") \"\(clip(before.title, 60))\""
  guard states.contains(before.role), let after = node(element) else { return "Pressed \(name)." }
  return after.value == before.value
    ? "Pressed \(name). It still stands at \(state(after))."
    : "Pressed \(name). It is \(state(after)) now."
}
func state(_ node: Node) -> String { node.value == "1" ? "on" : node.value == "0" ? "off" : node.value }

func close(_ one: CGRect, _ other: CGRect) -> Bool {
  abs(one.minX - other.minX) < 2 && abs(one.minY - other.minY) < 2 && abs(one.width - other.width) < 2
}

/// A press at a point of a window: into what stands there where it takes one, else with the pointer.
func press(at: CGPoint, window: Int?, size: CGSize?, in app: App, clicks: Int, right: Bool) throws -> String {
  let windows = app.placed()
  guard let window = window == nil ? windows.first : windows.first(where: { $0.number == window }) else {
    throw fail("That window is closed or out of sight there now, so nothing was pressed. Take a new screenshot.")
  }
  if let size, abs(size.width - window.bounds.width) > 1 || abs(size.height - window.bounds.height) > 1 {
    throw fail("The window has another size than in the picture, so nothing was pressed. Take a new screenshot.")
  }
  guard CGRect(origin: .zero, size: window.bounds.size).contains(at) else {
    throw fail("\(Int(at.x)), \(Int(at.y)) lies outside the window, which is \(Int(window.bounds.width)) by \(Int(window.bounds.height)). Nothing was pressed.")
  }
  let place = CGPoint(x: window.bounds.minX + at.x, y: window.bounds.minY + at.y)
  // The window of the picture, which need not be the one in front of the app's others.
  let pictured = app.windows().first { frame($0).map { close($0, window.bounds) } ?? false }
  if clicks == 1 && !right {
    var found: AXUIElement?
    // A browser answers the first question about a place with what it last knew.
    for _ in 0..<(app.chromium ? 2 : 1) {
      AXUIElementCopyElementAtPosition(app.element, Float(place.x), Float(place.y), &found)
      rest(app.chromium ? 0.08 : 0)
    }
    // Of the app's windows macOS answers for the topmost there, which may lie over the pictured one.
    if let found, let pictured, let its = child(found, "AXWindow"), CFEqual(its, pictured),
      let node = node(found), operated.contains(node.role), node.frame?.contains(place) == true {
      return try press(found, in: app, clicks: 1, right: false)
    }
  }
  try point(CGRect(origin: place, size: .zero), app, clicks: clicks, right: right, raising: pictured, window: window.number)
  return "Clicked at \(Int(at.x)), \(Int(at.y)). What it did is not readable here: look at a picture."
}

// MARK: Looking

/// Goes through the window in reading order; what it calls says whether to go inside.
@discardableResult
func walk(_ root: AXUIElement, until: Date = Date().addingTimeInterval(12), _ visit: (Node, Int, AXUIElement) -> Bool) -> Bool {
  func go(_ element: AXUIElement, _ depth: Int) -> Bool {
    if Date() > until || depth > 120 { return false }
    guard let node = node(element) else { return true }
    guard visit(node, depth, element) else { return true }
    for one in node.children where !go(one, depth + 1) { return false }
    return true
  }
  return go(root, 0)
}

func line(_ node: Node, _ app: App, _ window: CGRect? = nil) -> String {
  var words = "@e\(app.ref(node.element)) \(node.secure ? "password field" : roles[node.role] ?? "element")"
  if !node.title.isEmpty { words += " \"\(clip(node.title, 120))\"" } else if !node.placeholder.isEmpty { words += " (hint \"\(clip(node.placeholder, 80))\")" }
  switch node.role {
  case "AXCheckBox", "AXRadioButton", "AXSwitch", "AXToggle": words += " \(state(node))"
  default:
    if !node.secure && !node.value.isEmpty && node.value != node.title {
      words += "\(node.title.isEmpty && !fields.contains(node.role) ? "" : " =") \"\(clip(node.value, 160))\""
    }
  }
  if node.focused { words += " [focused]" }
  if node.selected { words += " [selected]" }
  if !node.enabled { words += " [disabled]" }
  if let window, let place = node.frame, !place.intersects(window) || place.height < 1 || place.width < 1 { words += " [out of view]" }
  return words
}

func snapshot(_ app: App, operatedOnly: Bool) throws -> String {
  let window = try app.window()
  // A browser builds what it says of a page only once somebody asks.
  for _ in 0..<(app.chromium ? 10 : 0) {
    var page = false
    var inside = false
    walk(window) { node, _, _ in
      if node.role == "AXWebArea" {
        page = true
        inside = inside || !node.children.isEmpty
      }
      return !inside
    }
    if !page || inside { break }
    rest(0.2)
  }
  let bounds = frame(window)
  let limit = operatedOnly ? 400 : 700
  var lines: [String] = []
  var more = 0
  let whole = walk(window) { node, _, element in
    if node.role == "AXWindow" { return true }
    let acts = operated.contains(node.role)
      || (["AXGroup", "AXCell", "AXRow", "AXImage"].contains(node.role) && !node.title.isEmpty && actions(element).contains("AXPress"))
    let says = spoken.contains(node.role) && !(node.title + node.value).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    if acts || (says && !operatedOnly) || node.role == "AXWebArea" || node.role == "AXSheet" {
      if lines.count < limit { lines.append(line(node, app, bounds)) } else { more += 1 }
    }
    // What a button or a link holds inside only says its name again.
    return !fields.contains(node.role) && !["AXButton", "AXLink", "AXStaticText", "AXHeading"].contains(node.role)
      || (node.role == "AXLink" && node.title.isEmpty)
  }
  let others = app.windows().count - 1
  var head = "\(app.name), window \"\(clip(text(window, "AXTitle") ?? "", 100))\""
  if others > 0 { head += ", \(others) more (windows)" }
  if lines.isEmpty { lines.append(operatedOnly ? "Nothing in it can be operated by name. Look at a picture (screenshot) and press at x y in it." : "It says nothing by name. Look at a picture (screenshot).") }
  if more > 0 { lines.append("… and \(more) more. Scroll, or read one with read @e…") }
  if !whole { lines.append("… it is too big to read whole in time.") }
  return ([head] + lines).joined(separator: "\n")
}

func says(_ words: String, in app: App) -> Bool {
  guard let window = try? app.window() else { return false }
  let low = plain(words).lowercased()
  var found = false
  walk(window) { node, _, _ in
    if !node.secure && plain(node.title + "\n" + node.value).lowercased().contains(low) { found = true }
    return !found
  }
  return found
}

/// Scrolls by so many windows' heights, down or up, and says whether anything moved.
func scroll(_ app: App, by screens: Double, over element: AXUIElement?) throws -> String {
  let window = try app.window()
  guard let bounds = element.flatMap(frame) ?? frame(window) else { throw fail("The window has no place on the screen.") }
  func marks() -> [(AXUIElement, CGRect)] {
    var found: [(AXUIElement, CGRect)] = []
    walk(window, until: Date().addingTimeInterval(2)) { node, _, one in
      if spoken.contains(node.role) || operated.contains(node.role), let place = node.frame { found.append((one, place)) }
      return found.count < 3000
    }
    return found
  }
  let before = marks()
  func moved() -> Bool {
    let now = marks()
    return now.count != before.count || zip(now, before).contains { $0.1.origin != $1.1.origin }
  }
  // Something further along is asked to come into view, which needs neither the front nor the pointer.
  let far = abs(screens) * bounds.height * 0.8
  let along = before.compactMap { one, place -> (AXUIElement, CGFloat)? in
    let by = screens > 0 ? place.maxY - bounds.maxY : bounds.minY - place.minY
    return by > 0 && place.width > 0 ? (one, by) : nil
  }
  let next = along.filter { $0.1 <= far }.max { $0.1 < $1.1 } ?? along.min { $0.1 < $1.1 }
  if let next, try does(next.0, "AXScrollToVisible") == .success {
    rest(0.3)
    if moved() { return "Scrolled." }
  }
  try takeFront(app)
  let was = CGEvent(source: nil)?.location
  let middle = CGPoint(x: bounds.midX, y: bounds.midY)
  try mine { _ = CGWarpMouseCursorPosition(middle) }
  defer { if let was { CGWarpMouseCursorPosition(was) } }
  for _ in 0..<max(1, Int(far / 60)) {
    let event = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: screens > 0 ? -60 : 60, wheel2: 0, wheel3: 0)!
    event.location = middle
    try send(event, to: nil) { try app.under(middle, window: nil) }
    rest(0.008)
  }
  rest(0.4)
  return moved() ? "Scrolled." : "Nothing readable moved: it is at its end, or this place does not scroll. Look at a picture."
}

// MARK: One step

/// Waits until an app just opened stands there with a window, and says which.
func ready(_ wanted: String, page: Bool) -> String {
  let until = Date().addingTimeInterval(10)
  while true {
    if page { try? app(wanted).stay(in: nil) }
    if let app = try? app(wanted), app.running.isFinishedLaunching, let window = try? app.window() {
      return "\(app.name) is open, window \"\(clip(text(window, "AXTitle") ?? "", 100))\"."
    }
    if Date() > until { return "\(wanted) is open. It shows no window yet." }
    rest(0.1)
  }
}

func number(_ from: [String: Any], _ name: String) -> Double? { (from[name] as? NSNumber)?.doubleValue }

func step(_ asked: [String: Any]) throws -> [String: Any] {
  let verb = asked["do"] as? String ?? ""
  let words = asked["text"] as? String ?? ""
  if verb == "back" {
    giveBack()
    return ["said": ""]
  }
  // A page is opened by the connector, which asks right before it does.
  if verb == "may" {
    try mine {}
    return ["said": ""]
  }
  if verb == "apps" {
    let lines = apps().filter { $0.activationPolicy == .regular }
      .map { "\($0.localizedName ?? "?")  \($0.bundleIdentifier ?? $0.bundleURL?.path ?? "")" }.sorted()
    return ["said": lines.joined(separator: "\n")]
  }
  if verb == "ready" { return ["said": ready(asked["app"] as? String ?? "", page: flagged(asked, "page"))] }
  let app = try app(asked["app"] as? String ?? "")
  func target() throws -> AXUIElement? {
    if let ref = number(asked, "ref") { return try app.at(Int(ref)) }
    if let label = asked["label"] as? String { return try called(label, in: app) }
    return nil
  }
  if ["press", "type", "fill", "key", "scroll"].contains(verb) {
    try app.comeBack()
    if ["type", "key"].contains(verb), !pressedByPerson { try app.left[by]?.still(midText: false) }
  }
  defer { if ["window", "press", "type", "fill", "key"].contains(verb) { app.left[by] = Place(app) } }
  switch verb {
  case "snapshot": return ["said": try snapshot(app, operatedOnly: flagged(asked, "only"))]
  case "read":
    let wanted = try target()
    if wanted == nil && app.focusIsAnothers { throw fail("Another conversation of yours used this app since, so the focus is its own. Name what to read: read @e3.") }
    guard let element = wanted ?? app.focused(), let node = node(element) else { throw fail("Nothing has the focus there. Name one: read @e3.") }
    if node.secure { return ["said": "A password field: what stands there cannot be read."] }
    let said = node.value.isEmpty ? node.title : node.value
    return ["said": said.isEmpty ? "\(named(element)) is empty." : String(said.prefix(20_000))]
  case "windows":
    let front = try app.window()
    let screens = screens()
    let lines = app.windows().enumerated().map { index, one -> String in
      let place = frame(one) ?? .zero
      let seen = screens.contains { $0.contains(place) }
      return "\(index + 1)  \"\(clip(text(one, "AXTitle") ?? "", 100))\"  \(Int(place.width))x\(Int(place.height))\(seen ? "" : "  partly off the screen")\(CFEqual(one, front) ? "  [this one]" : "")"
    }
    return ["said": lines.joined(separator: "\n")]
  case "window":
    let all = app.windows()
    let low = words.lowercased()
    let found = Int(words).flatMap { (1...max(1, all.count)).contains($0) && !all.isEmpty ? all[$0 - 1] : nil }
      ?? all.first { (text($0, "AXTitle") ?? "").lowercased().contains(low) }
    guard let found else { throw fail("\(app.name) has no window \"\(clip(words, 60))\". List them: windows.") }
    try raise(found)
    app.stay(in: found)
    return ["said": "Now in the window \"\(clip(text(found, "AXTitle") ?? "", 100))\"."]
  case "place":
    // The window a picture is to be of: the one the steps are about, by its place among those on screen.
    let windows = app.placed()
    let place = (try? app.window()).flatMap(frame)
    let found = windows.first { one in place.map { close($0, one.bounds) } ?? false } ?? windows.first
    guard let found else { throw fail("\(app.name) has no window open.") }
    return ["said": "", "window": found.number, "width": found.bounds.width, "height": found.bounds.height]
  case "wait":
    guard says(words, in: app) else { throw fail("\"\(clip(words, 60))\" did not appear in time.") }
    return ["said": "\"\(clip(words, 60))\" is there."]
  case "press":
    let clicks = Int(number(asked, "clicks") ?? 1)
    let right = flagged(asked, "right")
    if let x = number(asked, "x"), let y = number(asked, "y") {
      return ["said": try press(at: CGPoint(x: x, y: y), window: number(asked, "window").map { Int($0) }, size: number(asked, "width").flatMap { w in number(asked, "height").map { CGSize(width: w, height: $0) } }, in: app, clicks: clicks, right: right)]
    }
    guard let element = try target() else { throw fail("press takes @e3, \"the words on it\" or x y.") }
    return ["said": try press(element, in: app, clicks: clicks, right: right)]
  case "type":
    if let window = number(asked, "window"), !app.placed().contains(where: { $0.number == Int(window) }) {
      throw fail("That window is closed or out of sight there now, so nothing was typed.")
    }
    return ["said": try write(words, over: false, in: app)]
  case "fill":
    guard let field = try target() else { throw fail("fill takes @e3 or \"the field's name\", then the text.") }
    try focus(field, in: app)
    return ["said": try write(words, over: true, in: app)]
  case "key":
    var flags = CGEventFlags(rawValue: UInt64(number(asked, "flags") ?? 0))
    let code: CGKeyCode
    var says: String?
    if let named = number(asked, "code") {
      code = CGKeyCode(named)
    } else {
      let found = layout()[Character(words)]
      code = found?.code ?? CGKeyCode(number(asked, "us") ?? 10)
      if found?.shift == true { flags.insert(.maskShift) }
      if flags.intersection([.maskCommand, .maskControl]).isEmpty { says = flags.contains(.maskShift) && found?.shift != true ? words.uppercased() : words }
    }
    // An app that is not in front leaves its menus' shortcuts alone, and a native one every key.
    let place = Place(app)
    if !app.chromium || !flags.intersection([.maskCommand, .maskControl, .maskAlternate]).isEmpty {
      try takeFront(app)
      place.inFront = true
    }
    try hit(code, flags, says.map { Array($0.utf16) }, for: number(asked, "seconds") ?? 0.03, at: place)
    rest(0.1)
    return ["said": "Pressed \(asked["name"] as? String ?? words)."]
  case "scroll":
    let element = try target()
    if let element, asked["by"] == nil {
      try does(element, "AXScrollToVisible")
      rest(0.2)
      return ["said": "\(named(element)) is in view."]
    }
    return ["said": try scroll(app, by: number(asked, "by") ?? 1, over: element)]
  default: throw fail("Unknown step \(verb).")
  }
}
func flagged(_ from: [String: Any], _ name: String) -> Bool { (from[name] as? Bool) ?? false }

// MARK: The program

signal(SIGPIPE, SIG_IGN)
for one in [SIGTERM, SIGINT, SIGHUP] { signal(one) { _ in ending = 1 } }
// macOS talks to a tool about apps and the screen only once it has met AppKit.
NSApplication.shared.setActivationPolicy(.prohibited)
// No app that stands still holds up the person's end for longer than this.
AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 3)

func answer(_ line: Data) {
  guard let asked = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { return }
  var said: [String: Any]
  (did, sent, written) = (false, false, nil)
  pressedByPerson = flagged(asked, "now")
  by = asked["who"] as? String ?? ""
  began = Int(number(asked, "ends") ?? 0)
  do {
    said = try step(asked)
    said["code"] = 0
  } catch let failure as Failure {
    var words = [failure.words]
    if failure.midway {
      if !did, !sent { words.append("Nothing was done.") } else if let written {
        words.append("Stopped after \(written.count) of \(written.of) characters: look at what stands there first.")
      } else { words.append("It stopped part way: look first.") }
    }
    if !failure.next.isEmpty { words.append(failure.next) }
    said = ["code": failure.code, "said": words.joined(separator: " ")]
    if failure.withheld { said["withheld"] = true }
    if failure.waits { said["waits"] = true }
  } catch {
    said = ["code": 1, "said": error.localizedDescription]
  }
  said["id"] = asked["id"] ?? 0
  if did || sent { said["sent"] = true }
  tell(said)
}
let mouth = NSLock()
func tell(_ said: [String: Any]) {
  guard var data = try? JSONSerialization.data(withJSONObject: said) else { return }
  data.append(0x0a)
  mouth.lock()
  defer { mouth.unlock() }
  FileHandle.standardOutput.write(data)
}

/// What the person said, taken the moment it comes: once it is answered, nothing goes by what held before.
func take(_ said: [String: Any]) {
  table.lock()
  yeses = (said["yes"] as? [[String: Any]] ?? []).map {
    Yes(who: $0["who"] as? String, until: Date().addingTimeInterval((number($0, "ms") ?? 0) / 1000))
  }
  ended = (said["ended"] as? [String: Any] ?? [:]).compactMapValues { ($0 as? NSNumber)?.intValue }
  if let first = number(said, "first") { firstRef = Int(first) }
  table.unlock()
  tell(["heard": number(said, "n") ?? 0])
}

Thread.detachNewThread {
  while let line = readLine(strippingNewline: true) {
    let data = Data(line.utf8)
    if let said = try? JSONSerialization.jsonObject(with: data) as? [String: Any], said["yes"] != nil {
      take(said)
    } else {
      DispatchQueue.main.async { answer(data) }
    }
  }
  ending = 1
}
while true { rest(3600) }
