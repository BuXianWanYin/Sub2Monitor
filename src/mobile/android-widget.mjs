import { Capacitor, registerPlugin } from '@capacitor/core'
import {allowed, allowedCode, limitOf, slotsFor} from '../core/codes.mjs'

// Explicit whitelist at both sides of the bridge. Never forward an entire site/frame.
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null

function project(sample) {
  const { online, total, minutes, at } = sample ?? {}
  const age = Date.now() - count(at)
  if (!count(online) || !count(total) || online > total || total > 9999 ||
      ![5, 15, 30, 60].includes(minutes) || !count(at) || age < -5000 || age >= 180000) return {}
  // The first two keys are historical positions, not literal codes.
  // A partial window must not display a misleading zero or local subtotal.
  const {codes,coverage} = sample
  const validCodes = Array.isArray(codes) && codes.length > 0 &&
    codes.length <= allowed.length && codes.every(allowedCode) && new Set(codes).size === codes.length
  if (codes !== undefined && !validCodes) return {}
  const selected = validCodes ? codes : [429,529]
  const values = slotsFor(selected).map((slot,i) => {
    if (coverage !== undefined && (!Array.isArray(coverage) || count(coverage[i]) !== online)) return null
    return count(sample['e'+slot])
  })
  return {
    at, online, total, minutes,
    users: count(sample.users),
    available: count(sample.available),
    need: count(sample.need),
    e429: values[0], e529: values[1] ?? null,
    ...(validCodes ? {
      codes: [...selected], values,
      limits: selected.map((_,i) => limitOf(sample.limits?.[i])),
      coverage: selected.map((_,i) => {
        const n = count(coverage?.[i])
        if (coverage === undefined) return values[i] === null ? 0 : online
        return n !== null && n <= online ? n : 0
      })
    } : {})
  }
}

let plugin, delivered, pending = Promise.resolve()

// Serialize writes: a late response cannot repopulate a widget cleared by logout.
export async function syncAndroidWidget(snapshot) {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return false
  const payload = project(snapshot)
  pending = pending.then(async () => {
    try {
      if (!Capacitor.isPluginAvailable('Sub2HomeWidget')) return false
      const signature = JSON.stringify(payload)
      if (signature === delivered) return true
      plugin ??= registerPlugin('Sub2HomeWidget')
      await plugin.publish(payload)
      delivered = signature
      return true
    } catch {
      delivered = undefined
      return false // The dashboard remains usable if the launcher is unavailable.
    }
  })
  return pending
}
