// The smooth live window of one app on this Mac, for Zerops Mate.
//
// window-stream <app: bundle id, name or .app path> [frames per second] [longest side in pixels]
//
// Writes to stdout, for each message, a JSON header line and then the bytes it announces. A frame
// only when the window's picture changed, with the window's number in its `bounds`; a state when the
// app or its window is missing; a tick after a second of silence. Exits 77 when macOS refuses the
// capture, 76 when the person pressed the Mac's own Stop Sharing.
import AppKit
import CoreImage
import CoreMedia
import Foundation
@preconcurrency import ScreenCaptureKit

let noCaptureExit: Int32 = 77
let unsharedExit: Int32 = 76
let arguments = CommandLine.arguments
guard arguments.count >= 2, !arguments[1].isEmpty else {
  FileHandle.standardError.write(Data("usage: window-stream <app> [fps] [max side]\n".utf8))
  exit(64)
}
let wanted = arguments[1]
let fps = min(15, max(0.2, Double(arguments.count > 2 ? arguments[2] : "") ?? 10))
let maxSide = max(64, Int(arguments.count > 3 ? arguments[3] : "") ?? 1600)

func log(_ text: String) {
  FileHandle.standardError.write(Data(("window-stream: " + text + "\n").utf8))
}

// One writer: frames come from the capture queue, states and ticks from the main one.
let output = DispatchQueue(label: "io.zerops.mate.window-stream.output")
var lastSentAt = Date()

func send(_ header: [String: Any], _ bytes: Data? = nil) {
  var fields = header
  if let bytes { fields["size"] = bytes.count }
  guard var data = try? JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys]) else { return }
  data.append(0x0a)
  if let bytes { data.append(bytes) }
  output.sync {
    FileHandle.standardOutput.write(data)
    lastSentAt = Date()
  }
}

struct Pick: Equatable {
  let id: CGWindowID
  let bounds: CGRect
}

func findApp() -> NSRunningApplication? {
  if let app = NSRunningApplication.runningApplications(withBundleIdentifier: wanted).first { return app }
  return NSWorkspace.shared.runningApplications.first { app in
    let name = app.localizedName ?? ""
    return name == wanted || name + ".app" == wanted || app.bundleURL?.path == wanted
  }
}

/// The window the view shows: the frontmost ordinary one (layer 0) the app has, on screen before
/// off it; tiny and invisible helper windows never count. The same rule as the program's pickWindow.
func resolve() -> (status: String?, pick: Pick?) {
  guard let app = findApp() else { return ("no-app", nil) }
  let all = (CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]]) ?? []
  // Only the list of what is on screen comes sorted front to back.
  let front = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]]) ?? []
  let info = front + all
  var usable: [(pick: Pick, onscreen: Bool)] = []
  for window in info {
    guard (window[kCGWindowOwnerPID as String] as? Int).map({ pid_t($0) }) == app.processIdentifier,
      (window[kCGWindowLayer as String] as? Int) == 0,
      let number = window[kCGWindowNumber as String] as? Int,
      let rawBounds = window[kCGWindowBounds as String] as? NSDictionary,
      let bounds = CGRect(dictionaryRepresentation: rawBounds),
      bounds.width > 40, bounds.height > 40
    else { continue }
    if let alpha = window[kCGWindowAlpha as String] as? Double, alpha <= 0 { continue }
    let onscreen = (window[kCGWindowIsOnscreen as String] as? Bool) ?? false
    usable.append((Pick(id: CGWindowID(number), bounds: bounds), onscreen))
  }
  // A bar the app floats over the screen ("sharing your screen") is no window to work in.
  let whole = usable.filter { $0.pick.bounds.width >= 160 && $0.pick.bounds.height >= 100 }
  let among = whole.isEmpty ? usable : whole
  let pick = among.first(where: { $0.onscreen })?.pick ?? among.first?.pick
  return pick == nil ? ("no-window", nil) : (nil, pick)
}

func isError(_ error: Error, _ code: SCStreamError.Code) -> Bool {
  let error = error as NSError
  return error.domain == SCStreamErrorDomain && error.code == code.rawValue
}

/// Ends at once when the person pressed Stop Sharing, from whichever thread hears it: the main one may
/// stand in a write nobody reads.
func endIfUnshared(_ error: Error) {
  if isError(error, .userStopped) { _exit(unsharedExit) }
}

final class Viewer: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
  private let frames = DispatchQueue(label: "io.zerops.mate.window-stream.frames")
  private let images = CIContext()
  private let lock = NSLock()
  /// The stream whose frames count, and what they show; a late one of the stream before is dropped.
  private var shown: SCStream?
  private var streamed: Pick?
  private var lastFrame: (jpeg: Data, width: Int, height: Int)?
  // Main queue only.
  private var stream: SCStream?
  private var current: Pick?
  private var generation = 0
  private var lastStatus: String?
  private var failures = 0

  /// The pixel size a window of this many points streams at: the screen's scale, longest side capped.
  private func configuration(for size: CGSize) -> SCStreamConfiguration {
    let scale = NSScreen.screens.map { $0.backingScaleFactor }.max() ?? 2
    var width = size.width * scale
    var height = size.height * scale
    let longest = max(width, height)
    if longest > CGFloat(maxSide) {
      width = width * CGFloat(maxSide) / longest
      height = height * CGFloat(maxSide) / longest
    }
    let configuration = SCStreamConfiguration()
    configuration.width = max(2, Int(width.rounded()))
    configuration.height = max(2, Int(height.rounded()))
    configuration.minimumFrameInterval = CMTime(seconds: 1 / fps, preferredTimescale: 600)
    configuration.showsCursor = false
    configuration.queueDepth = 3
    configuration.pixelFormat = kCVPixelFormatType_32BGRA
    return configuration
  }

  private func setStreamed(_ pick: Pick) {
    lock.lock()
    streamed = pick
    lock.unlock()
  }

  private func stop() {
    generation += 1
    current = nil
    lock.lock()
    lastFrame = nil
    shown = nil
    streamed = nil
    lock.unlock()
    guard let stream else { return }
    self.stream = nil
    stream.stopCapture { _ in }
  }

  /// Follows the app: a missing app or window is said once, another frontmost window is streamed
  /// instead, a moved window carries its new place, a resized one is streamed at its new size.
  func follow() {
    let resolved = resolve()
    guard let pick = resolved.pick else {
      stop()
      if let status = resolved.status, status != lastStatus {
        lastStatus = status
        send(["type": "state", "status": status])
      }
      return
    }
    lastStatus = nil
    guard let current, current.id == pick.id else {
      stop()
      start(pick)
      return
    }
    if current.bounds == pick.bounds { return }
    self.current = pick
    setStreamed(pick)
    if current.bounds.size != pick.bounds.size, let stream {
      stream.updateConfiguration(configuration(for: pick.bounds.size)) { _ in }
    } else {
      resendLast(as: pick)
    }
  }

  private func start(_ pick: Pick) {
    current = pick
    setStreamed(pick)
    let started = generation
    Task {
      do {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
        guard let window = content.windows.first(where: { $0.windowID == pick.id }) else {
          let missing = NSError(
            domain: "window-stream", code: 1,
            userInfo: [NSLocalizedDescriptionKey: "window \(pick.id) is not one ScreenCaptureKit shares"])
          DispatchQueue.main.async { self.failed(missing, generation: started) }
          return
        }
        let stream = SCStream(
          filter: SCContentFilter(desktopIndependentWindow: window),
          configuration: self.configuration(for: pick.bounds.size),
          delegate: self)
        try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: self.frames)
        // Another window came to the front meanwhile: this stream shows none of its frames.
        let counts = await MainActor.run {
          guard self.generation == started else { return false }
          self.lock.withLock { self.shown = stream }
          return true
        }
        guard counts else { return }
        try await stream.startCapture()
        DispatchQueue.main.async {
          if self.generation == started {
            self.stream = stream
            self.failures = 0
            // Resized while it started: stream it at its size now.
            if let size = self.current?.bounds.size, size != pick.bounds.size {
              stream.updateConfiguration(self.configuration(for: size)) { _ in }
            }
          } else {
            stream.stopCapture { _ in }
          }
        }
      } catch {
        endIfUnshared(error)
        DispatchQueue.main.async { self.failed(error, generation: started) }
      }
    }
  }

  private func failed(_ error: Error, generation started: Int) {
    if isError(error, .userDeclined) {
      log("macOS refused the capture: \(error.localizedDescription)")
      exit(noCaptureExit)
    }
    guard generation == started else { return }
    log("capture stopped: \(error.localizedDescription)")
    failures += 1
    if failures >= 5 { exit(1) }
    stop()
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    endIfUnshared(error)
    DispatchQueue.main.async {
      guard stream === self.stream else { return }
      self.failed(error, generation: self.generation)
    }
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, buffer.isValid, let pixels = buffer.imageBuffer else { return }
    // ScreenCaptureKit marks a frame whose picture did not change as idle: nothing to send.
    if let attachments = CMSampleBufferGetSampleAttachmentsArray(buffer, createIfNecessary: false)
      as? [[SCStreamFrameInfo: Any]],
      let raw = attachments.first?[.status] as? Int,
      let status = SCFrameStatus(rawValue: raw), status != .complete, status != .started
    {
      return
    }
    guard
      let jpeg = images.jpegRepresentation(
        of: CIImage(cvPixelBuffer: pixels),
        colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
        options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.7])
    else { return }
    let width = CVPixelBufferGetWidth(pixels)
    let height = CVPixelBufferGetHeight(pixels)
    lock.lock()
    guard stream === shown, let pick = streamed else {
      lock.unlock()
      return
    }
    let same = lastFrame?.jpeg == jpeg
    lastFrame = (jpeg, width, height)
    lock.unlock()
    if !same { sendFrame(jpeg, width: width, height: height, of: pick) }
  }

  private func sendFrame(_ jpeg: Data, width: Int, height: Int, of pick: Pick) {
    let bounds = pick.bounds
    send(
      [
        "type": "frame", "mimeType": "image/jpeg", "width": width, "height": height,
        "bounds": [
          "x": bounds.minX, "y": bounds.minY, "width": bounds.width, "height": bounds.height,
          "window": pick.id,
        ],
      ], jpeg)
  }

  /// A window that moved shows the same picture somewhere else: the last frame again, at its new place.
  private func resendLast(as pick: Pick) {
    lock.lock()
    let last = lastFrame
    lock.unlock()
    if let last { sendFrame(last.jpeg, width: last.width, height: last.height, of: pick) }
  }
}

// A command-line tool has to connect to the window server itself, or ScreenCaptureKit stops it
// with CGS_REQUIRE_INIT.
_ = NSApplication.shared
let viewer = Viewer()
viewer.follow()
Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in viewer.follow() }
Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { _ in
  let silent = output.sync { Date().timeIntervalSince(lastSentAt) }
  if silent >= 1 { send(["type": "tick"]) }
}
RunLoop.main.run()
