#!/bin/zsh -l
# 毎朝 launchd がターミナルで開くスクリプト。Claude Code で /nikkei-today を対話の画面で動かす
# （ログイン・規約の同意が要るときはチャットに選択肢が出る。Market Speed を操作するので、ターミナルにアクセシビリティの許可が要る）
cd "${0:A:h}/../.." || exit 1
mkdir -p "$HOME/Library/Logs/sugar-nikkei"
echo "[$(date '+%F %T')] start" >> "$HOME/Library/Logs/sugar-nikkei/daily.log"
claude "/nikkei-today"
echo "[$(date '+%F %T')] end ($?)" >> "$HOME/Library/Logs/sugar-nikkei/daily.log"
