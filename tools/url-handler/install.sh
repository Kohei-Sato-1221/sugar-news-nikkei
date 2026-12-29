#!/bin/zsh
# nikkei-local:// を開くアプリ（~/Applications/NikkeiLocal.app）をビルドして macOS に登録する。
# リポジトリの場所を変えたら、もう一度実行する。
set -eu
here="${0:A:h}"
app="$HOME/Applications/NikkeiLocal.app"
src="$(mktemp -t nikkei-local).applescript"
sed "s#__OPEN_SH__#$here/open.sh#" "$here/NikkeiLocal.applescript" > "$src"
mkdir -p "$HOME/Applications"
rm -rf "$app"
osacompile -o "$app" "$src"
plist="$app/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$plist"; }
for k in CFBundleIdentifier LSUIElement CFBundleURLTypes; do pb "Delete :$k" 2>/dev/null || true; done
pb "Add :CFBundleIdentifier string com.sugar.nikkei-local"
pb "Add :LSUIElement bool true"
pb "Add :CFBundleURLTypes array"
pb "Add :CFBundleURLTypes:0 dict"
pb "Add :CFBundleURLTypes:0:CFBundleURLName string nikkei-local"
pb "Add :CFBundleURLTypes:0:CFBundleURLSchemes array"
pb "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string nikkei-local"
codesign --force --deep -s - "$app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
echo "installed: $app"
