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
    "users": 2, "available": 4, "today": 98.76, "lifetime": 123.45, "tokens": 3456789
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
precondition(second.summary.lifetime == 123.45 && second.sites.first?.lifetime == 123.45)
var previousSite = site
previousSite.removeValue(forKey: "lifetime")
let previous = try decode([previousSite])
precondition(previous != nil && previous?.sites.first?.lifetime == nil)
var badSite = site
badSite["lifetime"] = -1
let invalid = try decode([badSite])
precondition(invalid == nil)
print("PASS: lifetime, Build 28 decoding and invalid amount rejection.")
let duplicate = try decode([site, site])
precondition(duplicate == nil)
var tooLong = site
tooLong["points"] = Array(repeating: 0, count: 73)
let oversized = try decode([tooLong])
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
precondition(WidgetPresentation.loneSite(summary: second.summary, rows: second.sites)?.id == second.sites.first?.id)
precondition(WidgetPresentation.loneSite(summary: second.summary, rows: []) == nil)
precondition(WidgetPresentation.loneSite(summary: second.summary, rows: second.sites + second.sites) == nil)
var partial = sample
partial["total"] = 3
partial["sites"] = [site]
guard let interrupted = WidgetData.decode(try JSONSerialization.data(withJSONObject: partial), now: now) else { fatalError("Valid partial sample rejected") }
precondition(WidgetPresentation.loneSite(summary: interrupted.summary, rows: interrupted.sites) == nil)
precondition(WidgetPresentation.latency(12_140) == "12.14s")
precondition(WidgetPresentation.latency(999) == "999ms")
precondition(WidgetPresentation.latency(1_000) == "1s")
precondition(WidgetPresentation.latency(nil) == "—")
print("PASS: single-site layout, multi-site outage, TTFT scaling and missing data.")
var single = site
single["points"] = [2]
var lone = sample
lone["points"] = [2]
lone["sites"] = [single]
guard let dotOnly = WidgetData.decode(try JSONSerialization.data(withJSONObject: lone), now: now),
      let aggregateLine = try decode([single]) else { fatalError("Invalid first sample") }
var readiness = WidgetTrendReadiness()
precondition(!readiness.update(dotOnly, now: now))
precondition(readiness.update(aggregateLine, now: now))
precondition(readiness.update(second, now: now))
precondition(!readiness.update(second, now: now))
precondition(!readiness.update(nil, now: now))
precondition(readiness.update(second, now: now))
precondition(!readiness.update(second, now: now.addingTimeInterval(180)))
var equalPair = single
equalPair["points"] = [2, 2]
lone["sites"] = [equalPair]
guard let flat = WidgetData.decode(try JSONSerialization.data(withJSONObject: lone), now: now)
    else { fatalError("Invalid repeated count") }
precondition(readiness.update(flat, now: now))
print("PASS: first drawable trend, flat line, restart, privacy wipe and duplicate throttling.")

// Build 32: layout follows the configured roster, not just its online subset.
do {
    var rowB = site
    rowB["id"] = String(repeating: "b", count: 32)
    rowB["name"] = "B"
    var rowC = rowB
    rowC["id"] = String(repeating: "c", count: 32)
    rowC["name"] = "C"
    let offlineB: [String: Any] = [
        "id": String(repeating: "b", count: 32), "name": "B", "color": "#67aaff",
        "online": 0, "total": 1, "minutes": 15, "points": [Int]()
    ]
    func roster32(_ online: Int, _ total: Int, _ rows: [[String: Any]]) throws -> WidgetData {
        var root = sample
        root["online"] = online
        root["total"] = total
        root["sites"] = rows
        let bytes = try JSONSerialization.data(withJSONObject: root)
        guard let decoded = WidgetData.decode(bytes, now: now) else {
            fatalError("Build 32: rejected fixture \(online)/\(total), \(rows.count) rows")
        }
        return decoded
    }
    let one = try roster32(1, 1, [site])
    precondition(WidgetPresentation.largeLayout(summary: one.summary, rows: one.sites) == .single)
    let both = try roster32(2, 2, [site, rowB])
    let secondOffline = try roster32(1, 2, [site, offlineB])
    let firstOffline = try roster32(1, 2, [offlineB, site])
    for pair in [both, secondOffline, firstOffline] {
        precondition(WidgetPresentation.largeLayout(summary: pair.summary, rows: pair.sites) == .double,
                     "Two configured stations require two cards, even during an outage")
    }
    let fallback = [
        try roster32(3, 3, [site, rowB, rowC]),
        try roster32(2, 3, [site, offlineB, rowC]),
        try roster32(2, 3, [site, rowB]),
        try roster32(1, 3, [site]),
        try roster32(1, 2, [site]),
        try roster32(2, 2, []),
        try roster32(1, 1, []),
        try roster32(1, 1, [offlineB]),
        try roster32(1, 1, [site, offlineB]),
        try roster32(2, 2, [site, offlineB, rowC])
    ]
    for view in fallback {
        precondition(WidgetPresentation.largeLayout(summary: view.summary, rows: view.sites) == .stacked,
                     "Unexpected layout for \(view.summary.online)/\(view.summary.total), \(view.sites.count) rows")
    }
    print("PASS: Build 32 large layout — single, paired, either station offline, three stations and mismatched rows.")
}

do {
    let id = String(repeating: "ab", count: 16)
    let link = WidgetSiteRoute.destination(id)!
    precondition(WidgetSiteRoute.siteID(link) == id && !WidgetPolicy.isManualRefresh(link))
    precondition(WidgetSiteRoute.destination(nil) == nil)
    precondition(WidgetSiteRoute.destination("all") == nil)
    for invalid in ["sub2monitor://refresh", "sub2monitor://site/short", "https://site/" + id,
                    "sub2monitor://site/" + id.uppercased(), "sub2monitor://site/" + id + "?x=1",
                    "sub2monitor://site/" + id + "/edit", "sub2monitor://site/" + id + "#fragment"] {
        precondition(WidgetSiteRoute.siteID(URL(string: invalid)!) == nil)
    }
    print("PASS: site link round trip, separate refresh action and malformed link rejection.")
}

SWIFT
cat tests/ios-widget-refresh.swift >> "$work/main.swift"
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
  const tablet=devices[r.identifier]?.find(d=>d.isAvailable&&d.deviceTypeIdentifier?.includes('.iPad-'))?.deviceTypeIdentifier ||
    r.supportedDeviceTypes?.find(d=>d.identifier?.includes('.iPad-'))?.identifier
  if(phone&&tablet){ console.log(phone+' '+tablet+' '+r.identifier);process.exit(0) }
}
throw Error('No shared iPhone/iPad runtime: select a stack with iOS 17+ Simulators for the WidgetKit extension.')
NODE
)
read -r phone tablet runtime <<< "$choice"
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
for asset in index.html app.js styles.css layout.css prism.css surface.css interaction.css billing-picker.css manage.css alerts-ux.css ux.css summary-ice.svg summary-emerald.svg; do
  cmp "dist/$asset" "$app/public/$asset"
done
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
: > "$out/ios-smoke.txt"
smoke() {
  local platform=$1 device=$2 running pid round
  xcrun simctl bootstatus "$sim" -b
  xcrun simctl install "$sim" "$app"
  # A booted iPad can still be bringing up WebKit. Give the dashboard time,
  # then relaunch once on this disposable simulator. Never accept a blank frame.
  local attempt ready=0
  for attempt in 1 2; do
    running=$(xcrun simctl launch --terminate-running-process "$sim" "$bundle")
    pid=${running##*: }
    [[ "$pid" =~ ^[0-9]+$ ]]
    for round in {1..12}; do
      sleep 5
      ps -p "$pid" -o command= | grep -F '/App.app/App' >/dev/null || {
        echo "::error::$platform application terminated during startup"
        return 1
      }
      xcrun simctl io "$sim" screenshot "$out/$platform-start.png"
      if "$work/check-screen" "$out/$platform-start.png"; then
        ready=1
        echo "::notice::$platform dashboard confirmed by OCR (launch $attempt, sample $round)"
        break
      fi
    done
    if [[ $ready == 1 ]]; then break; fi
  done
  if [[ $ready != 1 ]]; then
    echo "::error::$platform dashboard was not recognized after two launches"
    return 1
  fi
  ps -p "$pid" -o command= | grep -F '/App.app/App' >/dev/null
  printf 'PASS: %s %s, %s %s, Simulator arm64\nEmbedded MonitorWidget.appex verified; app.js matches dist; installed, launched, dashboard OCR and process liveness passed.\n' \
    "$bundle" "$version" "$device" "$runtime" | tee -a "$out/ios-smoke.txt"
}
smoke iOS "$phone"
# Only delete the disposable simulator created for this run.
xcrun simctl shutdown "$sim"
xcrun simctl delete "$sim"
sim=''
sim=$(xcrun simctl create "Sub2Monitor-iPad-$version-$$" "$tablet" "$runtime")
[[ $sim =~ ^[0-9A-Fa-f-]{36}$ ]]
smoke iPadOS "$tablet"
