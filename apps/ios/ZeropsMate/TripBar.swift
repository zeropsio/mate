import UIKit

/// The way back while the window is on another site: GitHub has no button that leads to Mate.
final class TripBar: UIView {
  var back: () -> Void = {}
  private let host = UILabel()

  init() {
    super.init(frame: .zero)
    backgroundColor = .secondarySystemBackground
    isHidden = true
    var words = UIButton.Configuration.plain()
    words.title = "Back to Mate"
    words.image = UIImage(systemName: "chevron.backward")
    words.imagePadding = 4
    let button = UIButton(
      configuration: words, primaryAction: UIAction { [weak self] _ in self?.back() })
    host.font = .preferredFont(forTextStyle: .footnote)
    host.textColor = .secondaryLabel
    let row = UIStackView(arrangedSubviews: [button, UIView(), host])
    row.alignment = .center
    row.translatesAutoresizingMaskIntoConstraints = false
    addSubview(row)
    NSLayoutConstraint.activate([
      row.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor),
      row.bottomAnchor.constraint(equalTo: bottomAnchor),
      row.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor, constant: 4),
      row.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -16),
      row.heightAnchor.constraint(equalToConstant: 44),
    ])
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  func show(host name: String?) {
    host.text = name
    isHidden = name == nil
  }
}
