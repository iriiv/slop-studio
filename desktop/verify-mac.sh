#!/bin/bash
# Verify what users will copy from the image, including nested Electron helpers.
set -euo pipefail
image=${1:?Pass a DMG path}
mount=$(mktemp -d)
attached=false
cleanup() {
  if [[ $attached == true ]]; then
    hdiutil detach "$mount" -quiet
  fi
  rmdir "$mount"
}
trap cleanup EXIT
hdiutil verify "$image"
hdiutil attach "$image" -readonly -nobrowse -mountpoint "$mount" -quiet
attached=true
app="$mount/Slop Studio.app"
codesign --verify --deep --strict --verbose "$app"
if [[ ${2:-} == --distribution ]]; then
  xcrun stapler validate "$app"
  spctl --assess --type execute --verbose "$app"
fi
if [[ ${2:-} == --install-local ]]; then
  # This is an explicit update of a locally built preview. CI never installs apps.
  bash "$(dirname "$0")/install-mac.sh" "$app"
fi
