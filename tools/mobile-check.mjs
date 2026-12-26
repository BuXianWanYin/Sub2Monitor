// Run after npm run build && npx cap sync. Verifies packaging inputs, not runtime.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const text = name => readFile(name, 'utf8')
const config = JSON.parse(await text('capacitor.config.json'))
const ios = 'ios/App/App'
const android = 'android/app/src/main/assets'
const configName = '/capacitor.config.json'

for (const nativeDir of [android, ios]) {
  const native = JSON.parse(await text(nativeDir + configName))
  assert.equal(native.appId, config.appId)
  assert.equal(native.loggingBehavior, 'none')
  assert.equal(native.server.cleartext, false)
  assert.equal(native.ios.webContentsDebuggingEnabled, false)
  assert.equal(native.android.webContentsDebuggingEnabled, false)
  for (const name of ['index.html', 'app.js', 'styles.css', 'icon.png', 'summary-ice.svg', 'summary-emerald.svg', 'layout.css', 'board.css', 'glass-select.css', 'widget-picker.css','stations.css','ocean.css','prism.css','surface.css','measure.css','error-options.css','interaction.css','billing-picker.css','manage.css','alerts-ux.css','ux.css','theme.js','board-glass.css','dialog-glass.css']) {
    const expected = await readFile(config.webDir + '/' + name)
    const actual = await readFile(nativeDir + '/public/' + name)
    assert.ok(actual.equals(expected), nativeDir + ' is out of date; sync again: ' + name)
  }
}
const androidPlugins=JSON.parse(await text(android + '/capacitor.plugins.json'))
assert.ok(androidPlugins.some(p=>p.pkg==='@aparajita/capacitor-secure-storage'))
assert.ok(JSON.parse(await text(ios + configName)).packageClassList.includes('SecureStorage'))
const spm = await text('ios/App/CapApp-SPM/Package.swift')
const pluginPath=spm.match(/path:\s*"([^"]+@aparajita\/capacitor-secure-storage)"/)
assert.ok(pluginPath, 'Missing Keychain Swift package reference')
assert.equal(resolve('ios/App/CapApp-SPM', pluginPath[1]), resolve('node_modules/@aparajita/capacitor-secure-storage'))
assert.match(await text('android/app/src/main/AndroidManifest.xml'), /android:allowBackup="false"/)
assert.match(await text('android/app/src/main/AndroidManifest.xml'), /android:usesCleartextTraffic="false"/)
console.log('PASS: iOS/Android web bundles, secure-storage native registrations, SPM dependency path and platform configuration')
