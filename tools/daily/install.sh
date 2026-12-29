#!/bin/zsh
# 毎日 9:10（Mac のタイムゾーン）に tools/daily/nikkei-today.command をターミナルで開くよう launchd に登録する。
# 時刻を変えるとき: HOUR=8 MINUTE=30 tools/daily/install.sh
# やめるとき: tools/daily/install.sh --uninstall
set -e
label=com.sugar.nikkei-today
plist="$HOME/Library/LaunchAgents/$label.plist"
cmd="${0:A:h}/nikkei-today.command"
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
if [[ "$1" == "--uninstall" ]]; then rm -f "$plist"; echo "removed $label"; exit 0; fi
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/sugar-nikkei"
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array>
    <string>/usr/bin/open</string><string>-a</string><string>Terminal</string><string>$cmd</string>
  </array>
  <key>StartCalendarInterval</key><dict>
    <key>Hour</key><integer>${HOUR:-9}</integer><key>Minute</key><integer>${MINUTE:-10}</integer>
  </dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/sugar-nikkei/launchd.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/sugar-nikkei/launchd.log</string>
</dict></plist>
PLIST
plutil -lint "$plist" >/dev/null
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "installed $label: every day at ${HOUR:-9}:$(printf %02d ${MINUTE:-10}) -> $cmd"
