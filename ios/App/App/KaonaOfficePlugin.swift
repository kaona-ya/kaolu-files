import UIKit
import WebKit
import PDFKit
import Capacitor

/// Office documents (Word, Excel, PowerPoint, RTF) turned into an A4 PDF by the system renderer: WebKit
/// opens the file as iOS Quick Look does (tables, columns, alignments, fonts and images kept), then the
/// print renderer cuts it into pages. Everything stays on the phone: scripts are off and every http(s)
/// load is blocked, so a document cannot reach the network.
@objc(KaonaOfficePlugin)
public class KaonaOfficePlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    public let identifier = "KaonaOfficePlugin"
    public let jsName = "KaonaOffice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "convertToPdf", returnType: CAPPluginReturnPromise),
    ]

    static let extensions: Set<String> = ["docx", "doc", "rtf", "xlsx", "xls", "pptx", "ppt"]

    /// A4 in points. The document keeps its own left and right margins; the top and bottom ones are
    /// given to every printed page instead of only the first and the last.
    private static let paper = CGRect(x: 0, y: 0, width: 595.2, height: 841.8)
    private static let printable = paper.insetBy(dx: 0, dy: 54)
    /// Width of the page the reader lays out (US Letter, in CSS pixels).
    private static let readerWidth: CGFloat = 612

    private var readerView: WKWebView?
    private var pending: CAPPluginCall?
    private var workDir: URL?
    private var timeout: DispatchWorkItem?
    private var tableBorders: [Bool] = []

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": true, "extensions": Array(KaonaOfficePlugin.extensions)])
    }

    /// name: file name (its extension picks the reader), data: the file in base64.
    /// Resolves { data: PDF in base64, pages }.
    @objc func convertToPdf(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? ""
        let ext = (name as NSString).pathExtension.lowercased()
        guard KaonaOfficePlugin.extensions.contains(ext) else {
            call.reject("Unsupported document type")
            return
        }
        guard let b64 = call.getString("data"), let bytes = Data(base64Encoded: b64), !bytes.isEmpty else {
            call.reject("Missing document data")
            return
        }
        DispatchQueue.main.async {
            guard self.pending == nil else {
                call.reject("A conversion is already running")
                return
            }
            self.pending = call
            self.tableBorders = (call.getArray("tableBorders") ?? []).map { ($0 as? Bool) ?? false }
            do {
                let dir = FileManager.default.temporaryDirectory.appendingPathComponent("kaona-office", isDirectory: true)
                try? FileManager.default.removeItem(at: dir)
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let file = dir.appendingPathComponent("document." + ext)
                try bytes.write(to: file, options: .atomic)
                self.workDir = dir
                self.startLoading(file, in: dir)
            } catch {
                self.finish(error: "Could not read the document: \(error.localizedDescription)")
            }
        }
    }

    private func startLoading(_ file: URL, in dir: URL) {
        let rules = "[{\"trigger\":{\"url-filter\":\"^https?://\"},\"action\":{\"type\":\"block\"}}]"
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "kaona-office-offline",
            encodedContentRuleList: rules
        ) { list, _ in
            DispatchQueue.main.async {
                guard self.pending != nil else { return }
                let config = WKWebViewConfiguration()
                config.defaultWebpagePreferences.allowsContentJavaScript = false
                config.websiteDataStore = .nonPersistent()
                if let list = list { config.userContentController.add(list) }
                // Laid out at the printable width, so the renderer does not rescale the text.
                let frame = CGRect(x: 0, y: 0, width: KaonaOfficePlugin.readerWidth, height: KaonaOfficePlugin.printable.height)
                let web = WKWebView(frame: frame, configuration: config)
                web.navigationDelegate = self
                web.isUserInteractionEnabled = false
                web.alpha = 0.01
                // WebKit only lays out a view that is in a window: kept behind the app's own web view.
                if let host = self.bridge?.viewController?.view {
                    host.insertSubview(web, at: 0)
                }
                self.readerView = web
                web.loadFileURL(file, allowingReadAccessTo: dir)
                let limit = DispatchWorkItem { [weak self] in self?.finish(error: "The document took too long to open") }
                self.timeout = limit
                DispatchQueue.main.asyncAfter(deadline: .now() + 25, execute: limit)
            }
        }
    }

    public func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url?.isFileURL == true ? .allow : .cancel)
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Quick Look lays the document out once the load ends: give it a moment, then fix what printing
        // would lose before cutting the pages.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
            guard let self = self, self.pending != nil else { return }
            webView.evaluateJavaScript(KaonaOfficePlugin.printFixes(self.tableBorders)) { _, _ in
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
                    self?.render(webView)
                }
            }
        }
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finish(error: error.localizedDescription)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        finish(error: error.localizedDescription)
    }

    private func render(_ webView: WKWebView) {
        guard pending != nil else { return }
        let renderer = UIPrintPageRenderer()
        renderer.addPrintFormatter(webView.viewPrintFormatter(), startingAtPageAt: 0)
        renderer.setValue(NSValue(cgRect: KaonaOfficePlugin.paper), forKey: "paperRect")
        renderer.setValue(NSValue(cgRect: KaonaOfficePlugin.printable), forKey: "printableRect")
        let pages = renderer.numberOfPages
        guard pages > 0 else {
            finish(error: "The document has no printable page")
            return
        }
        let data = NSMutableData()
        UIGraphicsBeginPDFContextToData(data, KaonaOfficePlugin.paper, nil)
        renderer.prepare(forDrawingPages: NSRange(location: 0, length: pages))
        let bounds = UIGraphicsGetPDFContextBounds()
        for index in 0..<pages {
            UIGraphicsBeginPDFPage()
            renderer.drawPage(at: index, in: bounds)
        }
        UIGraphicsEndPDFContext()
        let trimmed = KaonaOfficePlugin.droppingBlankTail(data as Data)
        finish(result: ["data": trimmed.data.base64EncodedString(), "pages": trimmed.pages])
    }

    /// Script run in the reader (the document's own scripts stay off):
    /// - cell shading and coloured text are printed, as on screen;
    /// - the page block loses its fixed height and its top and bottom padding (the printed pages carry
    ///   those margins);
    /// - Office fonts the phone does not have take the closest system face instead of Times;
    /// - tables take back the column widths of the document (the reader writes them on each cell but
    ///   lets the table shrink to its text);
    /// - the tables listed as bordered get a thin grid again, with Word's cell margins.
    static func printFixes(_ borders: [Bool]) -> String {
        let flags = "[" + borders.map { $0 ? "1" : "0" }.joined(separator: ",") + "]"
        func faces(_ family: String, _ regular: String, _ bold: String, _ italic: String, _ boldItalic: String) -> String {
            return "@font-face{font-family:\"\(family)\";src:local(\"\(regular)\");font-weight:400;font-style:normal}"
                + "@font-face{font-family:\"\(family)\";src:local(\"\(bold)\");font-weight:700;font-style:normal}"
                + "@font-face{font-family:\"\(family)\";src:local(\"\(italic)\");font-weight:400;font-style:italic}"
                + "@font-face{font-family:\"\(family)\";src:local(\"\(boldItalic)\");font-weight:700;font-style:italic}"
        }
        var fonts = ""
        for family in ["Calibri", "Calibri Light", "Aptos", "Aptos Display", "Segoe UI", "Carlito", "Tahoma", "Verdana"] {
            fonts += faces(family, "HelveticaNeue", "HelveticaNeue-Bold", "HelveticaNeue-Italic", "HelveticaNeue-BoldItalic")
        }
        for family in ["Cambria", "Aptos Serif", "Caladea", "Book Antiqua", "Garamond"] {
            fonts += faces(family, "Georgia", "Georgia-Bold", "Georgia-Italic", "Georgia-BoldItalic")
        }
        let css = "*{-webkit-print-color-adjust:exact;print-color-adjust:exact}"
            + "body>div{min-height:0!important;padding-top:0!important;padding-bottom:0!important}"
            + "table.kaona-grid>tbody>tr>td{border:0.5pt solid #000;padding:1px 5px}"
            + fonts
        return """
        (function(){
          var s=document.createElement('style');s.textContent=\(jsString(css));
          (document.head||document.documentElement).appendChild(s);
          var f=\(flags),t=document.querySelectorAll('table');
          for(var i=0;i<f.length&&i<t.length;i++){if(f[i])t[i].classList.add('kaona-grid');}
          for(var j=0;j<t.length;j++){
            var row=t[j].rows[0];if(!row)continue;
            var w=[],sum=0,ok=true;
            for(var k=0;k<row.cells.length;k++){
              var d=row.cells[k].firstElementChild,v=d?parseFloat(d.style.maxWidth):NaN;
              if(!(v>0)){ok=false;break;}w.push(v);sum+=v*(row.cells[k].colSpan||1);
            }
            if(!ok||!sum)continue;
            t[j].style.width=sum+'px';t[j].style.tableLayout='fixed';
            for(var c=0;c<row.cells.length;c++){row.cells[c].style.width=w[c]*(row.cells[c].colSpan||1)+'px';}
          }
          return t.length;
        })();
        """
    }

    private static func jsString(_ value: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [value])) ?? Data("[\"\"]".utf8)
        let array = String(data: data, encoding: .utf8) ?? "[\"\"]"
        return String(array.dropFirst().dropLast())
    }

    /// The renderer often adds a last page that only holds the end of the document's bottom margin:
    /// pages left blank at the end are dropped (a blank page in the middle stays).
    static func droppingBlankTail(_ data: Data) -> (data: Data, pages: Int) {
        guard let doc = PDFDocument(data: data), doc.pageCount > 1 else {
            return (data, PDFDocument(data: data)?.pageCount ?? 1)
        }
        var dropped = false
        while doc.pageCount > 1, let last = doc.page(at: doc.pageCount - 1), isBlank(last) {
            doc.removePage(at: doc.pageCount - 1)
            dropped = true
        }
        let out = dropped ? (doc.dataRepresentation() ?? data) : data
        return (out, doc.pageCount)
    }

    private static func isBlank(_ page: PDFPage) -> Bool {
        if let text = page.string, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return false }
        let size = CGSize(width: 60, height: 85)
        let thumb = page.thumbnail(of: size, for: .mediaBox)
        guard let image = thumb.cgImage else { return false }
        let width = image.width, height = image.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        guard let ctx = CGContext(data: &pixels, width: width, height: height, bitsPerComponent: 8,
                                  bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.setFillColor(UIColor.white.cgColor)
        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        var i = 0
        while i < pixels.count {
            if pixels[i] < 245 || pixels[i + 1] < 245 || pixels[i + 2] < 245 { return false }
            i += 4
        }
        return true
    }

    private func finish(result: [String: Any]? = nil, error: String? = nil) {
        timeout?.cancel()
        timeout = nil
        readerView?.navigationDelegate = nil
        readerView?.stopLoading()
        readerView?.removeFromSuperview()
        readerView = nil
        if let dir = workDir { try? FileManager.default.removeItem(at: dir) }
        workDir = nil
        guard let call = pending else { return }
        pending = nil
        if let result = result { call.resolve(result) } else { call.reject(error ?? "Conversion failed") }
    }
}
