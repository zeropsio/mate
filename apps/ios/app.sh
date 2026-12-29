#!/bin/bash
# The iPhone app on a phone, and in TestFlight. From any directory:
#
#   apps/ios/app.sh phone <device>    build, install and start it on a phone on the cable; the phone
#                                     has Developer Mode on, and trusts the developer once
#   apps/ios/app.sh testflight        build and upload it; Apple mails the testers
#
# Both sign with the team in the untracked Signing.local.xcconfig (DEVELOPMENT_TEAM = …, and a
# MATE_BUNDLE_ID of its own for any team but the publisher's). A team without the paid Apple
# membership also puts an empty MATE_ENTITLEMENTS = there, and its app has no notifications.
# testflight needs the paid membership, the app made once in App Store Connect, and an App Store
# Connect API key named by
#   ASC_KEY_FILE (the .p8, kept outside the repository), ASC_KEY_ID, ASC_ISSUER_ID
set -euo pipefail
cd "$(dirname "$0")"

build() {
  local log=build/$1.log
  mkdir -p build
  xcodebuild -project ZeropsMate.xcodeproj -scheme ZeropsMate -configuration Release \
    -destination generic/platform=iOS -derivedDataPath build/derived -allowProvisioningUpdates \
    "${@:2}" "$1" >"$log" 2>&1 || {
    grep -E "error:" "$log" | sort -u >&2 || tail -20 "$log" >&2
    exit 1
  }
}

case "${1:-}" in
phone)
  device=${2:?"name the phone: xcrun devicectl list devices"}
  build build
  app=build/derived/Build/Products/Release-iphoneos/ZeropsMate.app
  id=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
  ends=$(security cms -D -i "$app/embedded.mobileprovision" | plutil -extract ExpirationDate raw -)
  echo "Signed until $ends: after that it opens again only once it is installed again."
  xcrun devicectl device install app --device "$device" "$app"
  xcrun devicectl device process launch --terminate-existing --device "$device" "$id"
  ;;
testflight)
  : "${ASC_KEY_FILE:?}" "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}"
  key=(-authenticationKeyPath "$ASC_KEY_FILE" -authenticationKeyID "$ASC_KEY_ID"
    -authenticationKeyIssuerID "$ASC_ISSUER_ID")
  # Every upload needs a higher build number than the last.
  build archive -archivePath build/Mate.xcarchive "${key[@]}" \
    CURRENT_PROJECT_VERSION="$(date -u +%Y%m%d%H%M)"
  plutil -create xml1 build/upload.plist
  plutil -insert method -string app-store-connect build/upload.plist
  plutil -insert destination -string upload build/upload.plist
  xcodebuild -exportArchive -archivePath build/Mate.xcarchive -exportPath build/export \
    -exportOptionsPlist build/upload.plist -allowProvisioningUpdates "${key[@]}"
  ;;
*)
  sed -n '2,14s/^# \{0,1\}//p' "$0"
  exit 2
  ;;
esac
