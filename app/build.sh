#!/bin/bash
# Builds «Agent Plainsight.app» with the Swift that comes with the Mac tools. The engine goes inside.
# Usage: app/build.sh            (goes to ~/Applications; another folder: app/build.sh <folder>)
set -eu
here="$(cd "$(dirname "$0")" && pwd -P)"; root="$(dirname "$here")"; to="${1:-$HOME/Applications}"
app="$to/Agent Plainsight.app"; id=io.github.agent-plainsight
command -v swiftc >/dev/null || { echo "The Mac developer tools are missing. Install them with: xcode-select --install"; exit 1; }
if [ -e "$app" ] && [ "$(/usr/bin/plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist" 2>/dev/null)" != "$id" ]; then echo "There is another thing at $app. Nothing was changed."; exit 1; fi
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
new="$work/new.app"; mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources" "$work/i.iconset" "$to"
swiftc -O -swift-version 5 -target "${CPU:-$(uname -m)}-apple-macos14.0" "$here/main.swift" -o "$new/Contents/MacOS/plainsight" -framework AppKit -framework WebKit -framework UserNotifications
cp "${ENGINE:-$("$root/bin/agent-plainsight" --where)}" "$new/Contents/MacOS/engine"
/usr/bin/sips -s format png -z 1024 1024 "$root/web/icon.svg" --out "$work/icon.png" >/dev/null
for s in 16 32 128 256 512; do
  /usr/bin/sips -z $s $s "$work/icon.png" --out "$work/i.iconset/icon_${s}x${s}.png" >/dev/null
  /usr/bin/sips -z $((s * 2)) $((s * 2)) "$work/icon.png" --out "$work/i.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns "$work/i.iconset" -o "$new/Contents/Resources/icon.icns"
p="$new/Contents/Info.plist"; /usr/bin/plutil -create xml1 "$p"
put() { /usr/bin/plutil -insert "$1" -string "$2" "$p"; }
put CFBundleIdentifier "$id"; put CFBundleName "Agent Plainsight"; put CFBundleExecutable plainsight; put CFBundlePackageType APPL
put CFBundleIconFile icon; put CFBundleShortVersionString "$(/usr/bin/plutil -extract version raw "$root/.claude-plugin/plugin.json")"; put LSMinimumSystemVersion 14.0
/usr/bin/plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$p"
/usr/bin/codesign -s - --force "$new/Contents/MacOS/engine" 2>/dev/null; /usr/bin/codesign -s - --force "$new" 2>/dev/null
rm -rf "$app"; mv "$new" "$app"; echo "Built: $app"
