#!/bin/zsh
# nikkei-local://<YYYY-MM-DD>#<記事 ID> → <repo>/local/<YYYY-MM-DD>.html#<記事 ID> をブラウザで開く
#   open.sh <url> <ブラウザのアプリのパス>
set -eu
url="$1"; browser="$2"
LOCAL="${0:A:h:h:h}/local"
rest="${url#nikkei-local://}"
date="${${rest%%#*}%/}"
frag=""; [[ "$rest" == *"#"* ]] && frag="${rest#*#}"
# 想定外の文字が来たら開かない（リンクを書くのは build.mjs だけ）
[[ "$date" =~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' ]] || date=""
[[ "$frag" =~ '^a[0-9a-f]{10}$' ]] || frag=""
file="$LOCAL/$date.html"
[[ -n "$date" && -f "$file" ]] || { file="$LOCAL/index.html"; frag=""; }
open -a "$browser" "file://$file${frag:+#$frag}"
