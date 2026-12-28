// The Mac window: starts the local engine, shows its page and takes the engine down when it closes.
// PLAINSIGHT_SNAPSHOT=<file.png> (tests): saves what the window shows after a few seconds and quits.
import AppKit
import UserNotifications
import WebKit

let env = ProcessInfo.processInfo.environment
var spanish = false   // English until the window says that the person chose Spanish
func say(_ en: String, _ es: String) -> String { spanish ? es : en }
func hex(_ v: Int) -> NSColor { NSColor(srgbRed: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
let desk = NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? hex(0x17181a) : hex(0xecedee) }

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
  var window: NSWindow!, web: WKWebView!, origin = "", closing = false, heard = Data()
  let server = Process(), hold = Pipe(), out = Pipe()

  func applicationDidFinishLaunching(_ n: Notification) {
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "Agent Plainsight"; window.titlebarAppearsTransparent = true; window.backgroundColor = desk; window.minSize = NSSize(width: 980, height: 660)
    let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent(); c.userContentController.add(self, name: "plainsight")
    web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self; web.underPageBackgroundColor = desk
    window.contentView = web; window.center(); window.setFrameAutosaveName("window"); window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    start()
  }

  func start() {
    server.executableURL = Bundle.main.url(forAuxiliaryExecutable: "engine"); server.arguments = ["--pipe"]
    server.standardInput = hold; server.standardOutput = out   // the engine leaves when this pipe closes, even if the app crashes
    server.terminationHandler = { _ in DispatchQueue.main.async { self.fail(say("The engine has stopped. Close the app and open it again.", "El motor se ha parado. Cierra la aplicación y ábrela otra vez.")) } }
    out.fileHandleForReading.readabilityHandler = { h in
      let d = h.availableData; if d.isEmpty { h.readabilityHandler = nil; return }
      DispatchQueue.main.async { self.hear(d) }
    }
    do { try server.run() } catch { fail(error.localizedDescription) }
  }
  func hear(_ d: Data) {
    heard.append(d)
    guard origin.isEmpty, let j = try? JSONSerialization.jsonObject(with: heard) as? [String: String], let url = URL(string: j["url"] ?? "") else { return }
    origin = "\(url.host ?? ""):\(url.port ?? 0)"; web.load(URLRequest(url: url)); snapshot()
  }

  func fail(_ text: String) {
    if closing { return }
    let a = NSAlert(); a.messageText = "Agent Plainsight"; a.informativeText = text; a.beginSheetModal(for: window)
  }

  // nothing but our own page can load here
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let u = a.request.url; decisionHandler("\(u?.host ?? ""):\(u?.port ?? 0)" == origin ? .allow : .cancel)
  }

  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard let b = m.body as? [String: Any], let kind = b["kind"] as? String else { return }
    let text = b["text"] as? String ?? ""
    switch kind {
    case "theme": window.appearance = NSAppearance(named: text == "light" ? .aqua : .darkAqua)
    case "lang": if spanish != (text == "es") { spanish.toggle(); menus() }
    case "front": window.deminiaturize(nil); window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
    case "restart":   // the engine has already put the new version in the place of this app
      let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/sh")
      p.arguments = ["-c", "while kill -0 $1 2>/dev/null; do sleep 0.2; done; open \"$2\"", "sh", String(ProcessInfo.processInfo.processIdentifier), Bundle.main.bundlePath]
      try? p.run(); NSApp.terminate(nil)
    case "ask":
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { ok, _ in
        if !ok { DispatchQueue.main.async { self.fail(text) } }
      }
    case "alert":
      if NSApp.isActive { return }
      NSApp.requestUserAttention(.informationalRequest)
      let center = UNUserNotificationCenter.current()
      center.requestAuthorization(options: [.alert]) { ok, _ in
        guard ok else { return }
        let n = UNMutableNotificationContent(); n.title = "Agent Plainsight"; n.body = text
        center.add(UNNotificationRequest(identifier: UUID().uuidString, content: n, trigger: nil))
      }
    default: break
    }
  }

  func snapshot() {
    guard let f = env["PLAINSIGHT_SNAPSHOT"] else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
      self.web.takeSnapshot(with: nil) { image, _ in
        if let t = image?.tiffRepresentation, let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: f)) }
        NSApp.terminate(nil)
      }
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ n: Notification) { closing = true; try? hold.fileHandleForWriting.close() }
  @objc func reload() { web.reload() }
}

let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular)
var bar = NSMenu()
func menu(_ title: String, _ items: [(String, Selector, String)]) {
  let top = NSMenuItem(), m = NSMenu(title: title); for i in items { m.addItem(withTitle: i.0, action: i.1, keyEquivalent: i.2) }
  top.submenu = m; bar.addItem(top)
}
func menus() {
  bar = NSMenu()
  menu("Agent Plainsight", [(say("Hide", "Ocultar"), #selector(NSApplication.hide(_:)), "h"), (say("Quit", "Salir"), #selector(NSApplication.terminate(_:)), "q")])
  menu(say("Edit", "Edición"), [(say("Cut", "Cortar"), #selector(NSText.cut(_:)), "x"), (say("Copy", "Copiar"), #selector(NSText.copy(_:)), "c"), (say("Paste", "Pegar"), #selector(NSText.paste(_:)), "v"), (say("Select all", "Seleccionar todo"), #selector(NSText.selectAll(_:)), "a")])
  menu(say("Window", "Ventana"), [(say("Reload", "Actualizar"), #selector(App.reload), "r"), (say("Minimize", "Minimizar"), #selector(NSWindow.performMiniaturize(_:)), "m"), (say("Full screen", "Pantalla completa"), #selector(NSWindow.toggleFullScreen(_:)), "f"), (say("Close", "Cerrar"), #selector(NSWindow.performClose(_:)), "w")])
  app.mainMenu = bar
}
menus()
app.run()
