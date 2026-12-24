// Do the Help videos play in WebKit as the app runs it (WKWebView, on a Mac
// and on an iPhone)? The page and the videos come through a custom scheme
// that answers every request with the whole file, as Tauri's own does. Each
// video must load, play, seek to its middle and draw real pictures.
//
// Built and run by scripts/ci/webkit-video/run.sh for macOS and the iOS
// simulator. The folder of videos is HELP_DIR (macOS) or "help" in the app
// bundle (iOS). Writes result.json after each video ("done" at the end), and
// a picture of each one moved to its middle.
import Foundation
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
#endif

#if os(macOS)
let folder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["HELP_DIR"]!)
let outFolder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT_DIR"]!)
#else
let folder = Bundle.main.resourceURL!.appendingPathComponent("help")
let outFolder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
#endif

let names = try! FileManager.default.contentsOfDirectory(atPath: folder.path).filter { $0.hasSuffix(".webm") }.sorted()

let page = """
<!doctype html><meta charset="utf-8"><style>body{margin:0} video{width:600px}</style><body><script>
const names = \(String(data: try! JSONEncoder().encode(names), encoding: .utf8)!);
const say = (x) => webkit.messageHandlers.done.postMessage(x);
const until = (v, name, ms) => new Promise((ok, bad) => {
  const t = setTimeout(() => bad(new Error("no " + name + " in " + ms + " ms")), ms);
  v.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true });
  v.addEventListener("error", () => { clearTimeout(t); bad(new Error("media error " + (v.error && v.error.code) + " " + (v.error && v.error.message))); }, { once: true });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, what, ms) => Promise.race([p, wait(ms).then(() => { throw new Error("no " + what + " in " + ms + " ms"); })]);
// The web view takes the picture (a page may not read a video's from here), then calls this.
let shown; window.pictureTaken = () => shown();
(async () => {
  const can = document.createElement("video").canPlayType('video/webm; codecs="vp9"');
  // Without a decoder nothing here can play, whatever the file: say so and stop.
  if (!can) { say({ note: "no VP9 decoder here, so it can't tell: " + navigator.userAgent }); say({ end: true }); return; }
  say({ note: "canPlayType webm vp9: " + JSON.stringify(can) + ", " + navigator.userAgent });
  // Twice at most: a runner's shared video decoder fails now and then, and a
  // file that can't play fails both times. `tries` says when it took two.
  for (const name of names) for (let tries = 1, again = true; again && tries <= 2; tries++) {
    const r = { name, ok: false, tries };
    const v = document.createElement("video");
    try {
      v.muted = true; v.playsInline = true; v.preload = "auto";
      // From memory, as the app plays it (components/HelpVideo.tsx).
      v.src = URL.createObjectURL(new Blob([await within(fetch("help/" + name).then((x) => x.arrayBuffer()), "file", 20000)], { type: "video/webm" }));
      document.body.replaceChildren(v);
      await until(v, "loadedmetadata", 20000);
      r.width = v.videoWidth; r.height = v.videoHeight; r.seconds = v.duration;
      await within(v.play(), "play", 20000);
      const t0 = Date.now();
      while (v.currentTime < 1 && Date.now() - t0 < 20000) await wait(100);
      r.played = v.currentTime;
      if (r.played < 1) throw new Error("it didn't play");
      r.decoded = v.getVideoPlaybackQuality().totalVideoFrames;
      const seeked = until(v, "seeked", 20000);
      v.currentTime = v.duration / 2;
      await seeked;
      await wait(400);
      r.at = v.currentTime;
      v.pause();
      const picture = new Promise((ok) => { shown = ok; });
      say({ picture: name });
      await within(picture, "picture", 20000);
      r.ok = Math.abs(r.at - v.duration / 2) < 3 && r.width === 1200 && r.decoded >= 1;
    } catch (e) { r.error = String(e); }
    again = !r.ok;
    if (r.ok || tries === 2) say({ result: JSON.stringify(r) });
  }
  say({ end: true });
})();
</script></body>
"""

final class Harness: NSObject, WKURLSchemeHandler, WKScriptMessageHandler {
    var results: [String] = []
    var note = ""
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let path = task.request.url!.path
        let data: Data
        let type: String
        if path.hasSuffix(".webm") {
            data = try! Data(contentsOf: folder.appendingPathComponent((path as NSString).lastPathComponent))
            type = "video/webm"
        } else {
            data = page.data(using: .utf8)!
            type = "text/html"
        }
        task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": "\(data.count)"])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        let m = message.body as! [String: Any]
        if let n = m["note"] as? String { note = n; print(n); fflush(stdout); save(done: false) }
        if let r = m["result"] as? String { results.append(r); print(r); fflush(stdout); save(done: false) }
        if let name = m["picture"] as? String {
            message.webView!.takeSnapshot(with: nil) { image, _ in
                #if os(macOS)
                let png = image?.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0) }?.representation(using: .png, properties: [:])
                #else
                let png = image?.pngData()
                #endif
                try? png?.write(to: outFolder.appendingPathComponent(name.replacingOccurrences(of: ".webm", with: ".png")))
                message.webView!.evaluateJavaScript("window.pictureTaken()", completionHandler: nil)
            }
        }
        if m["end"] != nil { save(done: true); exit(0) }
    }
    func save(done: Bool) {
        let said = String(data: try! JSONEncoder().encode([note]), encoding: .utf8)!
        let text = "{\"done\": \(done), \"note\": \(said), \"results\": [\n\(results.joined(separator: ",\n"))\n]}\n"
        try! text.write(to: outFolder.appendingPathComponent("result.json"), atomically: true, encoding: .utf8)
    }
    func view() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(self, forURLScheme: "helptest")
        config.userContentController.add(self, name: "done")
        config.mediaTypesRequiringUserActionForPlayback = []
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        #endif
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 640, height: 480), configuration: config)
        view.load(URLRequest(url: URL(string: "helptest://localhost/index.html")!))
        return view
    }
}

let harness = Harness()

#if os(macOS)
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSRect(x: 100, y: 100, width: 640, height: 480), styleMask: [.titled], backing: .buffered, defer: false)
window.contentView = harness.view()
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
app.run()
#else
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let w = UIWindow(frame: UIScreen.main.bounds)
        let c = UIViewController()
        c.view = harness.view()
        w.rootViewController = c
        w.makeKeyAndVisible()
        window = w
        return true
    }
}
UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AppDelegate.self))
#endif
