import {type Client, l, XrpcResponseError} from '@atproto/lex'

import {servesFeatureForWrite, subscribePrismFeatures} from '#/horizon/routing/features'
import {isPrivateMember, subscribeMembership} from '#/horizon/routing/membership'

import {ampAllowed} from '../state/amp'
import {applySyncedLists, listStamp, type ListValue, listValue, musicState, onListChange} from '../state/music'

/*
 * Your Horizon Amp lists between your own devices, through prism's music
 * module (`music.sync`), which an operator turns on for their install.
 * Where it's off, lists stay on the device and
 * none of this runs.
 *
 * As the settings sync: each list has the time it last changed; signing in
 * pulls prism's copy and merges list by list, the later change winning; a
 * change here goes up two seconds later. A removed list goes up as null.
 */
export const MUSIC_SYNC_FEATURE = 'music.sync'

type Entry = {value: ListValue; updatedAt: string}
type Lists = Record<string, Entry>

const answer = l.jsonPayload({lists: l.lexMap()})
const getLists = l.query('app.nearhorizon.music.getLists', l.params(), answer, ['NotEnrolled'])
const putLists = l.procedure('app.nearhorizon.music.putLists', l.params(), l.jsonPayload({lists: l.lexMap()}), answer, [
  'NotEnrolled',
  'InvalidRequest',
  'TooManyLists',
  'ValueTooLarge',
  'ListsTooLarge',
])

/** prism's lists as the player keeps them; anything that isn't a list with a time is left out. */
export function readListsAnswer(body: unknown): Lists {
  const lists = (body as {lists?: unknown} | undefined)?.lists
  const out: Lists = {}
  if (!lists || typeof lists !== 'object') return out
  for (const [id, e] of Object.entries(lists as Record<string, unknown>)) {
    if (id.startsWith('$')) continue
    const entry = e as {value?: {name?: unknown; songs?: unknown}; updatedAt?: unknown} | null
    if (!entry || typeof entry.updatedAt !== 'string' || Number.isNaN(Date.parse(entry.updatedAt))) continue
    const v = entry.value
    if (!v || typeof v.name !== 'string' || !Array.isArray(v.songs)) continue
    const songs = v.songs.filter(
      (s): s is NonNullable<ListValue>['songs'][number] =>
        !!s && typeof s === 'object' && typeof (s as {id?: unknown}).id === 'string' && typeof (s as {url?: unknown}).url === 'string' && typeof (s as {kind?: unknown}).kind === 'string' && typeof (s as {ref?: unknown}).ref === 'string',
    )
    out[id] = {value: {name: v.name, songs: songs.map((s) => ({...s, shared: !!s.shared}))}, updatedAt: entry.updatedAt}
  }
  return out
}

/** Which copy wins, list by list: the later change. A list only one side has goes to the other. */
export function mergeLists(local: Lists, remote: Lists): {apply: Lists; push: Lists} {
  const apply: Lists = {}
  const push: Lists = {}
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const a = local[id]
    const b = remote[id]
    if (b && (!a || Date.parse(b.updatedAt) > Date.parse(a.updatedAt))) apply[id] = b
    else if (a && (!b || Date.parse(a.updatedAt) > Date.parse(b.updatedAt))) push[id] = a
  }
  return {apply, push}
}

/* This device's lists that have a change time (one nobody changed here has none, and any copy beats it). */
function localLists(): Lists {
  const out: Lists = {}
  for (const list of musicState.lists) {
    if (list.owner.kind !== 'me') continue
    const at = listStamp(list.id)
    if (at) out[list.id] = {value: listValue(list.id), updatedAt: at}
  }
  return out
}

const TIMEOUT = 15_000
const signal = () => AbortSignal.timeout(TIMEOUT)

/*
 * Starts once the account is a member and prism lists the module (either
 * can arrive after sign-in). Returns the stop.
 */
export function startMusicSync(did: string, prism: Client): () => void {
  let started = false
  let stopped = false
  let stopChanges = () => {}
  const pending = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const send = async (lists: Lists) => {
    if (!Object.keys(lists).length) return
    await prism.call(putLists as never, {lists} as never, {signal: signal(), strictResponseProcessing: false, validateResponse: false} as never)
  }
  const flush = () => {
    timer = undefined
    if (stopped || !pending.size) return
    const lists: Lists = {}
    for (const id of pending) {
      const at = listStamp(id)
      if (at) lists[id] = {value: listValue(id), updatedAt: at}
    }
    pending.clear()
    send(lists).catch((e) => {
      if (isNotEnrolled(e)) return stop()
      /* Not sent: the next change, or the next sign-in's merge, sends it. */
      for (const id of Object.keys(lists)) pending.add(id)
    })
  }
  const begin = async () => {
    try {
      /* `call` gives the answer itself (not wrapped in a body). */
      const res: unknown = await prism.call(getLists as never, {} as never, {signal: signal(), strictResponseProcessing: false, validateResponse: false} as never)
      if (stopped) return
      const {apply, push} = mergeLists(localLists(), readListsAnswer(res))
      applySyncedLists(apply)
      await send(push)
    } catch (e) {
      if (isNotEnrolled(e)) return stop()
      /* prism didn't answer: this device's lists stand, and changes still go up. */
    }
    if (stopped) return
    stopChanges = onListChange((id) => {
      pending.add(id)
      clearTimeout(timer)
      timer = setTimeout(flush, 2000)
    })
  }
  const check = () => {
    if (started || stopped || !isPrivateMember(did) || !servesFeatureForWrite(MUSIC_SYNC_FEATURE, did) || !ampAllowed()) return
    started = true
    void begin()
  }
  const unsubs = [subscribeMembership(check), subscribePrismFeatures(check)]
  check()
  function stop() {
    stopped = true
    clearTimeout(timer)
    stopChanges()
    for (const u of unsubs) u()
  }
  return stop
}

/* Not a member, or not let use the player: either way, syncing stops and this device's lists stand. */
const isNotEnrolled = (e: unknown) => {
  const error = e instanceof XrpcResponseError ? (e as {error?: unknown}).error : undefined
  return error === 'NotEnrolled' || error === 'AmpNotAllowed'
}
