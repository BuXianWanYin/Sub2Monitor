import assert from 'node:assert/strict'
import test from 'node:test'
import {allowed, allowedCode, limitOf, slotsFor} from '../src/core/codes.mjs'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8')
const code = (await read('src/mobile/android-widget.mjs'))
  .replace(/^import .*? from '@capacitor\/core'/m, '')
  .replace(/^import .*? from '[.][.]\/core\/codes[.]mjs'/m, '')
  .replace('export async function syncAndroidWidget', 'async function syncAndroidWidget')
const at = 1800000000000
const sample = { at, online: 3, total: 3, minutes: 5, users: 401, available: 17, need: 21, e429: 8, e529: 1 }
function fixture(platform = 'android', enabled = true) {
  const writes = []
  let faulty = false
  const context = {
    allowed, allowedCode, limitOf, slotsFor,
    Date: { now: () => at },
    Capacitor: {
      getPlatform: () => platform,
      isNativePlatform: () => platform !== 'web',
      isPluginAvailable: name => enabled && name === 'Sub2HomeWidget'
    },
    registerPlugin(name) {
      assert.equal(name, 'Sub2HomeWidget')
      return { async publish(payload) {
        if (faulty) throw Error('launcher unavailable')
        writes.push(structuredClone(payload))
      } }
    }
  }
  const send = runInNewContext(code + '\nsyncAndroidWidget', context)
  return { send, writes, fail: v => { faulty = v } }
}

test('Android widget: numeric allow-list, identical frames deduplicate, logout clears and re-enables', async () => {
  const { send, writes } = fixture()
  const raw = { ...sample, url: 'ignored', name:'ignored', accounts: [], today: 11, key:'ignored' }
  await Promise.all([send(raw), send(sample), send(null), send(sample)])
  assert.deepEqual(writes, [sample, {}, sample])
  await send({ ...sample, online: 0 })
  assert.deepEqual(writes.at(-1), {})
})

test('Android widget: missing vs zero; invalid range, future and stale snapshots clear', async () => {
  const { send, writes } = fixture()
  await send({ ...sample, users: 0, available: null, need: 0, e429: '12' })
  assert.deepEqual(writes[0], { ...sample, users: 0, available: null, need: 0, e429: null })
  for (const bad of [{ at: at - 180000 }, { at: at + 5001 }, { minutes: 3 }, { total: 1 }]) {
    await send(sample)
    await send({ ...sample, ...bad })
    assert.deepEqual(writes.at(-1), {})
  }
})

test('Android widget: no web/iOS traffic; retry after launcher error', async () => {
  for (const item of [fixture('ios'),fixture('web'),fixture('android',false)]) {
    assert.equal(await item.send(sample), false)
    assert.equal(item.writes.length, 0)
  }
  const item = fixture()
  item.fail(true)
  assert.equal(await item.send(sample), false)
  item.fail(false)
  assert.equal(await item.send(sample), true)
  assert.deepEqual(item.writes,[sample])
})

test('Android widget: registration, private provider, immutable launch action, no network or timer', async () => {
  const root='android/app/src/main/'
  const main=root+'java/app/sub2monitor/mobile/'
  const activity=await read(main+'MainActivity.java')
  assert.match(activity,/registerPlugin\(MonitorWidgetPlugin.class\);\s+super.onCreate/)
  assert.match(await read(main+'MonitorWidgetPlugin.java'),/@CapacitorPlugin\(name = "Sub2HomeWidget"\)/)
  const manifest=await read(root+'AndroidManifest.xml')
  assert.match(manifest,/<receiver[^>]+MonitorWidgetProvider[^>]+android:exported="false"/)
  assert.match(manifest,/android.appwidget.action.APPWIDGET_UPDATE/)
  assert.match(await read(root+'res/xml/monitor_widget_info.xml'),/android:updatePeriodMillis="0"/)
  const provider=await read(main+'MonitorWidgetProvider.java')
  assert.match(provider,/FLAG_IMMUTABLE/)
  assert.doesNotMatch(provider,/SharedPreferences|HttpURLConnection|AlarmManager|WorkManager/)
})

test('Android widget: selected order and totals for all 12 positions, no stale counts on partial coverage', async () => {
  const {send,writes}=fixture()
  const codes=[429,529,502,503,400,401,403,404,422,423,500,504]
  for(const n of [1,4,12,2]){
    const active=codes.slice(0,n)
    const raw={...sample,codes:active,coverage:active.map(()=>3),
      limits:active.map((_,i)=>i+1), ...Object.fromEntries(slotsFor(active).map((slot,i)=>['e'+slot,i*100]))}
    await send(raw)
    const message=writes.at(-1)
    assert.deepEqual(message.codes,active)
    assert.deepEqual(message.values,active.map((_,i)=>i*100))
    assert.deepEqual(message.coverage,active.map(()=>3))
    assert.deepEqual(message.limits,active.map((_,i)=>i+1))
    assert.equal(message.e429,0)
    assert.equal(message.e529,n===1?null:100)
  }
  await send({...sample,codes:[503,502,529,429],coverage:[2,3,3,0],e429:99,e529:0,ex2:5,ex3:9,
    limits:[false,3,0,1],name:'private',extraAt:{},token:'ignore'})
  const msg=writes.at(-1)
  assert.deepEqual(msg.values,[null,0,5,null])
  assert.deepEqual(msg.limits,[null,3,null,1])
  assert.deepEqual(Object.keys(msg).sort(),[...Object.keys(sample),'codes','values','limits','coverage'].sort())
  for(const codes of [[503,503],[501],[600],['429'],[],[...allowed,429]]){
    await send(sample)
    await send({...sample,codes})
    assert.deepEqual(writes.at(-1),{})
  }
})

test('Android widget: real four-code packet keeps the original slot order across site aggregation',async t=>{
  const {setChoices,projectErrors,widgetOptions}=await import('../src/ui/error-options.mjs')
  const {makeWidget}=await import('../src/ui/layout.mjs')
  t.after(()=>setChoices({}))
  const {send,writes}=fixture()
  const sites=[1,2,3].map(i=>({site:{id:'demo'+i,interval:10,per:20,enabled:true},
    history:[],raw:{at,minutes:5,users:21,available:3,e429:i,e529:0,extraCounts:{502:5,503:i===3?null:9}}}))
  for(const pair of [[429,529,502,503],[503,502,429,529]]){
    setChoices({pair,limits:{502:15}})
    const frame=makeWidget(sites.map(x=>({...x,frame:projectErrors(x.raw)})),5,false)
    await send({...frame,...widgetOptions()})
    const msg=writes.at(-1)
    assert.deepEqual(msg.codes,pair)
    assert.deepEqual(msg.values,pair.map(c=>({429:6,529:0,502:15,503:null})[c]))
    assert.deepEqual(msg.coverage,pair.map(c=>c===503?2:3))
    assert.deepEqual(msg.limits,pair.map(c=>c===502?15:null))
  }
})

test('Android widget: static RemoteViews fit four paired cells, paging remains local',async ()=>{
  const root='android/app/src/main/'
  const layout=await read(root+'res/layout/monitor_widget.xml')
  const view=await read(root+'java/app/sub2monitor/mobile/MonitorWidgetProvider.java')
  assert.equal((layout.match(/android:id="@\+id\/error_cell_\d"/g)||[]).length,4)
  assert.doesNotMatch(layout,/ScrollView/)
  assert.match(view,/PendingIntent.getBroadcast\(context, id/)
  assert.match(view,/s\.covered\(i\)/)
  assert.match(view,/snapshot\.sameOrder\(latest\)/)
  assert.match(view,/view\.setViewVisibility\(CELLS\[slot\]/)
})

