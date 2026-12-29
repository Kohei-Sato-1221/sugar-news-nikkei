// Market Speed 内の日経テレコン画面をアクセシビリティ経由で操作する小さな CLI。
//   msctl url                      表示中の URL
//   msctl text                     表示中ページの全テキスト（読み順）
//   msctl link <タイトル>           指定タイトルのリンクを押す（完全一致）
//   msctl button <タイトル>         指定タイトルのボタンを押す
//   msctl check <タイトル> [0|1]    指定タイトルのチェックボックスを指定状態にする
//   msctl checks                   チェックボックスのタイトルと状態の一覧
//   msctl wait                     読み込み完了まで待つ
//   msctl frontmost / activate <bundle id>  前面のアプリを記録・復元する
// どのコマンドも、Market Speed のウインドウが見えなければ（別のデスクトップにあるなど）前面に出してから操作する
import Cocoa
import ApplicationServices

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
  var v: CFTypeRef?
  return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
}
func children(_ el: AXUIElement) -> [AXUIElement] { (attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func str(_ el: AXUIElement, _ n: String) -> String { attr(el, n).map { "\($0)" } ?? "" }

func webArea() -> AXUIElement? {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "jp.co.rakuten-sec.MarketSpeed").first else { return nil }
  var found: AXUIElement?
  func find(_ el: AXUIElement, _ d: Int) {
    if found != nil || d > 40 { return }
    if str(el, kAXRoleAttribute) == "AXWebArea", str(el, "AXURL").contains("t21.nikkei") { found = el; return }
    for c in children(el) { find(c, d + 1) }
  }
  find(AXUIElementCreateApplication(app.processIdentifier), 0)
  return found
}
func all(_ root: AXUIElement, role: String) -> [AXUIElement] {
  var out: [AXUIElement] = []
  func walk(_ el: AXUIElement, _ d: Int) {
    if d > 80 { return }
    if str(el, kAXRoleAttribute) == role { out.append(el) }
    for c in children(el) { walk(c, d + 1) }
  }
  walk(root, 0)
  return out
}
func fail(_ m: String) -> Never { FileHandle.standardError.write((m + "\n").data(using: .utf8)!); exit(1) }

let args = Array(CommandLine.arguments.dropFirst())
guard let cmd = args.first else { fail("usage") }

// Market Speed のウインドウが別のデスクトップ（Space）にあると、アクセシビリティからウインドウが 1 つも見えない
// （AXWindows が 0 になる）。そのときは Market Speed を前面に出してから操作する。
func ensureVisible() {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "jp.co.rakuten-sec.MarketSpeed").first else { return }
  let el = AXUIElementCreateApplication(app.processIdentifier)
  func windowCount() -> Int { (attr(el, kAXWindowsAttribute) as? [AXUIElement])?.count ?? 0 }
  if windowCount() > 0 { return }
  app.activate()
  for _ in 0..<20 {
    Thread.sleep(forTimeInterval: 0.5)
    if windowCount() > 0 { Thread.sleep(forTimeInterval: 0.5); return }
  }
}
// 前面のアプリを記録・復元する（取得が終わったら元のアプリに戻すため）
if cmd == "frontmost" { print(NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? ""); exit(0) }
if cmd == "activate", args.count >= 2 {
  NSRunningApplication.runningApplications(withBundleIdentifier: args[1]).first?.activate()
  exit(0)
}
ensureVisible()
func waitLoaded(_ timeout: Double = 30) {
  let end = Date().addingTimeInterval(timeout)
  Thread.sleep(forTimeInterval: 0.8)
  while Date() < end {
    if let w = webArea(), (attr(w, "AXLoaded") as? Bool) == true, (attr(w, "AXElementBusy") as? Bool) != true { return }
    Thread.sleep(forTimeInterval: 0.5)
  }
}
// open: Market Speed を起動し（起動済みならそのまま）、日経テレコンの画面まで開く
func appElement() -> AXUIElement? {
  NSRunningApplication.runningApplications(withBundleIdentifier: "jp.co.rakuten-sec.MarketSpeed").first.map { AXUIElementCreateApplication($0.processIdentifier) }
}
func findNative(_ root: AXUIElement, _ pred: (AXUIElement) -> Bool) -> AXUIElement? {
  var found: AXUIElement?
  func walk(_ el: AXUIElement, _ d: Int) {
    if found != nil || d > 14 { return }
    if str(el, kAXRoleAttribute) == "AXWebArea" { return }
    if pred(el) { found = el; return }
    for c in children(el) { walk(c, d + 1) }
  }
  walk(root, 0)
  return found
}
func consentPage(_ root: AXUIElement) -> Bool {
  var hit = false
  func walk(_ el: AXUIElement, _ d: Int) {
    if hit || d > 40 { return }
    if str(el, kAXRoleAttribute) == "AXWebArea", str(el, "AXURL").contains("nikkei_telecom") { hit = true; return }
    for c in children(el) { walk(c, d + 1) }
  }
  walk(root, 0)
  return hit
}
if cmd == "open" {
  if appElement() == nil {
    NSWorkspace.shared.open(URL(fileURLWithPath: "/Applications/MARKETSPEED.app"))
    // 起動には 10 秒以上かかることがある。プロセスが出てウインドウが見えるまで最大 60 秒待つ
    for _ in 0..<60 {
      Thread.sleep(forTimeInterval: 1)
      if appElement() != nil { break }
    }
    Thread.sleep(forTimeInterval: 5)
    ensureVisible()
  }
  guard let appEl = appElement() else { fail("Market Speed が起動しない") }
  // ログイン済みかどうか: ツールバーの「ログアウト」ボタンがあるか
  var loggedIn = false
  for _ in 0..<30 {
    if findNative(appEl, { str($0, kAXRoleAttribute) == "AXButton" && str($0, kAXTitleAttribute) == "ログアウト" }) != nil { loggedIn = true; break }
    Thread.sleep(forTimeInterval: 2)
  }
  if !loggedIn { fail("NOT_LOGGED_IN: Market Speed にログインしていない") }
  if webArea() != nil { print("already open"); exit(0) }
  if consentPage(appEl) { fail("NEEDS_CONSENT: 日経テレコンのご利用許諾条項の同意画面が出ている") }
  // ログイン直後は画面ができあがるまで時間がかかるので、ボタンが出るまで最大 30 秒やり直す
  var telButton: AXUIElement?
  for _ in 0..<10 {
    if let news = findNative(appEl, { str($0, kAXRoleAttribute) == "AXButton" && str($0, kAXIdentifierAttribute) == "1" }) {
      AXUIElementPerformAction(news, kAXPressAction as CFString)
      Thread.sleep(forTimeInterval: 2)
    }
    telButton = findNative(appEl, { str($0, kAXRoleAttribute) == "AXButton" && str($0, kAXTitleAttribute).contains("日経テレコン21") })
    if telButton != nil { break }
    Thread.sleep(forTimeInterval: 1)
  }
  guard let tel = telButton else { fail("日経テレコン21 のボタンが見つからない") }
  AXUIElementPerformAction(tel, kAXPressAction as CFString)
  for _ in 0..<30 {
    Thread.sleep(forTimeInterval: 1)
    if webArea() != nil { waitLoaded(); print("opened"); exit(0) }
    // 楽天証券の「ご利用許諾条項」の同意画面で止まっている。同意は本人がするもので、ここでは押さない
    if consentPage(appEl) { fail("NEEDS_CONSENT: 日経テレコンのご利用許諾条項の同意画面が出ている") }
  }
  fail("日経テレコンの画面が開かない")
}

guard let w = webArea() else { fail("telecon web area not found") }

switch cmd {
case "url":
  print(str(w, "AXURL"))
case "wait":
  waitLoaded()
case "text":
  var lines: [String] = []
  func walk(_ el: AXUIElement, _ d: Int) {
    if d > 80 { return }
    let r = str(el, kAXRoleAttribute)
    if r == "AXStaticText" { let v = str(el, kAXValueAttribute); if !v.isEmpty { lines.append(v) } }
    if r == "AXHeading" || r == "AXGroup" && d < 3 { lines.append("") }
    for c in children(el) { walk(c, d + 1) }
  }
  walk(w, 0)
  print(lines.joined(separator: "\n"))
case "link", "button":
  guard args.count >= 2 else { fail("title required") }
  let role = cmd == "link" ? "AXLink" : "AXButton"
  let title = args[1]
  guard let el = all(w, role: role).first(where: { str($0, kAXTitleAttribute) == title || str($0, kAXDescriptionAttribute) == title }) else { fail("\(role) not found: \(title)") }
  let r = AXUIElementPerformAction(el, kAXPressAction as CFString)
  if r != .success { fail("press failed: \(r.rawValue)") }
  waitLoaded()
case "check":
  guard args.count >= 2 else { fail("title required") }
  let want = args.count >= 3 ? args[2] : "1"
  let boxes = all(w, role: "AXCheckBox").filter { str($0, kAXTitleAttribute) == args[1] }
  if boxes.isEmpty { fail("checkbox not found: \(args[1])") }
  for b in boxes where str(b, kAXValueAttribute) != want {
    AXUIElementPerformAction(b, kAXPressAction as CFString)
  }
  Thread.sleep(forTimeInterval: 0.3)
case "checks":
  for b in all(w, role: "AXCheckBox") {
    let t = str(b, kAXTitleAttribute).trimmingCharacters(in: .whitespaces)
    if !t.isEmpty { print("\(str(b, kAXValueAttribute))\t\(t)") }
  }
default:
  fail("unknown command \(cmd)")
}
