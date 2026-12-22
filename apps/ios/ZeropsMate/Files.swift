import UIKit
import WebKit

/// A file a page gives away: it is fetched, then iOS asks where it goes (Files, Photos, another app).
final class Files: NSObject, WKDownloadDelegate {
  private var under: [WKDownload: (place: URL, screen: UIViewController)] = [:]

  func take(_ download: WKDownload, over screen: UIViewController) {
    let place = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    under[download] = (place, screen)
    download.delegate = self
  }

  func download(
    _ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String
  ) async -> URL? {
    guard let folder = under[download]?.place else { return nil }
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let place = folder.appending(path: (suggestedFilename as NSString).lastPathComponent)
    under[download]?.place = place
    return place
  }

  func downloadDidFinish(_ download: WKDownload) {
    guard let (place, screen) = under.removeValue(forKey: download) else { return }
    let sheet = UIActivityViewController(activityItems: [place], applicationActivities: nil)
    sheet.completionWithItemsHandler = { _, _, _, _ in
      try? FileManager.default.removeItem(at: place.deletingLastPathComponent())
    }
    sheet.popoverPresentationController?.sourceView = screen.view
    screen.present(sheet, animated: true)
  }

  func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
    guard let screen = under.removeValue(forKey: download)?.screen else { return }
    let words = UIAlertController(
      title: "The file didn't download", message: error.localizedDescription,
      preferredStyle: .alert)
    words.addAction(UIAlertAction(title: "OK", style: .default))
    screen.present(words, animated: true)
  }
}
