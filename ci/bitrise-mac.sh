#!/bin/bash
# Run after npm ci and npm test on a Bitrise Mac.
# Local ad-hoc development signing only. No publishing or Apple account required.
set -euo pipefail
cd "$(dirname "$0")/.."
die() { echo "Sub2Monitor macOS: $*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin ]] || die "a macOS runner is required"
: "${BITRISE_DEPLOY_DIR:?Set BITRISE_DEPLOY_DIR to the artifact directory}"
mkdir -p "$BITRISE_DEPLOY_DIR"
deploy=$(cd "$BITRISE_DEPLOY_DIR" && pwd -P)
host=$(uname -m)
case "${MAC_ARCH:-$host}" in
  arm64) target=arm64; mach=arm64 ;;
  x64|x86_64) target=x64; mach=x86_64 ;;
  *) die "MAC_ARCH must be arm64 or x64" ;;
esac
if [[ "$host" != "$mach" ]]; then
  [[ "$host" == arm64 && "$mach" == x86_64 ]] && arch -x86_64 /usr/bin/true ||
    die "use a native runner or one with Rosetta already installed for x64 testing"
fi
for app in hdiutil codesign lipo shasum node npm; do
  command -v "$app" >/dev/null || die "$app not found"
done
version=$(node -p 'require("./package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "unexpected package version"

work=$(mktemp -d "${TMPDIR:-/tmp}/sub2mac.XXXXXX")
work=$(cd "$work" && pwd -P)
mount="$work/volume"
mkdir "$mount"
# Keep the image and tests private until both smoke checks have passed.
unset CSC_LINK CSC_NAME CSC_KEY_PASSWORD APPLE_ID APPLE_ID_PASSWORD APPLE_APP_SPECIFIC_PASSWORD
unset APPLE_API_KEY APPLE_API_KEY_ID APPLE_API_ISSUER APPLE_KEYCHAIN_PROFILE
export CSC_IDENTITY_AUTO_DISCOVERY=false
npm run dist:mac -- "--$target" --config.mac.identity=- "--config.directories.output=$work/build"
images=("$work"/build/*.dmg)
[[ ${#images[@]} -eq 1 && -s "${images[0]}" ]] || die "expected exactly one nonempty DMG"
image=${images[0]}
hdiutil verify "$image"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$image"
trap 'hdiutil detach "$mount" || echo "Could not unmount the test DMG" >&2' EXIT
bundle="$mount/Sub2Monitor.app"
exe="$bundle/Contents/MacOS/Sub2Monitor"
[[ -x "$exe" && -s "$bundle/Contents/Resources/app.asar" ]] || die "image lacks the packaged app"
lipo -verify_arch "$mach" "$exe"
codesign --verify --deep --strict "$bundle"
codesign --display --verbose=4 "$bundle" 2>&1 | grep -Fx 'Signature=adhoc' || die "expected an ad-hoc app signature"

for mode in clean demo; do
  run="$work/$mode"
  mkdir "$run"
  # main.cjs uses PORTABLE_EXECUTABLE_DIR/artifacts even for macOS.
  node - "$exe" "$run" "$mode" <<'NODE'
const {spawnSync} = require('node:child_process')
const {readFileSync} = require('node:fs')
const assert = require('node:assert/strict')
const [exe,run,mode] = process.argv.slice(2)
const args = mode === 'demo' ? ['--smoke-test','--demo'] : ['--smoke-test']
const child = spawnSync(exe,args,{
  cwd:run, timeout:55000, stdio:'inherit',
  env:{...process.env, PORTABLE_EXECUTABLE_DIR:run}
})
if(child.error) throw child.error
assert.equal(child.status,0,'packaged '+mode+' smoke test failed')
const result = JSON.parse(readFileSync(run+'/artifacts/desktop-smoke.json','utf8'))
assert.deepEqual(result,{ok:true,state:'ready',platform:'darwin',demo:mode==='demo',isolated:true})
console.log('Verified packaged '+mode+' dashboard, widgets and notice window')
NODE
done

hdiutil detach "$mount"
trap - EXIT
name="Sub2Monitor-$version-mac-$target.dmg"
prefix="mac-$target"
cp "$image" "$deploy/$name"
for mode in clean demo; do
  cp "$work/$mode/artifacts/desktop-smoke.json" "$deploy/$prefix-$mode.json"
done
(
  cd "$deploy"
  shasum -a 256 "$name" "$prefix-clean.json" "$prefix-demo.json" > "$prefix-SHA256SUMS"
  shasum -a 256 -c "$prefix-SHA256SUMS"
)
echo "Verified $name (development build; not notarized)"
