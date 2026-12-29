import UIKit
import Capacitor

/// Writes the files that leave the page. The contract is at the top of src/utils/fileOutput.ts.
/// `share` and `print` are left out: the web view has its own share sheet, and KaonaPrint prints.
@objc(KaonaFileOutputPlugin)
public class KaonaFileOutputPlugin: CAPPlugin,
    CAPBridgedPlugin,
    UIDocumentPickerDelegate,
    UIAdaptivePresentationControllerDelegate
{
    public let identifier = "KaonaFileOutputPlugin"
    public let jsName = "KaonaFileOutput"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
    ]

    private static let maxNameBytes = 255
    private static let maxPieceBytes = 3 * 512 * 1024
    private static let copyLifetime: TimeInterval = 24 * 60 * 60

    /// The save whose window is open. Read and changed on the main thread only.
    private var pending: (call: CAPPluginCall, copy: URL)?

    /// One folder per copy, named after its id, so that the window offers exactly the name of the file.
    private let root = FileManager.default.temporaryDirectory.appendingPathComponent("kaona-file-output", isDirectory: true)

    override public func load() {
        super.load()
        removeOldCopies()
    }

    // MARK: - The copy

    @objc func begin(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), Self.isPlainName(name) else {
            call.reject("Refused file name", "BAD_NAME")
            return
        }
        removeOldCopies()
        let id = UUID().uuidString
        let folder = root.appendingPathComponent(id, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try Data().write(to: folder.appendingPathComponent(name, isDirectory: false))
            call.resolve(["id": id])
        } catch {
            try? FileManager.default.removeItem(at: folder)
            reject(call, error)
        }
    }

    @objc func append(_ call: CAPPluginCall) {
        guard let copy = copy(call.getString("id")) else {
            call.reject("Unknown copy", "NOT_FOUND")
            return
        }
        guard let offset = call.getInt("offset"), let text = call.getString("data"),
              let piece = Data(base64Encoded: text), !piece.isEmpty, piece.count <= Self.maxPieceBytes,
              Self.size(of: copy) == offset else {
            call.reject("Missing, damaged or out of order piece", "BAD_CHUNK")
            return
        }
        do {
            let file = try FileHandle(forWritingTo: copy)
            defer { try? file.close() }
            try file.seekToEnd()
            try file.write(contentsOf: piece)
            call.resolve(["size": offset + piece.count])
        } catch {
            reject(call, error)
        }
    }

    @objc func discard(_ call: CAPPluginCall) {
        if let copy = copy(call.getString("id")) { remove(copy) }
        call.resolve()
    }

    // MARK: - Save

    @objc func save(_ call: CAPPluginCall) {
        guard let copy = copy(call.getString("id")) else {
            call.reject("Unknown copy", "NOT_FOUND")
            return
        }
        guard let size = call.getInt("size"), Self.size(of: copy) == size else {
            remove(copy)
            call.reject("The copy is not complete", "BAD_CHUNK")
            return
        }
        DispatchQueue.main.async {
            guard self.pending == nil else {
                self.remove(copy)
                call.reject("A save window is already open", "BUSY")
                return
            }
            guard let presenter = self.topViewController() else {
                self.remove(copy)
                call.reject("The save window cannot be shown", "UNAVAILABLE")
                return
            }
            self.pending = (call, copy)
            let window = UIDocumentPickerViewController(forExporting: [copy], asCopy: true)
            window.shouldShowFileExtensions = true
            window.delegate = self
            window.presentationController?.delegate = self
            presenter.present(window, animated: true)
        }
    }

    /// The system calls this once the file is in the chosen place.
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let copy = pending?.copy else { return }
        // The disk gives its accents apart from their letters: the page gets the usual form.
        let name = (urls.first ?? copy).lastPathComponent.precomposedStringWithCanonicalMapping
        finish(["saved": true, "name": name])
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(["saved": false])
    }

    /// Swiped away: the window does not always call it a cancellation.
    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finish(["saved": false])
    }

    private func finish(_ answer: PluginCallResultData) {
        guard let (call, copy) = pending else { return }
        pending = nil
        remove(copy)
        call.resolve(answer)
    }

    // MARK: - Tools

    private static func isPlainName(_ name: String) -> Bool {
        !name.isEmpty && name.utf8.count <= maxNameBytes && !name.hasPrefix(".")
            && name.rangeOfCharacter(from: CharacterSet(charactersIn: "/\\").union(.controlCharacters)) == nil
    }

    /// The copy of an id given by `begin`; anything else than such an id leads nowhere.
    private func copy(_ id: String?) -> URL? {
        guard let id = id.flatMap(UUID.init(uuidString:))?.uuidString else { return nil }
        let folder = root.appendingPathComponent(id, isDirectory: true)
        return try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil).first
    }

    private static func size(of file: URL) -> Int? {
        (try? FileManager.default.attributesOfItem(atPath: file.path))?[.size] as? Int
    }

    private func remove(_ copy: URL) {
        try? FileManager.default.removeItem(at: copy.deletingLastPathComponent())
    }

    private func removeOldCopies() {
        let folders = try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: [.creationDateKey])
        for folder in folders ?? [] {
            let made = (try? folder.resourceValues(forKeys: [.creationDateKey]))?.creationDate ?? .distantPast
            if Date().timeIntervalSince(made) > Self.copyLifetime { try? FileManager.default.removeItem(at: folder) }
        }
    }

    private func reject(_ call: CAPPluginCall, _ error: Error) {
        let cause = (error as NSError).userInfo[NSUnderlyingErrorKey] as? NSError ?? error as NSError
        let isFull = (error as NSError).code == NSFileWriteOutOfSpaceError
            || (cause.domain == NSPOSIXErrorDomain && cause.code == Int(ENOSPC))
        call.reject(isFull ? "Not enough room" : "The file cannot be written", isFull ? "NO_SPACE" : "WRITE_FAILED")
    }

    private func topViewController() -> UIViewController? {
        var top = bridge?.viewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}
