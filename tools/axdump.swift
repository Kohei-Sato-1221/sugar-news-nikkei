// MARKETSPEED の AX ツリーから AXWebArea を探し、URL・タイトル・本文の一部を出す
import Cocoa
import ApplicationServices

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
  var v: CFTypeRef?
  return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
}
func children(_ el: AXUIElement) -> [AXUIElement] { (attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func role(_ el: AXUIElement) -> String { (attr(el, kAXRoleAttribute) as? String) ?? "" }

guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "jp.co.rakuten-sec.MarketSpeed").first else { print("not running"); exit(1) }
let root = AXUIElementCreateApplication(app.processIdentifier)
var areas: [AXUIElement] = []
func walk(_ el: AXUIElement, _ d: Int) {
  if d > 40 { return }
  if role(el) == "AXWebArea" { areas.append(el); return }
  for c in children(el) { walk(c, d + 1) }
}
walk(root, 0)
for a in areas {
  let url = attr(a, "AXURL").map { "\($0)" } ?? "-"
  let title = (attr(a, kAXTitleAttribute) as? String) ?? "-"
  var names: CFArray?
  AXUIElementCopyAttributeNames(a, &names)
  print("== WebArea title=\(title) url=\(url)")
  print("   attrs=\((names as? [String])?.joined(separator: ",") ?? "")")
}
