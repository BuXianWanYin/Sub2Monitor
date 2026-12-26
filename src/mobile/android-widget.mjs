import { Capacitor, registerPlugin } from '@capacitor/core'
import {allowed, allowedCode, limitOf, slotsFor} from '../core/codes.mjs'

// Explicit whitelist at both sides of the bridge. Never forward an entire site/frame.
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null

function counters(sample) {
  const { online, total, minutes, at } = sample ?? {}
  const age = Date.now() - count(at)
  if (!count(online) || !count(total) || online > total || total > 9999 ||
      ![5, 15, 30, 60].includes(minutes) || !count(at) || age < -5000 || age >= 180000) return {}
  // The first two keys are historical positions, not literal codes.
  // A partial window must not display a misleading zero or local subtotal.
  const {codes,coverage} = sample
  const eligible = sample.errorOnline === undefined ? online : count(sample.errorOnline)
  const errorOnline = eligible !== null && eligible <= online ? eligible : 0
  const validCodes = Array.isArray(codes) && codes.length > 0 &&
    codes.length <= allowed.length && codes.every(allowedCode) && new Set(codes).size === codes.length
  if (codes !== undefined && !validCodes) return {}
  const selected = validCodes ? codes : [429,529]
  const values = slotsFor(selected).map((slot,i) => {
    if (!errorOnline || coverage !== undefined && (!Array.isArray(coverage) || count(coverage[i]) !== errorOnline)) return null
    return count(sample['e'+slot])
  })
  return {
    at, online, total, minutes,
    ...(sample.errorOnline === undefined ? {} : {errorOnline}),
    users: count(sample.users),
    available: count(sample.available),
    need: count(sample.need),
    e429: values[0], e529: values[1] ?? null,
    ...(validCodes ? {
      codes: [...selected], values,
      limits: selected.map((_,i) => limitOf(sample.limits?.[i])),
      coverage: selected.map((_,i) => {
        const n = count(coverage?.[i])
        if (coverage === undefined) return values[i] === null ? 0 : errorOnline
        return n !== null && n <= errorOnline ? n : 0
      })
    } : {})
  }
}

const scalar=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isFinite(v)&&v>=0&&v<=max?v:null
function details(row){
  return {
    rpm:count(row.rpm),tpm:count(row.tpm),tokens:count(row.tokens),today:scalar(row.today),lifetime:scalar(row.lifetime),
    points:Array.isArray(row.points)&&row.points.length<=72&&row.points.every(n=>count(n)!=null)?row.points.slice():[]
  }
}
// Shared allow-list for display snapshots and the user-authorized widget roster.
export function widgetIdentity(row,index){
  const name=typeof row.name==='string'&&row.name.trim()&&row.name.length<=24&&
    !/[@:/?=&\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|adm_sc_|api[_-]?key|^sk[-_]|^bearer\b|\w+\.[a-z]{2,}\b|\d{8,}/i.test(row.name)
    ?row.name.trim():'站点 '+(index+1)
  return {name,color:typeof row.color==='string'&&/^#[0-9a-f]{6}$/i.test(row.color)?row.color:'#087dff'}
}
function project(snapshot){
  const root=counters(snapshot)
  if(!root.at||!Array.isArray(snapshot.sites))return root
  const sites=[],ids=new Set()
  for(const row of snapshot.sites.slice(0,64)){
    if(!row||typeof row.id!=='string'||!/^[0-9a-f]{32}$/.test(row.id)||ids.has(row.id)||
        row.total!==1||row.minutes!==root.minutes)continue
    const info=counters(row)
    const sample=info.at?row:{}
    ids.add(row.id)
    sites.push({
      id:row.id,...widgetIdentity(row,sites.length),
      ...(info.at?info:{at:null,online:0,total:1,minutes:root.minutes,users:null,available:null,need:null}),
      ...details(sample),cpu:scalar(sample.cpu,100),ram:scalar(sample.ram,100),sla:scalar(sample.sla,100),ttft:count(sample.ttft)
    })
  }
  return {...root,...details(snapshot),sites}
}

let plugin, delivered, pending = Promise.resolve()

// Use one Capacitor registration for control events and snapshots.
export function nativeWidget() {
  if(!Capacitor.isNativePlatform())return null
  const platform=Capacitor.getPlatform()
  if(!['android','ios'].includes(platform)||!Capacitor.isPluginAvailable('Sub2HomeWidget'))return null
  plugin ??= registerPlugin('Sub2HomeWidget')
  return {platform,plugin}
}

// Serialize writes: a late response cannot repopulate a widget cleared by logout.
export async function syncHomeWidget(snapshot,receipt=null) {
  if (!Capacitor.isNativePlatform() || !['android','ios'].includes(Capacitor.getPlatform())) return false
  const payload = project(snapshot)
  // Only the final native payload knows which stations survived all filters.
  // A successful clear is not a successful sample.
  if(receipt)receipt.count=payload.online??0
  pending = pending.then(async () => {
    try {
      const native=nativeWidget()
      if(!native)return false
      const signature = JSON.stringify(payload)
      if (signature === delivered) {
        if(!receipt)return true
        receipt.unchanged=true
      }
      await native.plugin.publish(payload)
      delivered = signature
      return true
    } catch {
      delivered = undefined
      return false // The dashboard remains usable if the launcher is unavailable.
    }
  })
  return pending
}
