import {type Client, l, XrpcResponseError} from '@atproto/lex'
import {createEffect, createRoot, on} from 'solid-js'

import {servesFeatureForWrite, subscribePrismFeatures} from '#/horizon/routing/features'
import {isPrivateMember, subscribeMembership} from '#/horizon/routing/membership'

import {ampAllowed} from '../state/amp'
import {applySyncedLists, listStamp, type ListValue, listValue, musicState, onListChange} from '../state/music'
import {browserListsTransport} from './browser-music'
import {bothListsTransports, type Lists, type ListsTransport, spaceListsTransport} from './space-music'
import {umbraeGrantedNow} from './umbrae'

/*
 * Your lists, kept: in the account's own only-me space where it can have
 * one, else in this browser for 30 days from the last visit (signed-out
 * visitors too, horizon/browser-music.ts); and by prism beside either for a
 * member where an operator turns it on, each handing the other what it lacks.
 *
 * As the settings sync: each list has the time it last changed; signing in
 * pulls the kept copy and merges list by list, the later change winning; a
 * change here goes up two seconds later. A removed list goes up as removed.
 */
export const MUSIC_SYNC_FEATURE = 'music.sync'

const answer = l.jsonPayload({lists: l.lexMap()})
const getLists = l.query('app.nearhorizon.music.getLists', l.params(), answer, ['NotEnrolled'])
const putLists = l.procedure('app.nearhorizon.music.putLists', l.params(), l.jsonPayload({lists: l.lexMap()}), answer, [
  'NotEnrolled',
  'InvalidRequest',
  'TooManyLists',
  'ValueTooLarge',
  'ListsTooLarge',
])

/** prism's lists as this device keeps them; anything that isn't a list with a time is left out. */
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
const LENIENT = {strictResponseProcessing: false, validateResponse: false}

/* Not a member, or not allowed: prism's copy isn't asked again this run. */
const isNotEnrolled = (e: unknown) => {
  const error = e instanceof XrpcResponseError ? (e as {error?: unknown}).error : undefined
  return error === 'NotEnrolled' || error === 'AmpNotAllowed'
}

/** prism's copy. `onNotEnrolled`: prism refused the account, so it isn't asked again this run. */
export function prismListsTransport(prism: Client, onNotEnrolled: () => void = () => {}): ListsTransport {
  const refused = (e: unknown): never => {
    if (isNotEnrolled(e)) onNotEnrolled()
    throw e
  }
  return {
    async get() {
      try {
        /* `call` gives the answer itself (not wrapped in a body). */
        return readListsAnswer(await prism.call(getLists as never, {} as never, {signal: signal(), ...LENIENT} as never))
      } catch (e) {
        return refused(e)
      }
    },
    async put(lists) {
      if (!Object.keys(lists).length) return
      try {
        await prism.call(putLists as never, {lists} as never, {signal: signal(), ...LENIENT} as never)
      } catch (e) {
        refused(e)
      }
    },
  }
}

/**
 * Where the lists are kept, given what the account has: its space where it
 * has one, else this browser; and prism's copy beside either, for a member.
 */
export function listsHome(has: {space: boolean; prism: boolean}): 'space+prism' | 'space' | 'browser+prism' | 'browser' {
  return has.space ? (has.prism ? 'space+prism' : 'space') : has.prism ? 'browser+prism' : 'browser'
}

/*
 * Keeps the lists while the player is allowed: in the account's own space
 * once the session carries Umbrae's permissions, else in this browser (for
 * 30 days from the last visit); and with prism's copy too for a member where
 * prism lists the module. The space or prism can arrive after sign-in, and
 * it moves up as they do; lists in this browser move into the space, and the
 * browser's copy is cleared. `did` '' is a signed-out visitor: this browser
 * only. Returns the stop.
 */
export function startMusicSync(did: string, pds: Client, prism: Client): () => void {
  let stopped = false
  let home: ReturnType<typeof listsHome> | 'off' | undefined
  const browser = browserListsTransport(did)
  let prismRefused = false
  let transport: ListsTransport | undefined
  let stopChanges = () => {}
  const pending = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    timer = undefined
    const t = transport
    if (stopped || !t || !pending.size) return
    const lists: Lists = {}
    for (const id of pending) {
      const at = listStamp(id)
      if (at) lists[id] = {value: listValue(id), updatedAt: at}
    }
    pending.clear()
    t.put(lists).catch(() => {
      /* Not sent: the next change, or the next sign-in's merge, sends it. */
      for (const id of Object.keys(lists)) pending.add(id)
    })
  }
  const begin = async (t: ListsTransport, intoSpace: boolean) => {
    try {
      /* Moving into the space: what this browser kept comes along first. */
      if (intoSpace) applySyncedLists(mergeLists(localLists(), await browser.get()).apply)
      const kept = await t.get()
      if (stopped || transport !== t) return
      const {apply, push} = mergeLists(localLists(), kept)
      applySyncedLists(apply)
      await t.put(push)
      /* Safely in the space: the browser's copy isn't needed. */
      if (intoSpace) browser.clear()
    } catch {
      /* Not answered: this device's lists stand, and changes still go up. */
    }
  }
  const check = () => {
    if (stopped) return
    const next = ampAllowed()
      ? listsHome({
          space: !!did && umbraeGrantedNow() === true,
          prism: !!did && !prismRefused && isPrivateMember(did) && servesFeatureForWrite(MUSIC_SYNC_FEATURE, did),
        })
      : 'off'
    if (next === home) return
    home = next
    const fromPrism = () =>
      prismListsTransport(prism, () => {
        prismRefused = true
        check()
      })
    transport =
      next === 'space+prism'
        ? bothListsTransports(spaceListsTransport(pds), fromPrism())
        : next === 'space'
          ? spaceListsTransport(pds)
          : next === 'browser+prism'
            ? bothListsTransports(browser, fromPrism())
            : next === 'browser'
              ? browser
              : undefined
    stopChanges()
    stopChanges = () => {}
    if (!transport) return
    void begin(transport, next.startsWith('space'))
    stopChanges = onListChange((id) => {
      pending.add(id)
      clearTimeout(timer)
      timer = setTimeout(flush, 2000)
    })
  }
  const unsubs = [subscribeMembership(check), subscribePrismFeatures(check)]
  const disposeGrant = createRoot((dispose) => {
    createEffect(on([umbraeGrantedNow, ampAllowed], check))
    return dispose
  })
  check()
  return () => {
    stopped = true
    clearTimeout(timer)
    stopChanges()
    for (const u of unsubs) u()
    disposeGrant()
  }
}
