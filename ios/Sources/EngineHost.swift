import UIKit
import WebKit

/// Serves the bundled engine files to the hidden engine page (scheme sc://app/<file>).
final class EngineFiles: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        let name = url.lastPathComponent
        let file = Bundle.main.bundleURL.appendingPathComponent("engines").appendingPathComponent(name)
        guard let data = try? Data(contentsOf: file) else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let mime = name.hasSuffix(".wasm") ? "application/wasm" : "text/javascript"
        let headers = ["Content-Type": mime, "Content-Length": String(data.count), "Access-Control-Allow-Origin": "*"]
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}

/// The Stockfish engine runs in a hidden page of the app (no website security policy applies there). The website helper talks to it
/// through window.ChessHelperNative, the same interface the Android app offers.
final class EngineHost: NSObject, WKScriptMessageHandler {
    private let web: WKWebView
    private var pending: [[String]] = []
    private var flushing = false
    /// Called on the main thread with batches of [kind, line].
    var onLines: (([[String]]) -> Void)?

    private static let page = """
    <!doctype html><html><body><script>
    var w = null, q = [];
    function out(l) { window.webkit.messageHandlers.out.postMessage(String(l)); }
    function send(l) { if (w) w.postMessage(l); else q.push(l); }
    async function boot() {
      var js = await (await fetch('sc://app/stockfish-19-lite-single.js')).text();
      var wasm = await (await fetch('sc://app/stockfish-19-lite-single.wasm')).arrayBuffer();
      var wu = URL.createObjectURL(new Blob([wasm], {type: 'application/wasm'}));
      var ju = URL.createObjectURL(new Blob([js], {type: 'text/javascript'})) + '#' + encodeURIComponent(wu);
      w = new Worker(ju);
      w.onmessage = function (e) { out(typeof e.data === 'string' ? e.data : (e.data && e.data.data) || ''); };
      w.onerror = function (e) { out('info string error ' + (e && e.message)); };
      q.forEach(function (l) { w.postMessage(l); }); q = [];
    }
    boot().catch(function (e) { out('info string error ' + e); });
    </script></body></html>
    """

    init(container: UIView) {
        let controller = WKUserContentController()
        let config = WKWebViewConfiguration()
        config.userContentController = controller
        config.setURLSchemeHandler(EngineFiles(), forURLScheme: "sc")
        web = WKWebView(frame: CGRect(x: 0, y: 0, width: 2, height: 2), configuration: config)
        super.init()
        controller.add(self, name: "out")
        web.alpha = 0.01
        web.isUserInteractionEnabled = false
        container.addSubview(web)
        web.loadHTMLString(EngineHost.page, baseURL: URL(string: "sc://app/"))
    }

    /// One UCI command for the engine.
    func send(_ line: String) {
        guard let data = try? JSONSerialization.data(withJSONObject: [line]),
              let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("send(" + json + "[0])", completionHandler: nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let line = message.body as? String else { return }
        pending.append(["sf", line])
        if !flushing {
            flushing = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.006) { [weak self] in
                guard let self = self else { return }
                let batch = self.pending
                self.pending = []
                self.flushing = false
                if !batch.isEmpty { self.onLines?(batch) }
            }
        }
    }
}
