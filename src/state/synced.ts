/*
 * Personal touches that follow a Horizon member between devices (label
 * colours, where the music player lives), kept like this:
 *
 * - Every device keeps its own copy and reads it straight away, so nothing
 *   waits on a server (that's the same for everyone, member or not).
 * - For a member, prism keeps a copy too. Signing in on a device pulls
 *   prism's copy and merges it with the device's, one setting at a time:
 *   whichever was changed most recently wins. A change made here goes up to
 *   prism a moment later.
 * - Until prism serves it (its feature flag), only the device copy exists
 *   and nothing else changes.
 *
 * Each synced setting registers how to read and apply its value; this
 * module only keeps the change times and does the merging.
 */
export type SyncedEntry = {value: unknown; updatedAt: string}
export type SyncedMap = Record<string, SyncedEntry>

/** How prism is reached (set once prism serves the feature; until then, nothing syncs). */
export type SyncTransport = {
  get: (did: string) => Promise<SyncedMap>
  put: (did: string, entries: SyncedMap) => Promise<void>
}

type Setting = {read: () => unknown; apply: (value: unknown) => void}
const settingsByKey = new Map<string, Setting>()
let transport: SyncTransport | undefined
let account: string | undefined

const stampKey = (did: string) => `zenith:synced-at:${did}`
function readStamps(did: string): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(stampKey(did)) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
function writeStamps(did: string, stamps: Record<string, string>) {
  try {
    localStorage.setItem(stampKey(did), JSON.stringify(stamps))
  } catch {
    /* Storage blocked: the times hold for this visit. */
  }
}

/** A setting that syncs: `read` gives its value now, `apply` puts one in place (from another device). */
export function registerSynced(key: string, setting: Setting) {
  settingsByKey.set(key, setting)
}

/*
 * Which copy wins, setting by setting: the newer change. Gives what to put
 * in place here and what to send up. A setting only one side has goes to
 * the other.
 */
export function mergeSynced(local: SyncedMap, remote: SyncedMap): {apply: SyncedMap; push: SyncedMap} {
  const apply: SyncedMap = {}
  const push: SyncedMap = {}
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[key]
    const r = remote[key]
    if (r && (!l || Date.parse(r.updatedAt) > Date.parse(l.updatedAt))) apply[key] = r
    else if (l && (!r || Date.parse(l.updatedAt) > Date.parse(r.updatedAt))) push[key] = l
  }
  return {apply, push}
}

function localMap(did: string): SyncedMap {
  const stamps = readStamps(did)
  const out: SyncedMap = {}
  for (const [key, s] of settingsByKey) {
    const at = stamps[key]
    if (at) out[key] = {value: s.read(), updatedAt: at}
  }
  return out
}

let pushTimer: ReturnType<typeof setTimeout> | undefined
const pending = new Set<string>()
function schedulePush() {
  if (!transport || !account) return
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => {
    const did = account
    const t = transport
    if (!did || !t || !pending.size) return
    const all = localMap(did)
    const entries: SyncedMap = {}
    for (const key of pending) if (all[key]) entries[key] = all[key]
    pending.clear()
    void t.put(did, entries).catch(() => {
      /* Not sent: the next change (or the next sign-in's merge) sends it. */
      for (const key of Object.keys(entries)) pending.add(key)
    })
  }, 2000)
}

/** A synced setting was changed on this device: stamped now, and sent up shortly (for a member). */
export function touchSynced(key: string) {
  if (!account) return
  const stamps = readStamps(account)
  stamps[key] = new Date().toISOString()
  writeStamps(account, stamps)
  pending.add(key)
  schedulePush()
}

/* While a remote value is put in place, the change it causes isn't a change of this device's. */
let applying = false
export const applyingRemote = () => applying

/** The signed-in account (or none): its own change times; a member's copy is pulled and merged. */
export async function startSynced(did: string | undefined, t?: SyncTransport) {
  account = did
  transport = t
  if (!did || !t) return
  try {
    const remote = await t.get(did)
    if (account !== did) return
    const {apply, push} = mergeSynced(localMap(did), remote)
    const stamps = readStamps(did)
    applying = true
    try {
      for (const [key, e] of Object.entries(apply)) {
        /* One whose code hasn't loaded yet is left for the next merge, so its old value here never goes up as the new one. */
        const setting = settingsByKey.get(key)
        if (!setting) continue
        setting.apply(e.value)
        stamps[key] = e.updatedAt
      }
    } finally {
      applying = false
    }
    writeStamps(did, stamps)
    if (Object.keys(push).length) await t.put(did, push)
  } catch {
    /* Prism didn't answer: this device's copy stands, and syncs next time. */
  }
}
