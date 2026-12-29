import UIKit
import Capacitor

/// Phone tab bar drawn by UIKit over the web view: the same Liquid Glass capsule as the system tab bar
/// of Kaolu Voice (iOS 26 and later). The web page keeps its own pill for older systems, Android and the
/// browser; here it only tells which entries to show, which one is selected and when the bar is covered.
@objc(KaonaTabBarPlugin)
public class KaonaTabBarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KaonaTabBarPlugin"
    public let jsName = "KaonaTabBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFiles", returnType: CAPPluginReturnPromise),
    ]

    private var bar: UIView?
    /// Tabs: the system tab bar itself (same glass, same sliding bubble as Kaolu Voice's SwiftUI tabs).
    /// The custom capsule above only carries the selection actions.
    private var systemBar: AnyObject?
    private var showsActions = false
    private var wantsVisible = false

    private static var supported: Bool {
        if #available(iOS 26.0, *) { return true }
        return false
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": KaonaTabBarPlugin.supported])
    }

    /// items: [{ id, title, symbol, disabled?, destructive? }], accent: "#rrggbb", actions: Bool.
    /// With actions, the entries are one-shot buttons (selection toolbar): a tap does not move the
    /// selected capsule.
    @objc func configure(_ call: CAPPluginCall) {
        guard KaonaTabBarPlugin.supported else {
            call.resolve(["available": false])
            return
        }
        let raw = call.getArray("items", JSObject.self) ?? []
        let items: [KaonaBarItem] = raw.compactMap { obj in
            guard let id = obj["id"] as? String else { return nil }
            return KaonaBarItem(
                id: id,
                title: obj["title"] as? String ?? id,
                symbol: obj["symbol"] as? String ?? "circle",
                disabled: obj["disabled"] as? Bool ?? false,
                destructive: obj["destructive"] as? Bool ?? false
            )
        }
        let actions = call.getBool("actions") ?? false
        let accent = UIColor(kaonaHex: call.getString("accent") ?? "") ?? UIColor.kaonaFilesAccent
        DispatchQueue.main.async { [weak self] in
            guard let self = self, #available(iOS 26.0, *) else { return }
            guard let host = self.bridge?.viewController?.view else {
                call.reject("No host view.")
                return
            }
            let view: KaonaGlassTabBar
            if let existing = self.bar as? KaonaGlassTabBar {
                view = existing
            } else {
                view = KaonaGlassTabBar()
                view.alpha = 0
                view.isHidden = true
                view.onSelect = { [weak self] id in
                    self?.notifyListeners("select", data: ["id": id])
                }
                host.addSubview(view)
                self.bar = view
            }
            if actions {
                view.setItems(items, accent: accent, actions: true)
            } else {
                let tabs: KaonaSystemTabBar
                if let existing = self.systemBar as? KaonaSystemTabBar {
                    tabs = existing
                } else {
                    tabs = KaonaSystemTabBar(host: host)
                    tabs.onSelect = { [weak self] id in
                        self?.notifyListeners("select", data: ["id": id])
                    }
                    self.systemBar = tabs
                }
                tabs.setItems(items, accent: accent)
            }
            self.showsActions = actions
            self.applyVisibility(animated: true)
            call.resolve(["available": true])
        }
    }

    /// visible: Bool, selected: String
    @objc func update(_ call: CAPPluginCall) {
        let visible = call.getBool("visible")
        let selected = call.getString("selected")
        DispatchQueue.main.async { [weak self] in
            guard let self = self, #available(iOS 26.0, *) else {
                call.resolve()
                return
            }
            if let selected = selected {
                (self.systemBar as? KaonaSystemTabBar)?.select(selected)
                if let view = self.bar as? KaonaGlassTabBar { view.select(selected, animated: !view.isHidden) }
            }
            if let visible = visible {
                self.wantsVisible = visible
            }
            self.applyVisibility(animated: true)
            call.resolve()
        }
    }

    /// Shows the tab bar or the action capsule, never both; hides both while the page covers them.
    private func applyVisibility(animated: Bool) {
        guard #available(iOS 26.0, *) else { return }
        let tabs = systemBar as? KaonaSystemTabBar
        let glass = bar as? KaonaGlassTabBar
        tabs?.setShown(wantsVisible && !showsActions)
        glass?.setShown(wantsVisible && showsActions)
    }

    /// style: "light" | "medium" | "selection"
    @objc func haptic(_ call: CAPPluginCall) {
        let style = call.getString("style") ?? "light"
        DispatchQueue.main.async {
            switch style {
            case "selection":
                UISelectionFeedbackGenerator().selectionChanged()
            case "medium":
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            default:
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            call.resolve()
        }
    }

    /// files: [{ name, data (base64) }]. Written to a temporary folder of the app, then offered in the
    /// system share sheet; the folder is emptied on the next share.
    @objc func shareFiles(_ call: CAPPluginCall) {
        let raw = call.getArray("files", JSObject.self) ?? []
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("kaona-share", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        } catch {
            call.reject("Cannot prepare the files.")
            return
        }
        var urls: [URL] = []
        var used = Set<String>()
        for obj in raw {
            guard let b64 = obj["data"] as? String, let data = Data(base64Encoded: b64) else { continue }
            var name = KaonaTabBarPlugin.safeFileName(obj["name"] as? String ?? "document")
            // Two entries with one name: number the second
            if used.contains(name.lowercased()) {
                let ext = (name as NSString).pathExtension
                let base = (name as NSString).deletingPathExtension
                var n = 2
                repeat {
                    name = ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)"
                    n += 1
                } while used.contains(name.lowercased())
            }
            used.insert(name.lowercased())
            let url = dir.appendingPathComponent(name)
            if (try? data.write(to: url, options: .atomic)) != nil {
                urls.append(url)
            }
        }
        guard !urls.isEmpty else {
            call.reject("No file to share.")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController else {
                call.reject("Unable to present the share sheet.")
                return
            }
            var top: UIViewController = presenter
            while let next = top.presentedViewController { top = next }
            let activity = UIActivityViewController(activityItems: urls, applicationActivities: nil)
            if let popover = activity.popoverPresentationController {
                popover.sourceView = top.view
                popover.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.maxY - 80, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            activity.completionWithItemsHandler = { _, completed, _, _ in
                call.resolve(["completed": completed])
            }
            top.present(activity, animated: true)
        }
    }

    /// Keeps the last path component only, without characters the file system refuses.
    static func safeFileName(_ name: String) -> String {
        let last = (name as NSString).lastPathComponent
        let cleaned = last
            .replacingOccurrences(of: "/", with: "-")
            .replacingOccurrences(of: ":", with: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.isEmpty || cleaned == "." || cleaned == ".." { return "document" }
        return String(cleaned.prefix(120))
    }
}

// MARK: - The capsule

/// One entry of the bar: a tab, or an action of the selection toolbar.
struct KaonaBarItem {
    let id: String
    let title: String
    let symbol: String
    let disabled: Bool
    let destructive: Bool
}

extension UIColor {
    /// Pale yellow of Kaolu Files, when the page sends no accent.
    static let kaonaFilesAccent = UIColor(red: 0.91, green: 0.85, blue: 0.58, alpha: 1)
}

@available(iOS 26.0, *)
final class KaonaGlassTabBar: UIView {
    var onSelect: ((String) -> Void)?

    private let glass = UIVisualEffectView()
    private let indicator = UIView()
    private let stack = UIStackView()
    private var buttons: [KaonaGlassTabItem] = []
    private var selectedId: String?
    private var accent: UIColor = UIColor.kaonaFilesAccent
    private var isActionBar = false

    static let height: CGFloat = 62
    static let maxWidth: CGFloat = 420

    override init(frame: CGRect) {
        super.init(frame: frame)
        overrideUserInterfaceStyle = .dark
        backgroundColor = .clear

        let effect = UIGlassEffect(style: .regular)
        effect.isInteractive = true
        glass.effect = effect
        glass.cornerConfiguration = .capsule()
        addSubview(glass)

        // Selected entry: a lighter capsule inside the glass, as the system tab bar draws it
        indicator.backgroundColor = UIColor.white.withAlphaComponent(0.13)
        indicator.layer.cornerCurve = .continuous
        indicator.isUserInteractionEnabled = false
        glass.contentView.addSubview(indicator)

        stack.axis = .horizontal
        stack.distribution = .fillEqually
        stack.alignment = .fill
        stack.spacing = 0
        glass.contentView.addSubview(stack)

        layer.shadowColor = UIColor.black.cgColor
        layer.shadowOpacity = 0.32
        layer.shadowRadius = 18
        layer.shadowOffset = CGSize(width: 0, height: 8)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func setItems(_ items: [KaonaBarItem], accent: UIColor, actions: Bool) {
        self.accent = accent
        let modeChanged = actions != isActionBar
        isActionBar = actions
        let ids = buttons.map(\.itemId)
        if ids == items.map(\.id) {
            // Same entries (language, accent or enabled state changed): update in place
            for (button, item) in zip(buttons, items) {
                button.configure(item, accent: accent)
            }
        } else {
            let rebuild = {
                self.buttons.forEach { $0.removeFromSuperview() }
                self.buttons = items.map { item in
                    let b = KaonaGlassTabItem(itemId: item.id)
                    b.configure(item, accent: accent)
                    b.addAction(UIAction { [weak self] _ in
                        guard let self = self else { return }
                        if !self.isActionBar { self.select(item.id, animated: true) }
                        self.onSelect?(item.id)
                    }, for: .touchUpInside)
                    self.stack.addArrangedSubview(b)
                    return b
                }
                self.refreshSelection()
                self.stack.layoutIfNeeded()
                self.layoutIndicator()
            }
            // Tabs <-> selection actions: the entries cross-fade inside the same glass
            if modeChanged && !isHidden && window != nil {
                UIView.transition(with: stack, duration: 0.22, options: [.transitionCrossDissolve, .allowUserInteraction], animations: rebuild)
            } else {
                rebuild()
            }
        }
        refreshSelection()
        setNeedsLayout()
    }

    func select(_ id: String, animated: Bool) {
        guard id != selectedId else { return }
        selectedId = id
        refreshSelection()
        if animated {
            UIView.animate(withDuration: 0.32, delay: 0, usingSpringWithDamping: 0.82, initialSpringVelocity: 0.4) {
                self.layoutIndicator()
            }
        } else {
            layoutIndicator()
        }
    }

    func setShown(_ shown: Bool) {
        if shown {
            if !isHidden && alpha == 1 { return }
            isHidden = false
            superview?.bringSubviewToFront(self)
            transform = CGAffineTransform(translationX: 0, y: 10)
            UIView.animate(withDuration: 0.24, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
                self.alpha = 1
                self.transform = .identity
            }
        } else {
            if isHidden { return }
            UIView.animate(withDuration: 0.16, delay: 0, options: [.curveEaseIn]) {
                self.alpha = 0
            } completion: { _ in
                if self.alpha == 0 { self.isHidden = true }
            }
        }
    }

    private func refreshSelection() {
        for b in buttons {
            b.setSelectedLook(b.itemId == selectedId)
        }
        indicator.isHidden = isActionBar || selectedId == nil || !buttons.contains { $0.itemId == selectedId }
    }

    override func didMoveToSuperview() {
        super.didMoveToSuperview()
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard let host = superview else { return }
        // Float above the home indicator, as the iOS 26 tab bar does
        let bounds = host.bounds
        let safeBottom = host.safeAreaInsets.bottom
        let width = min(KaonaGlassTabBar.maxWidth, bounds.width - 24)
        let gap = safeBottom > 0 ? max(12, safeBottom - 13) : 12
        let target = CGRect(
            x: (bounds.width - width) / 2,
            y: bounds.height - gap - KaonaGlassTabBar.height,
            width: width,
            height: KaonaGlassTabBar.height
        )
        if frame != target { frame = target }
        glass.frame = self.bounds
        stack.frame = self.bounds.insetBy(dx: 4, dy: 4)
        layer.shadowPath = UIBezierPath(roundedRect: self.bounds, cornerRadius: self.bounds.height / 2).cgPath
        layoutIndicator()
    }

    private func layoutIndicator() {
        guard let button = buttons.first(where: { $0.itemId == selectedId }) else { return }
        stack.layoutIfNeeded()
        let r = stack.convert(button.frame, to: glass.contentView)
        indicator.frame = r
        indicator.layer.cornerRadius = r.height / 2
    }
}

@available(iOS 26.0, *)
final class KaonaGlassTabItem: UIControl {
    let itemId: String
    private let icon = UIImageView()
    private let label = UILabel()
    private var accent: UIColor = UIColor.kaonaFilesAccent
    private var symbol = "circle"
    private var isOn = false
    private var destructive = false

    init(itemId: String) {
        self.itemId = itemId
        super.init(frame: .zero)
        icon.contentMode = .center
        icon.isUserInteractionEnabled = false
        label.font = .systemFont(ofSize: 10, weight: .semibold)
        label.textAlignment = .center
        label.adjustsFontSizeToFitWidth = true
        label.minimumScaleFactor = 0.8
        label.isUserInteractionEnabled = false
        addSubview(icon)
        addSubview(label)
        isAccessibilityElement = true
        accessibilityTraits = .button
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func configure(_ item: KaonaBarItem, accent: UIColor) {
        self.accent = accent
        self.symbol = item.symbol
        self.destructive = item.destructive
        label.text = item.title
        accessibilityLabel = item.title
        isEnabled = !item.disabled
        accessibilityTraits = item.disabled ? [.button, .notEnabled] : (isOn ? [.button, .selected] : .button)
        applyLook()
    }

    func setSelectedLook(_ on: Bool) {
        isOn = on
        accessibilityTraits = on ? [.button, .selected] : .button
        applyLook()
    }

    private func applyLook() {
        let config = UIImage.SymbolConfiguration(pointSize: 19, weight: isOn ? .semibold : .regular)
        icon.image = UIImage(systemName: symbol, withConfiguration: config)
        var color: UIColor = isOn ? accent : UIColor.white.withAlphaComponent(0.92)
        if destructive { color = UIColor(red: 1.0, green: 0.55, blue: 0.50, alpha: 1) }
        if !isEnabled { color = color.withAlphaComponent(0.34) }
        icon.tintColor = color
        label.textColor = color
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let iconH: CGFloat = 24
        let labelH: CGFloat = 13
        let top = (bounds.height - iconH - 2 - labelH) / 2
        icon.frame = CGRect(x: 0, y: top, width: bounds.width, height: iconH)
        label.frame = CGRect(x: 2, y: top + iconH + 2, width: bounds.width - 4, height: labelH)
    }

    override var isHighlighted: Bool {
        didSet {
            UIView.animate(withDuration: 0.12) {
                self.transform = self.isHighlighted ? CGAffineTransform(scaleX: 0.92, y: 0.92) : .identity
            }
        }
    }
}

extension UIColor {
    /// "#rrggbb" or "rrggbb"; nil when it does not parse.
    convenience init?(kaonaHex: String) {
        var s = kaonaHex.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let v = UInt32(s, radix: 16) else { return nil }
        self.init(
            red: CGFloat((v >> 16) & 0xff) / 255,
            green: CGFloat((v >> 8) & 0xff) / 255,
            blue: CGFloat(v & 0xff) / 255,
            alpha: 1
        )
    }
}

/// The system tab bar laid over the web view: UIKit draws its Liquid Glass capsule and moves the
/// selection bubble (drag included), exactly as in Kaolu Voice.
@available(iOS 26.0, *)
final class KaonaSystemTabBar: NSObject, UITabBarDelegate {
    var onSelect: ((String) -> Void)?
    private let tabBar = UITabBar()
    private var ids: [String] = []

    init(host: UIView) {
        super.init()
        tabBar.delegate = self
        tabBar.overrideUserInterfaceStyle = .dark
        tabBar.alpha = 0
        tabBar.isHidden = true
        tabBar.translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(tabBar)
        NSLayoutConstraint.activate([
            tabBar.leadingAnchor.constraint(equalTo: host.leadingAnchor),
            tabBar.trailingAnchor.constraint(equalTo: host.trailingAnchor),
            tabBar.bottomAnchor.constraint(equalTo: host.bottomAnchor),
        ])
    }

    func setItems(_ items: [KaonaBarItem], accent: UIColor) {
        tabBar.tintColor = accent
        let newIds = items.map(\.id)
        let selected = tabBar.selectedItem.flatMap { ids.indices.contains($0.tag) ? ids[$0.tag] : nil }
        if newIds == ids, let current = tabBar.items, current.count == items.count {
            for (item, entry) in zip(current, items) {
                item.title = entry.title
                item.accessibilityLabel = entry.title
            }
            return
        }
        ids = newIds
        tabBar.items = items.enumerated().map { index, entry in
            let item = UITabBarItem(title: entry.title, image: UIImage(systemName: entry.symbol), tag: index)
            item.accessibilityLabel = entry.title
            return item
        }
        if let selected = selected { select(selected) }
    }

    func select(_ id: String) {
        guard let index = ids.firstIndex(of: id), let item = tabBar.items?[index] else { return }
        if tabBar.selectedItem !== item { tabBar.selectedItem = item }
    }

    func setShown(_ shown: Bool) {
        if shown {
            guard tabBar.isHidden || tabBar.alpha < 1 else { return }
            tabBar.isHidden = false
            tabBar.superview?.bringSubviewToFront(tabBar)
            UIView.animate(withDuration: 0.22, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
                self.tabBar.alpha = 1
            }
        } else {
            guard !tabBar.isHidden else { return }
            UIView.animate(withDuration: 0.16, delay: 0, options: [.curveEaseIn]) {
                self.tabBar.alpha = 0
            } completion: { _ in
                if self.tabBar.alpha == 0 { self.tabBar.isHidden = true }
            }
        }
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard ids.indices.contains(item.tag) else { return }
        onSelect?(ids[item.tag])
    }
}
