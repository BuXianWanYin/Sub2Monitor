import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {ice, emerald} from '../tools/summary-art.mjs'
import {buildSummary} from '../src/ui/ocean.mjs'

test('overview artwork is local, finite and static, independent of the billing state', () => {
  for (const svg of [ice, emerald]) {
    assert.match(svg, /^<svg .*preserveAspectRatio="none"/)
    assert.doesNotMatch(svg, /NaN|Infinity|<(?:animate|script|image|foreignObject|filter)|\bhref=/i)
    assert.ok(Buffer.byteLength(svg) < 65536)
  }
  assert.notEqual(ice,emerald)
  assert.doesNotMatch(buildSummary(true), /summary-(?:ice|emerald)|<canvas|class="tide"/)
  assert.match(buildSummary(false), /class="tide"/)
})

test('desktop artwork has no input layer, both palettes have packaged assets', async () => {
  const read = path => readFile(new URL(path,import.meta.url),'utf8')
  const [css, build] = await Promise.all([read('../src/ui/surface.css'),read('../tools/build.mjs')])
  for(const name of ['summary-ice.svg','summary-emerald.svg']){
    assert.ok(build.includes('dist/'+name))
    assert.ok(css.includes('url("'+name+'")'))
  }
  assert.match(css, /body\.desktop #app #primaryStats::before\s*\{[^}]*pointer-events:\s*none/)
  assert.match(css, /prefers-color-scheme:\s*dark[\s\S]*summary-emerald\.svg/)
  assert.match(css, /forced-colors:\s*active[\s\S]*#primaryStats::before\s*\{content:none/)
})
test('native mobile summary uses both static backgrounds and leaves the web build alone', async () => {
  const read = path => readFile(new URL(path,import.meta.url),'utf8')
  const css = (await read('../src/ui/surface.css')).split('/* Capacitor overview.')[1]
  const mobile = await read('../tools/mobile-check.mjs')
  for(const asset of ['summary-ice.svg','summary-emerald.svg']){
    assert.ok(css.includes(asset))
    assert.ok(mobile.includes(asset))
  }
  assert.match(css, /:not\(\.desktop\):not\(\.web\) #primaryStats::before\{[^}]*pointer-events:none/)
  assert.match(css, /prefers-color-scheme:dark[\s\S]*summary-emerald/)
  assert.match(css, /-webkit-mask-image:/)
  assert.doesNotMatch(css, /(?:animation|font-size|font-family|grid-template-columns)\s*:/)
  assert.ok((await read('../tools/build-web.mjs')).includes('<body class="web">'))
})
