/*
 * Label and list exemptions (Umbrae v0.4.1;: "don't apply
 * this label, this labeler's labels, or this mute list to this account, for
 * me". Kept as `tools.umbrae.exemption` records in the account's Only me
 * group, so they follow the account between devices and nobody else can
 * read them.
 *
 * Applied where labels arrive: every AppView read's answer has the exempted
 * labels taken off the account's views and their posts' views, and an
 * exempted mute list's mute taken off the account, before anything
 * moderates them (the same layer member labelers add labels in). So every
 * screen, embed and decision respects them. A change refetches what's on
 * screen, so it applies at once.
 */

import {useSyncExternalStore} from 'react'
import {type Agent, type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {nextTidStr} from '#/horizon/tid-clock'
import {hiddenFollowSubjects, isFollowingHidden} from './follows'
import {ensureOnlyMe} from './groups'
import {
  HIDDEN_LIST_VIEW_CID,
  hiddenBlocks,
  type HiddenList,
  hiddenListViewUri,
  hiddenMutes,
  isDirectBlocks,
  noteFollowing,
} from './lists'
import {hiddenPostParts} from './post-uri'
import {
  createSpaceRecord,
  deleteSpaceRecord,
  listSpaceRecords,
} from './protocol'
import {
  EXEMPTION,
  EXEMPTION_LABEL,
  EXEMPTION_LABELER,
  EXEMPTION_LIST,
} from './rules/lexicons'
import {type Exemption} from './rules/list'
import {SpaceRecordUri} from './rules/uri'
import {validateRecord} from './rules/validate'

export type KeptExemption = {uri: string; exemption: Exemption}

type Store = {did: string; items: KeptExemption[]; version: number}

let store: Store | undefined
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function set(did: string, items: KeptExemption[]) {
  store = {did, items, version: (store?.version ?? 0) + 1}
  emit()
}

/** The exemptions of `did`, as last read; none when not loaded. */
export function getExemptions(did: string | undefined): KeptExemption[] {
  return did && store?.did === did ? store.items : []
}

/** The current account's exemptions, re-rendering on change. */
export function useExemptions(did: string | undefined): KeptExemption[] {
  useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (store?.did === did ? store?.version : 0),
  )
  return getExemptions(did)
}

/** Forget the store (sign-out, account switch). */
export function resetExemptions() {
  store = undefined
  emit()
}

/** Read the account's exemptions from its Only me group. Never throws. */
export async function loadExemptions(pds: Client, did: string) {
  try {
    const space = await ensureOnlyMe(pds, did)
    const items: KeptExemption[] = []
    let cursor: string | undefined
    for (let page = 0; page < 20; page++) {
      const out = await listSpaceRecords(pds, {
        space: space.toString(),
        repo: did,
        collection: EXEMPTION,
        limit: 100,
        cursor,
      })
      for (const record of out.records ?? []) {
        if (typeof record.uri !== 'string') continue
        const uri = SpaceRecordUri.parse(record.uri)
        if (!uri.ok || !record.value || typeof record.value !== 'object') {
          continue
        }
        try {
          const read = validateRecord(
            uri.value,
            record.value as Record<string, unknown>,
          )
          if (read?.kind === 'exemption') {
            items.push({uri: record.uri, exemption: read.exemption})
          }
        } catch {
          // Not a valid exemption: ignored, as every reader ignores it.
        }
      }
      cursor = out.cursor
      if (!cursor) break
    }
    set(did, items)
  } catch {
    // Exemptions unread: nothing is exempted until the next read.
  }
}

export type NewExemption =
  | {kind: 'label'; labeler: string; val: string}
  | {kind: 'labeler'; labeler: string}
  | {kind: 'list'; list: string}

function kindRecord(kind: NewExemption): Record<string, unknown> {
  if (kind.kind === 'label') {
    return {$type: EXEMPTION_LABEL, labeler: kind.labeler, val: kind.val}
  }
  if (kind.kind === 'labeler') {
    return {$type: EXEMPTION_LABELER, labeler: kind.labeler}
  }
  return {$type: EXEMPTION_LIST, list: kind.list}
}

/** Exempt `subject` from `kind`, for the account. Throws on failure. */
export async function addExemption(
  pds: Client,
  did: string,
  subject: string,
  kind: NewExemption,
) {
  const space = await ensureOnlyMe(pds, did)
  const rkey = nextTidStr(did)
  const uri = space.record(did, EXEMPTION, rkey)
  if (!uri.ok) throw new Error('That exemption can’t be saved.')
  const record = {
    $type: EXEMPTION,
    subject,
    kind: kindRecord(kind),
    createdAt: toDatetimeString(new Date()),
  }
  const read = validateRecord(uri.value, record)
  await createSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: EXEMPTION,
    rkey,
    record,
  })
  if (read?.kind === 'exemption') {
    set(did, [
      ...getExemptions(did),
      {uri: uri.value.toString(), exemption: read.exemption},
    ])
  }
}

/** Remove one of the account's exemptions. Throws on failure. */
export async function removeExemption(pds: Client, did: string, uri: string) {
  const parsed = SpaceRecordUri.parse(uri)
  if (!parsed.ok || parsed.value.author !== did) {
    throw new Error('That exemption can’t be removed.')
  }
  await deleteSpaceRecord(pds, {
    space: parsed.value.space.toString(),
    repo: did,
    collection: EXEMPTION,
    rkey: parsed.value.rkey,
  })
  set(
    did,
    getExemptions(did).filter(each => each.uri !== uri),
  )
}

/** The account a label's subject (an account, a post, a hidden post) is. */
export function subjectAccountOf(uri: string): string | undefined {
  if (uri.startsWith('did:')) return uri
  const hidden = hiddenPostParts(uri)
  if (hidden) return hidden.author
  if (!uri.startsWith('at://')) return undefined
  return uri.slice('at://'.length).split('/')[0] || undefined
}

/** Whether `items` exempt `subject` from the label `src`/`val`. */
export function isLabelExempt(
  items: KeptExemption[],
  subject: string,
  src: string,
  val: string,
): boolean {
  return items.some(({exemption}) => {
    if (exemption.subject !== subject) return false
    const kind = exemption.kind
    if (kind.kind === 'label') return kind.labeler === src && kind.val === val
    if (kind.kind === 'labeler') return kind.labeler === src
    return false
  })
}

/** The exemption that exempts `subject` from the label, if any. */
export function findLabelExemption(
  items: KeptExemption[],
  subject: string,
  src: string,
  val: string,
  kind: 'label' | 'labeler',
): KeptExemption | undefined {
  return items.find(({exemption}) => {
    if (exemption.subject !== subject) return false
    if (kind === 'label') {
      return (
        exemption.kind.kind === 'label' &&
        exemption.kind.labeler === src &&
        exemption.kind.val === val
      )
    }
    return exemption.kind.kind === 'labeler' && exemption.kind.labeler === src
  })
}

function isListExempt(
  items: KeptExemption[],
  subject: string,
  list: string,
): boolean {
  return items.some(({exemption}) => {
    if (exemption.subject !== subject || exemption.kind.kind !== 'list') {
      return false
    }
    const ref = exemption.kind.list
    const uri =
      ref.kind === 'public'
        ? `at://${ref.uri.did}/${ref.uri.collection}/${ref.uri.rkey}`
        : ref.uri.toString()
    return uri === list
  })
}

type View = Record<string, unknown>

/**
 * Take `items`' exempted labels and list mutes off the views in `body`, and
 * mark the accounts on the reader's hidden mute lists (`mutes`) as muted
 * through that list, unless exempted from it. Returns whether anything
 * changed.
 */
export function stripExempted(
  body: unknown,
  items: KeptExemption[],
  mutes: Map<string, HiddenList> = new Map(),
  blocks: Map<string, HiddenList> = new Map(),
  /** Whether the reader follows `did` through Umbrae, which the AppView never hears of. */
  followsQuietly: (did: string) => boolean = () => false,
  quietFollows = false,
): boolean {
  let changed = false
  const seen = new Set<object>()
  const walk = (value: unknown, depth: number) => {
    if (!value || typeof value !== 'object' || depth > 24) return
    if (seen.has(value)) return
    seen.add(value)
    if (Array.isArray(value)) {
      for (const each of value) walk(each, depth + 1)
      return
    }
    const view = value as View
    const author = (view.author ?? view.creator) as View | undefined
    const subject =
      typeof view.did === 'string' && typeof view.handle === 'string'
        ? view.did
        : typeof author?.did === 'string'
          ? author.did
          : undefined
    if (subject && Array.isArray(view.labels)) {
      const kept = (view.labels as {src?: unknown; val?: unknown}[]).filter(
        label =>
          !isLabelExempt(items, subject, String(label.src), String(label.val)),
      )
      if (kept.length !== view.labels.length) {
        view.labels = kept
        changed = true
      }
    }
    // An account muted only through an exempted list isn't muted.
    if (typeof view.did === 'string' && typeof view.handle === 'string') {
      const viewer = view.viewer as View | undefined
      // Whether the reader follows them, as this view says: a list never
      // blocks or mutes someone the reader follows (blocks of one person do).
      const following = typeof viewer?.following === 'string'
      if (viewer) noteFollowing(view.did, following)
      // Your follows take priority over every list you block or mute with
      // (as on Bluesky): a list's block or mute the AppView set is lifted for
      // anyone you follow, publicly or through Umbrae (which the AppView
      // never hears of). A block of one person still applies.
      const quietly = !following && followsQuietly(view.did)
      const exempt = following || quietly
      if (viewer && exempt) {
        const blockList = (viewer.blockingByList as {uri?: unknown} | undefined)?.uri
        if (blockList !== undefined) {
          delete viewer.blockingByList
          if (viewer.blocking === blockList) delete viewer.blocking
          changed = true
        }
        if (viewer.mutedByList) {
          delete viewer.mutedByList
          viewer.muted = false
          changed = true
        }
      }
      const byList = viewer?.mutedByList as {uri?: unknown} | undefined
      if (
        viewer &&
        typeof byList?.uri === 'string' &&
        isListExempt(items, view.did, byList.uri)
      ) {
        delete viewer.mutedByList
        viewer.muted = false
        changed = true
      }
      // On one of the reader's hidden block lists: blocked through it, as a
      // public block list would, so the stock block rules apply (hidden
      // everywhere for the reader, and no Unblock, which would reach for a
      // public block record that doesn't exist).
      const blockedBy = blocks.get(view.did)
      if (
        blockedBy &&
        !(exempt && !isDirectBlocks(blockedBy)) &&
        !(view.viewer as View | undefined)?.blocking &&
        !isListExempt(items, view.did, blockedBy.uri)
      ) {
        view.viewer = {
          ...(view.viewer ?? {}),
          blocking: hiddenListViewUri(blockedBy),
          blockingByList: {
            $type: 'app.bsky.graph.defs#listViewBasic',
            uri: hiddenListViewUri(blockedBy),
            cid: HIDDEN_LIST_VIEW_CID,
            name: blockedBy.list.name,
            purpose: 'app.bsky.graph.defs#modlist',
          },
        }
        changed = true
      }
      // On one of the reader's hidden mute lists: muted through it, as a
      // public mute list would, so the stock mute rules and wording apply.
      const hidden = mutes.get(view.did)
      if (
        hidden &&
        !exempt &&
        !(view.viewer as View | undefined)?.muted &&
        !isListExempt(items, view.did, hidden.uri)
      ) {
        view.viewer = {
          ...(view.viewer ?? {}),
          muted: true,
          mutedByList: {
            $type: 'app.bsky.graph.defs#listViewBasic',
            uri: hiddenListViewUri(hidden),
            cid: HIDDEN_LIST_VIEW_CID,
            name: hidden.list.name,
            purpose: 'app.bsky.graph.defs#modlist',
          },
        }
        changed = true
      }
    }
    for (const key in view) {
      if (key === 'record' && 'author' in view) continue
      if (key === 'value') continue
      walk(view[key], depth + 1)
    }
  }
  walk(body, 0)
  return changed
}

const READ = /^\/xrpc\/app\.bsky\.[A-Za-z0-9.]+(?:[?#]|$)/
const wrapped = new WeakMap<object, Agent>()

/**
 * The same agent, with the signed-in account's exemptions applied to its
 * AppView reads. Wraps outside the member labelers' merge, so their labels
 * can be exempted too. Idempotent.
 */
export function withLabelExemptions(agent: Agent): Agent {
  const known = wrapped.get(agent)
  if (known) return known
  const proxy = new Proxy(agent, {
    get(target, prop) {
      if (prop === 'fetchHandler') {
        return async (path: `/${string}`, init: RequestInit) => {
          const response = await target.fetchHandler(path, init)
          const method = (init?.method ?? 'GET').toUpperCase()
          if (method !== 'GET' || !READ.test(path) || !response.ok) {
            return response
          }
          const viewer = target.did
          const current = getCurrentClients()
          if (!viewer || current?.did !== viewer) return response
          const items = getExemptions(viewer)
          /* Lists as they apply before this answer: a view below says whether you follow someone on one. */
          const mutes = hiddenMutes(viewer, {listed: true})
          const blocks = hiddenBlocks(viewer, {listed: true})
          /* Your Umbrae follows: a list never blocks or mutes them, public lists the AppView applied included. */
          const quietFollows = hiddenFollowSubjects(viewer).length > 0
          if (!(response.headers.get('content-type') ?? '').includes('json')) {
            return response
          }
          let text: string
          try {
            text = await response.clone().text()
          } catch {
            return response
          }
          /* With nothing of yours to apply, only a list's block or mute (lifted for your follows) can change an answer. */
          const nothingOwn = items.length === 0 && mutes.size === 0 && blocks.size === 0 && !quietFollows
          if (nothingOwn && !text.includes('ByList"')) return response
          let body: unknown
          try {
            body = JSON.parse(text)
          } catch {
            return response
          }
          if (!stripExempted(body, items, mutes, blocks, (did) => isFollowingHidden(viewer, did) === true, quietFollows)) return response
          const headers = new Headers(response.headers)
          headers.delete('content-length')
          headers.delete('content-encoding')
          return new Response(JSON.stringify(body), {
            status: response.status,
            statusText: response.statusText,
            headers,
          })
        }
      }
      const value: unknown = Reflect.get(target, prop, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  wrapped.set(agent, proxy)
  wrapped.set(proxy, proxy)
  return proxy
}
