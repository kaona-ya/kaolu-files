import UIKit
import Capacitor

/// System print panel (AirPrint) for a PDF built by the app.
@objc(KaonaPrintPlugin)
public class KaonaPrintPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KaonaPrintPlugin"
    public let jsName = "KaonaPrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "printPdf", returnType: CAPPluginReturnPromise),
    ]

    /// data: the PDF in base64, title: name of the print job, copies: times the document is printed.
    /// Resolves { completed }: false when the panel was closed without printing.
    @objc func printPdf(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let pdf = Data(base64Encoded: b64),
              UIPrintInteractionController.canPrint(pdf) else {
            call.reject("This document cannot be printed")
            return
        }
        let title = call.getString("title") ?? "Kaolu Files"
        let copies = max(1, min(99, call.getInt("copies") ?? 1))
        DispatchQueue.main.async {
            guard let view = self.bridge?.viewController?.view else {
                call.reject("The print panel cannot be shown")
                return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = title
            info.outputType = .general
            let panel = UIPrintInteractionController.shared
            panel.printInfo = info
            // The panel has no setting for a starting number of copies: the document is repeated.
            if copies > 1 {
                panel.printingItem = nil
                panel.printingItems = Array(repeating: pdf, count: copies)
            } else {
                panel.printingItems = nil
                panel.printingItem = pdf
            }
            let done: UIPrintInteractionController.CompletionHandler = { panel, completed, error in
                panel.printingItem = nil
                panel.printingItems = nil
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            let shown: Bool
            if UIDevice.current.userInterfaceIdiom == .pad {
                // The iPad shows the panel in a popover, which needs an anchor.
                let anchor = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                shown = panel.present(from: anchor, in: view, animated: true, completionHandler: done)
            } else {
                shown = panel.present(animated: true, completionHandler: done)
            }
            if !shown { call.reject("The print panel cannot be shown") }
        }
    }
}
