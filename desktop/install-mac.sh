#!/bin/bash
# Called with the verified bundle from a locally built disk image.
set -euo pipefail
source_app=${1:?Pass a verified Slop Studio.app}
target="/Applications/Slop Studio.app"
check_identity() {
  [[ ! -L "$1" && $(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$1/Contents/Info.plist") == com.iriiv.slopstudio ]]
}
check_identity "$source_app"
if [[ -e "$target" || -L "$target" ]]; then check_identity "$target"; fi

# Stage on the destination volume so both renames stay on one file system.
stage=$(mktemp -d /Applications/.slop-update.XXXXXXXX)
cleanup() {
  if [[ -d "$stage/previous" && ! -e "$target" ]]; then mv "$stage/previous" "$target"; fi
  rm -rf "$stage/incoming.app"
  rmdir "$stage" || echo "Previous bundle kept in $stage/previous" >&2
}
trap cleanup EXIT
ditto "$source_app" "$stage/incoming.app"
codesign --verify --deep --strict "$stage/incoming.app"
running() { pgrep -f '^/Applications/Slop Studio\.app/Contents/MacOS/Slop Studio( |$)' >/dev/null; }
if running; then
  osascript -e 'tell application id "com.iriiv.slopstudio" to quit'
  for _ in {1..100}; do running || break; sleep 0.1; done
  if running; then echo "Slop Studio is still running." >&2; exit 1; fi
fi
if [[ -d "$target" ]]; then mv "$target" "$stage/previous"; fi
mv "$stage/incoming.app" "$target"
if ! open "$target" || ! (sleep 2; running); then
  mv "$target" "$stage/incoming.app"
  exit 1
fi
if [[ -d "$stage/previous" ]]; then
  backup="$stage/Slop Studio previous ${stage##*.}"
  mv "$stage/previous" "$backup"
  if command -v trash >/dev/null; then trash "$backup"
  else mv "$backup" "$HOME/.Trash/"; fi
fi
