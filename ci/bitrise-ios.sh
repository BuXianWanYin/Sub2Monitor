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
# Test the same Codable type linked by both targets without opening an App Group.
cat > "$work/main.swift" <<'SWIFT'
import Foundation
let now = Date(timeIntervalSince1970: 1800000000)
let sample: [String: Any] = [
    "online": 1, "total": 1, "at": 1800000000000, "minutes": 15, "points": [0, 4, 2],
    "codes": [429, 529], "values": [4, NSNull()] as [Any], "coverage": [1, 0],
    "limits": [2, NSNull()] as [Any], "extra": "discard-me",
    "users": 2, "available": 4, "today": 98.76, "tokens": 3456789
]
var site = sample
site["id"] = String(repeating: "a", count: 32)
site["color"] = "#67aaff"
site["name"] = "https://discard-me.invalid"
func decode(_ sites: [[String: Any]]) throws -> WidgetData? {
    var root = sample
    root["sites"] = sites
    return WidgetData.decode(try JSONSerialization.data(withJSONObject: root), now: now)
}
guard let first = try decode([site]) else { fatalError("Valid sample rejected") }
let stored = try JSONEncoder().encode(first)
precondition(!String(decoding: stored, as: UTF8.self).contains("discard-me"))
guard let second = WidgetData.decode(stored, now: now) else { fatalError("Round trip failed") }
precondition(second.sites.count == 1 && second.summary.values == [4, nil])
let duplicate = try decode([site, site])
precondition(duplicate == nil)
site["points"] = Array(repeating: 0, count: 73)
let oversized = try decode([site])
precondition(oversized == nil)
print("PASS: shared widget model round trip, redaction and bounds.")
typealias State = MonitorActivityAttributes.ContentState
let live = State(second.summary)
precondition(live.sampledAt == now && live.online == 1 && live.total == 1 && live.users == 2)
let encoded = try JSONEncoder().encode(live)
let keys = Set((try JSONSerialization.jsonObject(with: encoded) as! [String: Any]).keys)
precondition(keys == ["online", "total", "users", "available", "sampledAt", "minutes", "points"])
precondition(encoded.count < 4096)
precondition(State(second.sites[0]) == State(nil))
precondition(State(nil).sampledAt == nil && State(nil).points.isEmpty)
precondition(!WidgetPolicy.isFresh(nil, now: now))
precondition(WidgetPolicy.isFresh(now.addingTimeInterval(-179), now: now))
precondition(!WidgetPolicy.isFresh(now.addingTimeInterval(-180), now: now))
precondition(!WidgetPolicy.isFresh(now.addingTimeInterval(6), now: now))
precondition(WidgetPolicy.isManualRefresh(URL(string: "sub2monitor://refresh")!))
for other in ["sub2monitor://refresh?x=1", "sub2monitor://refresh#x", "sub2monitor://refresh/site",
              "sub2monitor://user@refresh", "sub2monitor://refresh:80", "https://refresh", "sub2monitor://start"] {
    precondition(!WidgetPolicy.isManualRefresh(URL(string: other)!))
}
print("PASS: aggregate Live Activity payload, expiry and fixed refresh URL.")
SWIFT
xcrun --sdk macosx swiftc ios/App/Shared/WidgetData.swift ios/App/App/LiveMonitor.swift "$work/main.swift" -o "$work/check-widget-data"
"$work/check-widget-data"
xcrun simctl list -j > "$work/simulators.json"
choice=$(node - "$work/simulators.json" <<'NODE'
const {runtimes,devices}=require(process.argv[2])
const list=runtimes.filter(r=>r.isAvailable&&r.identifier.includes('.iOS-')&&parseInt(r.version,10)>=17)
  .sort((a,b)=>b.version.localeCompare(a.version,'en',{numeric:true}))
for(const r of list){
  const fromDevices=devices[r.identifier]?.find(d=>d.isAvailable&&d.deviceTypeIdentifier?.includes('.iPhone-'))
  const phone=fromDevices?.deviceTypeIdentifier||r.supportedDeviceTypes?.find(d=>d.identifier?.includes('.iPhone-'))?.identifier
  if(phone){ console.log(phone+' '+r.identifier);process.exit(0) }
}
throw Error('No iPhone runtime: select a stack with iOS 17+ Simulators for the WidgetKit extension.')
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
bash ci/verify-ios-widget.sh "$app" iphonesimulator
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
printf 'PASS: %s %s, %s %s, Simulator arm64\nEmbedded MonitorWidget.appex verified; app.js matches dist; installed, launched, dashboard OCR and process liveness passed.\n' \
  "$bundle" "$version" "$phone" "$runtime" | tee "$out/ios-smoke.txt"
