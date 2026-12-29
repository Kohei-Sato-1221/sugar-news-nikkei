import Cocoa
import ApplicationServices
func attr(_ el: AXUIElement, _ name: String) -> AnyObject? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil }
func children(_ el: AXUIElement) -> [AXUIElement] { (attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func s(_ el: AXUIElement, _ n: String) -> String { attr(el, n).map { "\($0)".replacingOccurrences(of: "\n", with: " ").prefix(60).description } ?? "" }
let app = NSRunningApplication.runningApplications(withBundleIdentifier: "jp.co.rakuten-sec.MarketSpeed").first!
func dump(_ el: AXUIElement, _ d: Int) {
  if d > 14 { return }
  let r = s(el, kAXRoleAttribute)
  if r == "AXWebArea" { print(String(repeating: " ", count: d) + "AXWebArea url=" + s(el, "AXURL")); return }
  let line = [r, s(el, kAXSubroleAttribute), "t=" + s(el, kAXTitleAttribute), "v=" + s(el, kAXValueAttribute), "d=" + s(el, kAXDescriptionAttribute), "id=" + s(el, kAXIdentifierAttribute)].joined(separator: " ")
  print(String(repeating: " ", count: d) + line)
  for c in children(el) { dump(c, d + 1) }
}
dump(AXUIElementCreateApplication(app.processIdentifier), 0)
