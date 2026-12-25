import UIKit
import WebKit

/// Super Chess for iPhone / iPad: chess.com and lichess with the Super Chess userscript, plus an update button. Nothing else.
final class WebViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private static let orange = UIColor(red: 1.0, green: 0.478, blue: 0.0, alpha: 1.0)
    private static let black = UIColor(red: 0.043, green: 0.043, blue: 0.051, alpha: 1.0)
    private static let scriptURL = URL(string: "https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js")!
    private static let releaseAPI = URL(string: "https://api.github.com/repos/hhhhhahajnzannzj/chess-helper/releases/latest")!
    private static let releasePage = URL(string: "https://github.com/hhhhhahajnzannzj/chess-helper/releases/latest")!

    private var web: WKWebView!
    private var engine: EngineHost!
    private let status = UILabel()
    private var bar: UIStackView!
    private var streamButton: UIButton!
    private let secureField = UITextField()
    private var streamerOn = UserDefaults.standard.bool(forKey: "streamer")
    private weak var webOriginalSuper: CALayer?

    /// The window.ChessHelperNative interface of the Android app, here backed by the hidden engine page.
    private static let prelude = """
    (function () {
      if (window.ChessHelperNative) return;
      var post = function (o) { try { window.webkit.messageHandlers.eng.postMessage(o); } catch (e) {} };
      window.ChessHelperNative = {
        has: function (k) { return k === 'sf'; },
        start: function (k) { return k === 'sf'; },
        send: function (k, l) { if (k === 'sf') post({k: k, l: String(l)}); },
        stop: function (k) {}
      };
    })();
    """

    private var userScriptSource: String {
        // The newest script the Update button saved, else the one inside the app.
        let saved = WebViewController.savedScriptURL
        if let s = try? String(contentsOf: saved, encoding: .utf8), s.count > 1000 { return s }
        if let url = Bundle.main.url(forResource: "chess-helper.user", withExtension: "js"),
           let s = try? String(contentsOf: url, encoding: .utf8) { return s }
        return ""
    }

    private static var savedScriptURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("chess-helper.user.js")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = WebViewController.black

        let controller = WKUserContentController()
        controller.add(self, name: "eng")
        controller.addUserScript(WKUserScript(source: WebViewController.prelude + "\n" + userScriptSource,
                                              injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let config = WKWebViewConfiguration()
        config.userContentController = controller
        config.allowsInlineMediaPlayback = true
        web = WKWebView(frame: .zero, configuration: config)
        web.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = WebViewController.black
        web.translatesAutoresizingMaskIntoConstraints = false

        engine = EngineHost(container: view)
        engine.onLines = { [weak self] batch in self?.deliver(batch) }

        streamButton = makeButton("", #selector(toggleStreamer))
        bar = UIStackView(arrangedSubviews: [
            makeButton("chess.com", #selector(openChessCom)),
            makeButton("lichess", #selector(openLichess)),
            makeButton("Reload", #selector(reload)),
            makeButton("Update", #selector(update)),
            streamButton
        ])
        bar.axis = .horizontal
        bar.distribution = .fillEqually
        bar.spacing = 6
        bar.translatesAutoresizingMaskIntoConstraints = false

        status.textColor = UIColor(white: 0.65, alpha: 1)
        status.font = UIFont.systemFont(ofSize: 11)
        status.textAlignment = .center
        status.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(bar)
        view.addSubview(status)
        view.addSubview(web)
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: g.topAnchor, constant: 6),
            bar.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 8),
            bar.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -8),
            bar.heightAnchor.constraint(equalToConstant: 36),
            status.topAnchor.constraint(equalTo: bar.bottomAnchor, constant: 2),
            status.leadingAnchor.constraint(equalTo: g.leadingAnchor),
            status.trailingAnchor.constraint(equalTo: g.trailingAnchor),
            status.heightAnchor.constraint(equalToConstant: 14),
            web.topAnchor.constraint(equalTo: status.bottomAnchor, constant: 2),
            web.leadingAnchor.constraint(equalTo: g.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: g.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: g.bottomAnchor)
        ])
        paintStreamer()
        showStart()
    }

    // MARK: start page (the same index.html as the Android and Windows apps)

    private func showStart() {
        if let u = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "start") {
            bar.isHidden = true
            status.isHidden = true
            web.loadFileURL(u, allowingReadAccessTo: u.deletingLastPathComponent())
        } else {
            startApp()
        }
    }

    private func startApp() {
        bar.isHidden = false
        status.isHidden = false
        openChessCom()
    }

    /// The start page's Start button goes to superchess://start.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.request.url?.scheme == "superchess" {
            decisionHandler(.cancel)
            startApp()
            return
        }
        decisionHandler(.allow)
    }

    // MARK: streamer mode (you see the web view, screen recordings and screenshots do not)

    @objc private func toggleStreamer() {
        streamerOn.toggle()
        UserDefaults.standard.set(streamerOn, forKey: "streamer")
        paintStreamer()
    }

    /// Puts the web view's layer inside a secure text field's layer: iOS leaves such layers out of recordings, AirPlay mirroring and screenshots.
    private func paintStreamer() {
        streamButton.setTitle(streamerOn ? "Stream ON" : "Stream OFF", for: .normal)
        if streamerOn {
            guard secureField.superview == nil else { return }
            secureField.isSecureTextEntry = true
            secureField.isUserInteractionEnabled = false
            secureField.frame = view.bounds
            secureField.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(secureField)
            webOriginalSuper = web.layer.superlayer
            secureField.layer.sublayers?.first?.addSublayer(web.layer)
        } else if secureField.superview != nil {
            web.layer.removeFromSuperlayer()
            webOriginalSuper?.addSublayer(web.layer)
            secureField.removeFromSuperview()
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { return .lightContent }

    private func makeButton(_ title: String, _ action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.setTitleColor(WebViewController.black, for: .normal)
        b.titleLabel?.font = UIFont.boldSystemFont(ofSize: 14)
        b.backgroundColor = WebViewController.orange
        b.layer.cornerRadius = 10
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    @objc private func openChessCom() { web.load(URLRequest(url: URL(string: "https://www.chess.com/play/computer")!)) }
    @objc private func openLichess() { web.load(URLRequest(url: URL(string: "https://lichess.org/")!)) }
    @objc private func reload() { web.reload() }

    // MARK: engine bridge

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let line = body["l"] as? String else { return }
        engine.send(line)
    }

    private func deliver(_ batch: [[String]]) {
        guard let data = try? JSONSerialization.data(withJSONObject: batch),
              let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.__chEngLines&&window.__chEngLines(" + json + ")", completionHandler: nil)
    }

    // MARK: update (the newest userscript, and a check for a newer app)

    @objc private func update() {
        status.text = "Checking for updates..."
        URLSession.shared.dataTask(with: WebViewController.scriptURL) { [weak self] data, _, _ in
            var scriptNote = "Could not download the script."
            if let d = data, let s = String(data: d, encoding: .utf8), s.contains("==UserScript==") {
                do {
                    try d.write(to: WebViewController.savedScriptURL, options: .atomic)
                    scriptNote = "Script updated: restart the app to use it."
                } catch { scriptNote = "Could not save the script." }
            }
            self?.checkApp(scriptNote)
        }.resume()
    }

    private func checkApp(_ scriptNote: String) {
        URLSession.shared.dataTask(with: WebViewController.releaseAPI) { [weak self] data, _, _ in
            var appNote = "App check failed."
            var newer = false
            if let d = data,
               let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
               let tag = j["tag_name"] as? String, tag.hasPrefix("apk-"),
               let latest = Int(tag.dropFirst(4)) {
                let mine = Int(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0") ?? 0
                newer = latest > mine
                appNote = newer ? "A newer app is out: build \(latest) (yours: \(mine))." : "The app is up to date (build \(mine))."
            }
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.status.text = scriptNote + " " + appNote
                if newer {
                    let a = UIAlertController(title: "Update", message: appNote, preferredStyle: .alert)
                    a.addAction(UIAlertAction(title: "Open download page", style: .default) { _ in
                        UIApplication.shared.open(WebViewController.releasePage)
                    })
                    a.addAction(UIAlertAction(title: "Later", style: .cancel))
                    self.present(a, animated: true)
                }
            }
        }.resume()
    }

    // MARK: page dialogs (confirm() would answer "no" without this)

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }
}
