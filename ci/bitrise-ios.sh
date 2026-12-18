#!/bin/bash
# Run from this checkout after npm ci, npm test and npm run sync.
# Smoke-test a local simulator build. Export only the screenshot and test report.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BITRISE_DEPLOY_DIR:?Set BITRISE_DEPLOY_DIR to the output directory}"
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || { echo 'Requires an Apple Silicon Mac and Xcode.' >&2; exit 1; }
mkdir -p "$BITRISE_DEPLOY_DIR"
out=$(cd "$BITRISE_DEPLOY_DIR" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/sub2-ios.XXXXXXXX")
sim=''
cleanup() {
  if [[ $sim =~ ^[0-9A-Fa-f-]{36}$ ]]; then
    xcrun simctl shutdown "$sim" >/dev/null 2>&1 || true
    xcrun simctl delete "$sim" >/dev/null || true
  fi
  # Release Simulator DerivedData before starting the separate device build.
  if [[ "$work" == "${TMPDIR:-/tmp}"/sub2-ios.???????? ]]; then rm -rf "$work"; fi
}
trap cleanup EXIT
version=$(node -p 'require("./package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
xcodebuild -version
xcrun --sdk iphonesimulator --show-sdk-version
test -f ios/App/CapApp-SPM/Package.swift
test -f node_modules/@aparajita/capacitor-secure-storage/Package.swift
cmp dist/app.js ios/App/App/public/app.js
xcrun simctl list -j > "$work/simulators.json"
choice=$(node - "$work/simulators.json" <<'NODE'
const {runtimes,devices}=require(process.argv[2])
const list=runtimes.filter(r=>r.isAvailable&&r.identifier.includes('.iOS-')&&parseInt(r.version,10)>=15)
  .sort((a,b)=>b.version.localeCompare(a.version,'en',{numeric:true}))
for(const r of list){
  const fromDevices=devices[r.identifier]?.find(d=>d.isAvailable&&d.deviceTypeIdentifier?.includes('.iPhone-'))
  const phone=fromDevices?.deviceTypeIdentifier||r.supportedDeviceTypes?.find(d=>d.identifier?.includes('.iPhone-'))?.identifier
  if(phone){ console.log(phone+' '+r.identifier);process.exit(0) }
}
throw Error('No available iPhone runtime: select a Bitrise stack with iOS Simulators.')
NODE
)
read -r phone runtime <<< "$choice"
sim=$(xcrun simctl create "Sub2Monitor-$version-$$" "$phone" "$runtime")
[[ $sim =~ ^[0-9A-Fa-f-]{36}$ ]]
echo "Testing $phone on $runtime"
# No team, provisioning updates or physical devices. Xcode signs locally for Simulator.
xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator \
  -configuration Debug -destination "platform=iOS Simulator,id=$sim" \
  -derivedDataPath "$work/Derived" -quiet \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= ONLY_ACTIVE_ARCH=YES build
app="$work/Derived/Build/Products/Debug-iphonesimulator/App.app"
test -x "$app/App"
bundle=$(plutil -extract CFBundleIdentifier raw -o - "$app/Info.plist")
[[ "$bundle" == app.sub2monitor.mobile ]]
[[ $(plutil -extract CFBundleShortVersionString raw -o - "$app/Info.plist") == "$version" ]]
[[ $(plutil -extract DTPlatformName raw -o - "$app/Info.plist") == iphonesimulator ]]
lipo "$app/App" -verify_arch arm64
codesign --verify --deep "$app"
cmp dist/app.js "$app/public/app.js"
xcrun simctl bootstatus "$sim" -b
xcrun simctl install "$sim" "$app"
running=$(xcrun simctl launch "$sim" "$bundle")
pid=${running##*: }
[[ "$pid" =~ ^[0-9]+$ ]]
# Use local Vision on the fresh simulator only. A running process or a splash
# screen alone isn't evidence that the front-end reached the dashboard.
cat >"$work/check.swift" <<'SWIFT'
import Foundation
import Vision
let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.usesLanguageCorrection = false
req.recognitionLanguages = ["en-US", "zh-Hans"]
let screenshot = URL(fileURLWithPath: CommandLine.arguments[1])
try VNImageRequestHandler(url: screenshot, options: [:]).perform([req])
let text = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    .joined().lowercased().filter { $0.isLetter || $0.isNumber }
let title = text.contains("sub2monitor") || text.contains("subzmonitor")
let dashboard = ["rpm","可用","站点","添加","监控","演示"].contains { text.contains($0) }
exit(title && dashboard ? 0 : 1)
SWIFT
xcrun --sdk macosx swiftc "$work/check.swift" -o "$work/check-screen"
for round in 1 2 3; do
  sleep 5
  ps -p "$pid" -o command= | grep -F '/App.app/App' >/dev/null
  xcrun simctl io "$sim" screenshot "$out/iOS-start.png"
  if "$work/check-screen" "$out/iOS-start.png"; then break; fi
  if [[ $round == 3 ]]; then echo 'Check iOS-start.png: dashboard text not recognized.' >&2; exit 1; fi
done
ps -p "$pid" -o command= | grep -F '/App.app/App' >/dev/null
printf 'PASS: %s %s, %s %s, Simulator arm64\napp.js matches dist; installed, launched, dashboard OCR and process liveness passed.\n' \
  "$bundle" "$version" "$phone" "$runtime" | tee "$out/ios-smoke.txt"
