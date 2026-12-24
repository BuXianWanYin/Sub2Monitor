#!/bin/bash
# Device build only. The caller runs sync, check:mobile and the simulator smoke test.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BITRISE_DEPLOY_DIR:?Set BITRISE_DEPLOY_DIR to the output directory}"
fail() { echo "iOS IPA: $*" >&2; exit 1; }
[[ $(uname -s) == Darwin ]] || fail 'Requires macOS with Xcode.'
version=$(node -p 'require("./package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail 'Invalid package version.'
project=ios/App/App.xcodeproj
build=$(awk '/CURRENT_PROJECT_VERSION =/ {sub(/;$/, "", $3); print $3}' "$project/project.pbxproj" | sort -u)
[[ "$build" =~ ^[0-9]+$ ]] || fail 'Expected one shared iOS build number.'
archive="Sub2Monitor-$version-ios-arm64-unsigned.ipa"
work=$(mktemp -d "${TMPDIR:-/tmp}/sub2-ipa.XXXXXXXX")
trap 'rm -rf "$work"' EXIT

# Use separate DerivedData: an arm64 simulator binary is not an iPhone binary.
xcodebuild -project "$project" -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath "$work/Derived" -quiet ARCHS=arm64 ONLY_ACTIVE_ARCH=NO \
  CODE_SIGN_STYLE=Manual CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY= DEVELOPMENT_TEAM= PROVISIONING_PROFILE= PROVISIONING_PROFILE_SPECIFIER= build

verify_app() {
  local app=$1 plist="$1/Info.plist" bin="$1/App" platform commands markers
  [[ -x "$bin" && -s "$bin" ]] || fail 'Missing app executable.'
  [[ $(plutil -extract CFBundleExecutable raw -o - "$plist") == App ]] || fail 'Unexpected executable.'
  [[ $(plutil -extract CFBundleIdentifier raw -o - "$plist") == app.sub2monitor.mobile ]] || fail 'Wrong bundle ID.'
  [[ $(plutil -extract CFBundleShortVersionString raw -o - "$plist") == "$version" ]] || fail 'Wrong version.'
  [[ $(plutil -extract CFBundleVersion raw -o - "$plist") == "$build" ]] || fail 'Wrong build number.'
  [[ $(plutil -extract DTPlatformName raw -o - "$plist") == iphoneos ]] || fail 'Not an iphoneos app.'
  [[ $(lipo -archs "$bin") == arm64 ]] || fail 'Expected arm64 only.'
  markers=$(find "$app" \( -name _CodeSignature -o -name '*.mobileprovision' -o -name '*.provisionprofile' \) -print)
  [[ -z "$markers" ]] || fail 'Signature directory or provisioning profile found.'
  commands=$(xcrun otool -l "$bin")
  # LC_BUILD_VERSION: PLATFORM_IOS is 2, not PLATFORM_IOSSIMULATOR (7).
  platform=$(awk '$1 == "platform" {print $2}' <<< "$commands")
  [[ "$platform" == 2 || "$platform" == IOS ]] || fail 'Not an iOS device Mach-O.'
  [[ "$commands" != *LC_CODE_SIGNATURE* ]] || fail 'Signed executable.'
  bash ci/verify-ios-widget.sh "$app" iphoneos
  for asset in index.html app.js styles.css layout.css prism.css surface.css interaction.css billing-picker.css manage.css alerts-ux.css ux.css summary-ice.svg summary-emerald.svg; do
    [[ -s "dist/$asset" ]] && cmp "dist/$asset" "$app/public/$asset" || fail "Stale or missing $asset."
  done
}

built="$work/Derived/Build/Products/Release-iphoneos/App.app"
verify_app "$built"
mkdir "$work/Payload"
cp -R "$built" "$work/Payload/"
(
  cd "$work"
  zip -qryX "$archive" Payload
  unzip -tq "$archive"
  unzip -q "$archive" -d restored
  diff -qr Payload restored/Payload
)
verify_app "$work/restored/Payload/App.app"
(
  cd "$work"
  shasum -a 256 "$archive" > iOS-SHA256SUMS
  shasum -a 256 -c iOS-SHA256SUMS
)
mkdir -p "$BITRISE_DEPLOY_DIR"
mv "$work/$archive" "$work/iOS-SHA256SUMS" "$BITRISE_DEPLOY_DIR/"
echo "PASS: $archive (build $build), unsigned iphoneos arm64; Payload, MonitorWidget.appex and app.js verified."
