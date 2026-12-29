#!/bin/zsh
# nikkei-local://<YYYY-MM-DD>/<記事 ID> → <repo>/local/<YYYY-MM-DD>/<記事 ID>.html をブラウザで開く
# nikkei-local://<YYYY-MM-DD>           → <repo>/local/<YYYY-MM-DD>/index.html（その日の見出し一覧）
#   open.sh <url> <ブラウザのアプリのパス>
set -eu
url="$1"; browser="$2"
LOCAL="${0:A:h:h:h}/local"
rest="${url#nikkei-local://}"
rest="${rest//\#//}"            # 以前の形式 <date>#<id> も受け付ける
date="${rest%%/*}"
id=""; [[ "$rest" == */* ]] && id="${${rest#*/}%/}"
# 想定外の文字が来たら開かない（リンクを書くのは build.mjs だけ）
[[ "$date" =~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' ]] || date=""
[[ "$id" =~ '^a[0-9a-f]{10}$' ]] || id=""
file="$LOCAL/index.html"
if [[ -n "$date" && -n "$id" && -f "$LOCAL/$date/$id.html" ]]; then file="$LOCAL/$date/$id.html"
elif [[ -n "$date" && -f "$LOCAL/$date/index.html" ]]; then file="$LOCAL/$date/index.html"; fi
open -a "$browser" "file://$file"
