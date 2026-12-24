#!/usr/bin/env bash
# A release never falls back to the CI debug signer.
set -euo pipefail
apk=${1:?pass signed APK}
tools="$ANDROID_HOME/build-tools/36.0.0"
version=$(node -p 'require("./package.json").version')
code=$(awk '$1=="versionCode" {print $2}' android/app/build.gradle)
[[ "$code" =~ ^[0-9]+$ && "$GITHUB_REF_NAME" == "v$version" ]]
expected=$(cut -d' ' -f1 ci/android-release.sha256)
[[ "$expected" =~ ^[a-f0-9]{64}$ ]]
printf '%s  %s\n' "$expected" "$apk" | sha256sum -c -
"$tools/zipalign" -c -P 16 4 "$apk"
"$tools/apksigner" verify --verbose --print-certs "$apk" > "$RUNNER_TEMP/signer"
grep -Fx 'Number of signers: 1' "$RUNNER_TEMP/signer"
grep -Fx 'Signer #1 certificate SHA-256 digest: d5ec2ec4cee45c250f5ae2f39f1e828972c41cba51c7885c5b52b0bbce192e29' "$RUNNER_TEMP/signer"
"$tools/aapt" dump badging "$apk" > "$RUNNER_TEMP/flags"
grep -F "package: name='app.sub2monitor.mobile' versionCode='$code' versionName='$version'" "$RUNNER_TEMP/flags"
if grep -q 'application-debuggable' "$RUNNER_TEMP/flags"; then exit 1; fi
for asset in index.html app.js surface.css interaction.css measure.css manage.css alerts-ux.css ux.css billing-picker.css widget-picker.css summary-ice.svg summary-emerald.svg; do
  unzip -p "$apk" "assets/public/$asset" | cmp - "dist/$asset"
done
