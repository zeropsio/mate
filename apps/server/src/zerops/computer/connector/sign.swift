// The sign in the Mac's menu bar that a Mate can use this Mac, with Stop.
//
// Reads a line of JSON whenever its words change, writes what the pressed line `says`, and ends with
// the program that gives it words.
import AppKit

struct Press: Decodable {
  let label: String
  let says: String
}
struct Mate: Decodable {
  let title: String
  let line: String
  /// None from a program from before them, whose one line is all it says.
  let lines: [String]?
  /// It waits for the person's yes.
  let closed: Bool?
  let presses: [Press]
}
struct Shape: Decodable {
  let outlines: [[Double]]
}
struct Picture: Decodable {
  let width: Double
  let height: Double
  let shapes: [Shape]

  /// The bar gives it its colour, light, dark or pressed.
  func image(_ says: String) -> NSImage {
    let image = NSImage(size: NSSize(width: width, height: height), flipped: true) { _ in
      for shape in shapes {
        let path = NSBezierPath()
        path.windingRule = .evenOdd
        for outline in shape.outlines {
          let points = stride(from: 0, to: outline.count - 1, by: 2).map {
            NSPoint(x: outline[$0], y: outline[$0 + 1])
          }
          guard let first = points.first else { continue }
          path.move(to: first)
          for point in points.dropFirst() { path.line(to: point) }
          path.close()
        }
        path.fill()
      }
      return true
    }
    image.isTemplate = true
    image.accessibilityDescription = says
    return image
  }
}
struct Words: Decodable {
  let mates: [Mate]
  let opens: String
  let picture: Picture
}

final class Sign: NSObject, NSMenuDelegate {
  let menu = NSMenu()
  var item: NSStatusItem?
  var open = false
  var waiting: Words?
  var opens = ""

  override init() {
    super.init()
    menu.autoenablesItems = false
    menu.delegate = self
  }

  func add(_ title: String, _ does: Selector? = nil, _ what: String = "") {
    let line = NSMenuItem(title: title, action: does, keyEquivalent: "")
    line.target = self
    line.isEnabled = does != nil
    line.representedObject = what
    menu.addItem(line)
  }

  func show(_ words: Words) {
    // Words that change under an open menu would move what the person is about to press.
    if open { waiting = words; return }
    waiting = nil
    opens = words.opens
    menu.removeAllItems()
    for one in words.mates {
      add(one.title)
      for line in one.lines ?? [one.line] { add(line) }
      for press in one.presses { add(press.label, #selector(pressed), press.says) }
      menu.addItem(.separator())
    }
    add("Open Mate", #selector(openMate))
    if words.mates.isEmpty {
      if let item { NSStatusBar.system.removeStatusItem(item) }
      item = nil
    } else if item == nil {
      let made = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
      made.menu = menu
      item = made
    }
    let closed = words.mates.first { $0.closed == true }?.title
    let says = closed ?? "Zerops Mate Connector"
    item?.button?.image = words.picture.image(says)
    item?.button?.toolTip = says
  }

  func menuWillOpen(_ menu: NSMenu) { open = true }
  func menuDidClose(_ menu: NSMenu) {
    open = false
    // After the press itself, which goes by the words that were shown.
    DispatchQueue.main.async { if let words = self.waiting { self.show(words) } }
  }

  @objc func pressed(_ from: NSMenuItem) {
    guard let what = from.representedObject as? String else { return }
    FileHandle.standardOutput.write(Data((what + "\n").utf8))
  }
  @objc func openMate() {
    if let url = URL(string: opens) { NSWorkspace.shared.open(url) }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let sign = Sign()
Thread.detachNewThread {
  while let line = readLine() {
    guard let words = try? JSONDecoder().decode(Words.self, from: Data(line.utf8)) else { continue }
    DispatchQueue.main.async { sign.show(words) }
  }
  exit(0)
}
app.run()
