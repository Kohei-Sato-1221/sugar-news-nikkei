// t21.nikkei.co.jp の AXWebArea 以下のツリーを出力する（role / subrole / title / value / desc）
import Cocoa
import ApplicationServices

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
  var v: CFTypeRef?
  return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
}
func children(_ el: AXUIElement) -> [AXUIElement] { (attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func s(_ el: AXUIElement, _ n: String) -> String {
  guard let v = attr(el, n) else { return "" }
  let str = "\(v)".replacingOccurrences(of: "\n", with: "⏎")
  return str.count > 120 ? String(str.prefix(120)) + "…" : str
}
guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "jp.co.rakuten-sec.MarketSpeed").first else { exit(1) }
let root = AXUIElementCreateApplication(app.processIdentifier)
var target: AXUIElement?
func find(_ el: AXUIElement, _ d: Int) {
  if target != nil || d > 40 { return }
  if s(el, kAXRoleAttribute) == "AXWebArea", s(el, "AXURL").contains("t21.nikkei") { target = el; return }
  for c in children(el) { find(c, d + 1) }
}
find(root, 0)
guard let t = target else { print("no telecon webarea"); exit(1) }
let maxDepth = Int(CommandLine.arguments.dropFirst().first ?? "60") ?? 60
func dump(_ el: AXUIElement, _ d: Int) {
  if d > maxDepth { return }
  let line = [s(el, kAXRoleAttribute), s(el, kAXSubroleAttribute), "t=" + s(el, kAXTitleAttribute), "v=" + s(el, kAXValueAttribute), "d=" + s(el, kAXDescriptionAttribute), "id=" + s(el, "AXDOMIdentifier")].joined(separator: " ")
  print(String(repeating: " ", count: d) + line)
  for c in children(el) { dump(c, d + 1) }
}
dump(t, 0)
