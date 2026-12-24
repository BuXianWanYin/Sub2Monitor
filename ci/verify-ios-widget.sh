#!/bin/bash
# From repo root. Verify the embedded product, not a sibling in DerivedData.
set -euo pipefail
app=${1:?Expected path to App.app}
platform=${2:?Expected iphonesimulator or iphoneos}
ext="$app/PlugIns/MonitorWidget.appex"
bin="$ext/MonitorWidget"
fail() { echo "MonitorWidget: $*" >&2; exit 1; }
check() {
  local actual
  actual=$(plutil -extract "$2" raw -o - "$1/Info.plist")
  [[ "$actual" == "$3" ]] || fail "$2: expected $3, got $actual."
}
[[ -x "$bin" && -s "$bin" ]] || fail 'Missing embedded WidgetKit executable.'
check "$app" MinimumOSVersion 15.0
check "$app" NSSupportsLiveActivities true
check "$app" CFBundleURLTypes.0.CFBundleURLSchemes.0 sub2monitor
check "$ext" MinimumOSVersion 17.0
check "$ext" DTPlatformName "$platform"
check "$ext" CFBundleIdentifier app.sub2monitor.mobile.MonitorWidget
check "$ext" CFBundleExecutable MonitorWidget
check "$ext" CFBundlePackageType 'XPC!'
check "$ext" NSExtension.NSExtensionPointIdentifier com.apple.widgetkit-extension
for key in CFBundleShortVersionString CFBundleVersion; do
  check "$ext" "$key" "$(plutil -extract "$key" raw -o - "$app/Info.plist")"
done
for target in App MonitorWidget; do
  ent="ios/App/$target/$target.entitlements"
  group=$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.application-groups:0' "$ent")
  [[ "$group" == group.app.sub2monitor.mobile ]] || fail "Wrong App Group for $target."
done
protection=$(/usr/libexec/PlistBuddy -c 'Print :com.apple.developer.default-data-protection' ios/App/MonitorWidget/MonitorWidget.entitlements)
[[ "$protection" == NSFileProtectionComplete ]] || fail 'Missing widget file protection.'
arch=arm64
if [[ "$platform" == iphonesimulator ]]; then arch=x86_64; fi
lipo "$bin" -verify_arch "$arch"
case "$platform" in
  iphonesimulator)
    codesign --verify "$ext"
    ;;
  iphoneos)
    [[ $(lipo -archs "$bin") == arm64 ]] || fail 'Expected arm64 only.'
    commands=$(xcrun otool -l "$bin")
    machPlatform=$(awk '$1 == "platform" {print $2}' <<< "$commands")
    [[ "$machPlatform" == 2 || "$machPlatform" == IOS ]] || fail 'Not an iOS device Mach-O.'
    [[ "$commands" != *LC_CODE_SIGNATURE* ]] || fail 'Unexpected signature in unsigned build.'
    ;;
  *) fail "Unexpected platform $platform." ;;
esac
echo "PASS: embedded MonitorWidget.appex ($platform $arch), Live Activities flag, refresh scheme, versions, extension point and source entitlements."
