/*
 * Private accounts, the client side (Umbrae 0.8.1): turning the
 * whole account private and back, follow requests, and reading another
 * owner's private records. The rules are in `rules/private.ts`. Method
 * names and I/O follow the 0.8.1 lexicons (commit 17badd2).
 *
 * - **Turning private** (`turnPrivate`, resumable, each step safe to
 *   repeat): the gate (`!no-unauthenticated` on the public profile, now a
 *   stub without `pinnedPost`), the public declaration naming the serving
 *   app, the private space (a published managedspace naming that app), the
 *   rules, the followers space, `register` at the app, then the move.
 * - **The move:** the PDS's own `tools.umbrae.private.move` first; on
 *   `MethodNotImplemented`, this client's mover: posts newest first with
 *   their gates, then reposts, then likes, in batches of up to 200 writes.
 *   Each record's space copy is looked up first (a repeated create fails
 *   the whole batch), written with `validate: false` (legacy blob refs
 *   rewritten), and only then is the public copy deleted. A record the
 *   space refuses is left public and reported, never dropped. Paced to the
 *   PDS's rate limits; progress is reported as it goes.
 * - **Turning public** (`turnPublic`): every record that doesn't have to
 *   stay inside (`staysPrivate`, to a fixpoint) goes back public with its
 *   own space references rewritten, then the gate and the declaration
 *   come off. The space and the rules stay, so others' words never become
 *   public.
 * - **Resuming:** only a move's direction is kept on the device
 *   (`pendingPrivateMove`); `resumePrivateMove` carries it on at the next
 *   start, looking up each record's other copy as it goes.
 *   `privateMoveLeft` counts what's left, for "moving, N left".
 * - **Approved followers** (v0.9.1, `f810302`): `tools.umbrae.private.approval`
 *   records in the private space, which the app syncs with its own
 *   attestation, so approvals and removals reach it while you're offline
 *   and followers don't see each other. No followers-space grant. An
 *   account made private under 0.8.1 copies its followers-space members
 *   into approvals once (`migrateToApprovals`), then marks its rules
 *   `approvalsInSpace`; every rules rewrite keeps the mark.
 *
 * `PRISM_READS_APPROVALS` gates the migration on the serving app reading
 * approvals (an old app reads the followers space instead); prism does.
 */

import {type Client} from '@atproto/lex'

import {fetchDidWebDocument, findService} from '#/horizon/routing/did-web'
import {readLocal, writeLocal} from '#/horizon/session/local-store'
import {nextTidStr} from '#/horizon/tid-clock'
import {type BlockedPostView, readBlockedPost} from './blocked-post'
import {listFollowers} from './followers'
import {getGroupPolicy} from './groups'
import {
  pdsProcedure,
  pdsQuery,
  pdsQueryBytes,
  type QueryParams,
  UmbraePdsError,
} from './pds'
import {
  applySpaceWrites,
  createSpace,
  getSpaceRecord,
  listSpaceRecords,
  putSpaceRecord,
  type SpaceWrite,
  spaceWrite,
  updateSpace,
} from './protocol'
import {isServiceRef} from './rules/community-key'
import {leaksHidden} from './rules/placement'
import {
  approvalsInSpace,
  checkPrivatePolicy,
  DEFAULT_PRIVATE_RULES,
  FEED_LIKE,
  FEED_POST,
  FEED_POSTGATE,
  FEED_REPOST,
  FEED_THREADGATE,
  goingPublicValue,
  legacyBlobCids,
  NO_UNAUTHENTICATED,
  PRIVATE_APPROVAL,
  PRIVATE_DECLARATION,
  PRIVATE_RULES,
  PRIVATE_SKEY,
  PRIVATE_SPACE_TYPE,
  type PrivateRule,
  privateRulesRecord,
  privateSpace,
  staysPrivate,
  validatePrivateRecord,
  withModernBlobs,
} from './rules/private'
import {managedPolicy, policyToObject} from './rules/space'
import {isValidDid, SpaceRecordUri, type SpaceRef} from './rules/uri'

/**
 * Whether the serving app reads approvals (Umbrae 0.9.1): prism has since
 * 22ad1f3, so the start-up migration runs.
 */
export const PRISM_READS_APPROVALS = true

/** The private-account methods: at the serving app, and `move` at the PDS. */
export const PRIVATE_METHODS = {
  register: 'tools.umbrae.private.register',
  unregister: 'tools.umbrae.private.unregister',
  move: 'tools.umbrae.private.move',
  requestFollow: 'tools.umbrae.private.requestFollow',
  withdrawRequest: 'tools.umbrae.private.withdrawRequest',
  unfollow: 'tools.umbrae.private.unfollow',
  listRequests: 'tools.umbrae.private.listRequests',
  getAccess: 'tools.umbrae.private.getAccess',
  listRecords: 'tools.umbrae.private.listRecords',
  getRecords: 'tools.umbrae.private.getRecords',
  listInteractions: 'tools.umbrae.private.listInteractions',
  getBlob: 'tools.umbrae.private.getBlob',
} as const

const REPO = {
  getRecord: 'com.atproto.repo.getRecord',
  putRecord: 'com.atproto.repo.putRecord',
  deleteRecord: 'com.atproto.repo.deleteRecord',
  listRecords: 'com.atproto.repo.listRecords',
  applyWrites: 'com.atproto.repo.applyWrites',
  getBlob: 'com.atproto.sync.getBlob',
} as const

const PROFILE = 'app.bsky.actor.profile'
const SELF = 'self'

/** A private-account step that can't go ahead; carries a reason. */
export class PrivateAccountError extends Error {
  constructor(
    readonly reason:
      | 'NoServingApp'
      | 'WrongPolicy'
      | 'NotPrivate'
      /** The owner blocks you (v0.10.8): its records, or a hidden block. */
      | 'BlockedByActor'
      /** You block the owner (v0.10.8), as an author feed answers. */
      | 'BlockedActor'
      /** Any other block between you and the owner refuses a request. */
      | 'NotAllowed'
      | 'Unknown',
  ) {
    super(`Private account: ${reason}`)
    this.name = 'PrivateAccountError'
  }
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'RecordNotFound' ||
      error.error === 'SpaceNotFound' ||
      error.status === 404)
  )
}

function isNotImplemented(error: unknown): boolean {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'MethodNotImplemented' || error.status === 501)
  )
}

function ownSpace(did: string): SpaceRef {
  const space = privateSpace(did)
  if (!space.ok) throw new PrivateAccountError('Unknown')
  return space.value
}

// --- Pacing ---------------------------------------------------------------

/** How the mover waits; injected in tests. */
export type Pace = {sleep: (ms: number) => Promise<void>; now: () => number}

const realPace: Pace = {
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  now: () => Date.now(),
}

/** Longest single wait for a rate limit. */
const MAX_WAIT_MS = 60 * 60_000

/**
 * Run `call`, waiting out a 429 until the limit resets (or a minute, then
 * longer) and trying again, for as long as it takes: on a stock PDS a large
 * account moves over days. Any other error is thrown.
 */
async function paced<T>(pace: Pace, call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call()
    } catch (error) {
      if (!(error instanceof UmbraePdsError) || error.status !== 429) {
        throw error
      }
      const until = error.resetAt
        ? error.resetAt - pace.now()
        : 60_000 * 2 ** Math.min(attempt, 5)
      await pace.sleep(Math.min(Math.max(until, 1000), MAX_WAIT_MS))
    }
  }
}

// --- Public repo reads and writes -------------------------------------------

type Listed = {uri: string; cid: string; value: Record<string, unknown>}

async function getPublic(
  pds: Client,
  did: string,
  collection: string,
  rkey: string,
): Promise<{cid?: string; value: Record<string, unknown>} | undefined> {
  try {
    return await pdsQuery<{cid?: string; value: Record<string, unknown>}>(
      pds,
      REPO.getRecord,
      {repo: did, collection, rkey},
    )
  } catch (error) {
    if (isNotFound(error)) return undefined
    throw error
  }
}

async function listPublic(
  pds: Client,
  did: string,
  collection: string,
  cursor: string | undefined,
): Promise<{records: Listed[]; cursor?: string}> {
  const out = await pdsQuery<{records?: Listed[]; cursor?: string}>(
    pds,
    REPO.listRecords,
    {repo: did, collection, limit: '100', ...(cursor ? {cursor} : {})},
  )
  return {
    records: out.records ?? [],
    ...(out.cursor ? {cursor: out.cursor} : {}),
  }
}

async function getInSpace(
  pds: Client,
  did: string,
  collection: string,
  rkey: string,
): Promise<{cid?: string; value?: Record<string, unknown>} | undefined> {
  try {
    const out = (await getSpaceRecord(pds, {
      space: ownSpace(did).toString(),
      repo: did,
      collection,
      rkey,
    })) as {cid?: string; value?: Record<string, unknown>}
    return out.value ? out : undefined
  } catch (error) {
    if (isNotFound(error)) return undefined
    throw error
  }
}

const rkeyOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1)

// --- The declaration and the gate -----------------------------------------

/** An account's private declaration: where its serving app is. */
export type PrivateDeclaration = {servingApp: string; createdAt: string}

function readDeclaration(v: unknown): PrivateDeclaration | undefined {
  const d = (v ?? {}) as {servingApp?: unknown; createdAt?: unknown}
  return typeof d.servingApp === 'string' &&
    isServiceRef(d.servingApp) &&
    typeof d.createdAt === 'string'
    ? {servingApp: d.servingApp, createdAt: d.createdAt}
    : undefined
}

/** Your own declaration, from your PDS; undefined when you're public. */
export async function getOwnPrivateDeclaration(
  pds: Client,
  did: string,
): Promise<PrivateDeclaration | undefined> {
  const out = await getPublic(pds, did, PRIVATE_DECLARATION, SELF)
  return out ? readDeclaration(out.value) : undefined
}

type Fetch = typeof fetch

/** The `#atproto_pds` endpoint in an account's DID document. */
async function pdsEndpoint(
  did: string,
  fetchImpl: Fetch,
): Promise<string | undefined> {
  let doc: Parameters<typeof findService>[0]
  if (did.startsWith('did:plc:')) {
    try {
      const response = await fetchImpl(`https://plc.directory/${did}`)
      doc = response.ok ? await response.json() : undefined
    } catch {
      doc = undefined
    }
  } else {
    doc = await fetchDidWebDocument(did)
  }
  const entry = findService(doc, '#atproto_pds')
  return typeof entry?.serviceEndpoint === 'string'
    ? entry.serviceEndpoint
    : undefined
}

/**
 * Whether `did` is private, and where its serving app is: its public
 * declaration, read without auth from its own PDS. Undefined when it has
 * none (a public account) or can't be read.
 */
export async function getPrivateDeclaration(
  did: string,
  fetchImpl: Fetch = (input, init) => fetch(input, init),
): Promise<PrivateDeclaration | undefined> {
  if (!isValidDid(did)) return undefined
  const endpoint = await pdsEndpoint(did, fetchImpl)
  if (!endpoint) return undefined
  try {
    const url = new URL(`/xrpc/${REPO.getRecord}`, endpoint)
    url.searchParams.set('repo', did)
    url.searchParams.set('collection', PRIVATE_DECLARATION)
    url.searchParams.set('rkey', SELF)
    const response = await fetchImpl(url.toString())
    if (!response.ok) return undefined
    const {value} = (await response.json()) as {value?: unknown}
    return readDeclaration(value)
  } catch {
    return undefined
  }
}

/** What the public profile keeps while private; the rest is dropped. */
export type PrivateStub = {
  displayName?: string
  /** A blob already on the profile, kept as is. */
  avatar?: unknown
  description?: string
}

/** The public profile as a gated stub: `!no-unauthenticated`, no pin. */
export function gatedProfile(
  current: Record<string, unknown> | undefined,
  stub: PrivateStub | 'keep',
): Record<string, unknown> {
  const base: Record<string, unknown> =
    stub === 'keep'
      ? {...(current ?? {})}
      : {
          ...(stub.displayName ? {displayName: stub.displayName} : {}),
          ...(stub.description ? {description: stub.description} : {}),
          ...(stub.avatar ? {avatar: stub.avatar} : {}),
        }
  delete base.pinnedPost
  const labels = labelValues(current)
  return {
    ...base,
    $type: PROFILE,
    labels: {
      $type: 'com.atproto.label.defs#selfLabels',
      values: [
        ...labels.filter(l => l !== NO_UNAUTHENTICATED),
        NO_UNAUTHENTICATED,
      ].map(val => ({val})),
    },
  }
}

function labelValues(profile: Record<string, unknown> | undefined): string[] {
  const labels = profile?.labels as {values?: {val?: unknown}[]} | undefined
  return Array.isArray(labels?.values)
    ? labels.values.flatMap(l => (typeof l?.val === 'string' ? [l.val] : []))
    : []
}

/** The public profile with the gate taken off (the rest as it is). */
export function ungatedProfile(
  current: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const rest = labelValues(current).filter(l => l !== NO_UNAUTHENTICATED)
  const {labels: _labels, ...profile} = current ?? {}
  return {
    ...profile,
    $type: PROFILE,
    ...(rest.length
      ? {
          labels: {
            $type: 'com.atproto.label.defs#selfLabels',
            values: rest.map(val => ({val})),
          },
        }
      : {}),
  }
}

async function putPublic(
  pds: Client,
  did: string,
  collection: string,
  rkey: string,
  record: Record<string, unknown>,
) {
  await pdsProcedure(pds, REPO.putRecord, {
    repo: did,
    collection,
    rkey,
    record,
  })
}

// --- The private space ------------------------------------------------------

/**
 * Your private space, made on first use with a published managed policy
 * naming `app`. One naming another app throws `PrivateAccountError`
 * (`WrongPolicy`): change apps with `changeServingApp`.
 */
export async function ensurePrivateSpace(
  pds: Client,
  did: string,
  app: string,
): Promise<SpaceRef> {
  const space = ownSpace(did)
  try {
    const reason = checkPrivatePolicy(
      space,
      app,
      await getGroupPolicy(pds, space),
    )
    if (reason) throw new PrivateAccountError('WrongPolicy')
    return space
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
  await createSpace(pds, {
    spaceType: PRIVATE_SPACE_TYPE,
    skey: PRIVATE_SKEY,
    policy: policyToObject(managedPolicy(app)),
  })
  return space
}

/** Your rules, as stored; undefined when there's no rules record. */
export async function readOwnPrivateRules(
  pds: Client,
  did: string,
): Promise<Record<string, unknown> | undefined> {
  return (await getInSpace(pds, did, PRIVATE_RULES, SELF))?.value
}

/**
 * Save who may see you: approved followers, people you follow, mutuals,
 * your own lists, any of them (an empty list: you alone). Checked live by
 * the app, so the change applies to everything at once.
 */
export async function savePrivateRules(
  pds: Client,
  did: string,
  allow: PrivateRule[],
  now = () => new Date().toISOString(),
) {
  const existing = await readOwnPrivateRules(pds, did)
  const at = now()
  const createdAt =
    typeof existing?.createdAt === 'string' ? existing.createdAt : at
  // The migration marker: set for a new account, kept on every rewrite.
  const marked = existing ? approvalsInSpace(existing) === true : true
  const record = privateRulesRecord(
    did,
    allow,
    createdAt,
    existing ? at : undefined,
    marked,
  )
  await putSpaceRecord(pds, {
    space: ownSpace(did).toString(),
    repo: did,
    collection: PRIVATE_RULES,
    rkey: SELF,
    record,
  })
}

// --- Calls at the serving app --------------------------------------------

function atApp<T>(
  pds: Client,
  app: string,
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  if (!isServiceRef(app)) throw new PrivateAccountError('NoServingApp')
  return pdsProcedure<T>(pds, method, body, {proxy: app})
}

function queryApp<T>(
  pds: Client,
  app: string,
  method: string,
  params: QueryParams,
): Promise<T> {
  if (!isServiceRef(app)) throw new PrivateAccountError('NoServingApp')
  return pdsQuery<T>(pds, method, params, {proxy: app})
}

/**
 * Register at `app`. It syncs your private space with its own attestation,
 * the rules and approvals with it (v0.9.1), and renews that itself: no
 * followers-space grant or delegation.
 */
async function registerAt(pds: Client, app: string) {
  await atApp(pds, app, PRIVATE_METHODS.register, {})
}

// --- The move -------------------------------------------------------------

/** The mover's progress, after each batch. */
export type MoveProgress = {
  direction: 'private' | 'public'
  /** What it's moving now. */
  collection: string
  /** Records moved so far (each counted once, gates included). */
  moved: number
  /** Records the other side refused, left where they were. */
  refused: string[]
  /** The PDS did it in one go (`tools.umbrae.private.move`). */
  native?: boolean
}

export type MoveOpts = {
  onProgress?: (p: MoveProgress) => void
  /** Stop between batches; the move resumes where it stopped. */
  signal?: AbortSignal
  pace?: Pace
}

/** At most this many writes per batch. */
const BATCH = 200

/** The size of a blob of yours, from its `content-length`. */
async function blobSize(
  pds: Client,
  did: string,
  cid: string,
): Promise<number | undefined> {
  try {
    const {bytes} = await pdsQueryBytes(pds, REPO.getBlob, {did, cid})
    return bytes.byteLength
  } catch {
    return undefined
  }
}

async function modernised(
  pds: Client,
  did: string,
  value: Record<string, unknown>,
): Promise<Record<string, unknown> | undefined> {
  const cids = legacyBlobCids(value)
  if (!cids.length) return value
  const sizes = new Map<string, number>()
  for (const cid of cids) {
    const size = await blobSize(pds, did, cid)
    if (size !== undefined) sizes.set(cid, size)
  }
  try {
    return withModernBlobs(value, sizes)
  } catch {
    return undefined
  }
}

type Planned = {
  collection: string
  rkey: string
  uri: string
  write?: SpaceWrite
}

/** Write a batch into the space; on refusal, one by one to find the refused. */
async function writeIntoSpace(
  pds: Client,
  did: string,
  pace: Pace,
  planned: Planned[],
): Promise<{done: Planned[]; refused: Planned[]}> {
  const space = ownSpace(did).toString()
  const writes = planned.flatMap(p => (p.write ? [p.write] : []))
  if (!writes.length) return {done: planned, refused: []}
  try {
    await paced(pace, () =>
      applySpaceWrites(pds, {space, repo: did, writes, validate: false}),
    )
    return {done: planned, refused: []}
  } catch (error) {
    if (!(error instanceof UmbraePdsError) || error.status === 429) throw error
  }
  const done: Planned[] = []
  const refused: Planned[] = []
  for (const p of planned) {
    if (!p.write) {
      done.push(p)
      continue
    }
    try {
      await paced(pace, () =>
        applySpaceWrites(pds, {
          space,
          repo: did,
          writes: [p.write as SpaceWrite],
          validate: false,
        }),
      )
      done.push(p)
    } catch (error) {
      if (!(error instanceof UmbraePdsError) || error.status === 429)
        throw error
      refused.push(p)
    }
  }
  return {done, refused}
}

/** Plan the space write for one public record: create, update or nothing. */
async function planIn(
  pds: Client,
  did: string,
  collection: string,
  rkey: string,
  cid: string | undefined,
  value: Record<string, unknown>,
): Promise<Planned | undefined> {
  const uri = `at://${did}/${collection}/${rkey}`
  const there = await getInSpace(pds, did, collection, rkey)
  if (there && cid && there.cid === cid) return {collection, rkey, uri}
  const ready = await modernised(pds, did, value)
  if (!ready) return undefined
  return {
    collection,
    rkey,
    uri,
    write: spaceWrite(there ? 'update' : 'create', collection, rkey, ready),
  }
}

async function deletePublic(
  pds: Client,
  did: string,
  pace: Pace,
  done: Planned[],
) {
  if (!done.length) return
  await paced(pace, () =>
    pdsProcedure(pds, REPO.applyWrites, {
      repo: did,
      writes: done.map(p => ({
        $type: 'com.atproto.repo.applyWrites#delete',
        collection: p.collection,
        rkey: p.rkey,
      })),
    }),
  )
}

/** Move every public post, repost and like into the private space. */
async function moveIn(
  pds: Client,
  did: string,
  {onProgress, signal, pace = realPace}: MoveOpts,
): Promise<{moved: number; refused: string[]}> {
  let moved = 0
  const refused: string[] = []
  const skip = new Set<string>()
  for (const collection of [FEED_POST, FEED_REPOST, FEED_LIKE]) {
    let cursor: string | undefined
    for (;;) {
      if (signal?.aborted) return {moved, refused}
      const page = await paced(pace, () =>
        listPublic(pds, did, collection, cursor),
      )
      const todo = page.records.filter(r => !skip.has(r.uri))
      if (!todo.length) {
        if (!page.cursor) break
        cursor = page.cursor
        continue
      }
      const planned: Planned[] = []
      for (const r of todo) {
        if (planned.length >= BATCH - 2) break
        const rkey = rkeyOf(r.uri)
        const plan = await planIn(pds, did, collection, rkey, r.cid, r.value)
        if (!plan) {
          skip.add(r.uri)
          refused.push(r.uri)
          continue
        }
        planned.push(plan)
        // A post moves with its gates, in the same batch.
        if (collection === FEED_POST) {
          for (const gate of [FEED_THREADGATE, FEED_POSTGATE]) {
            const g = await getPublic(pds, did, gate, rkey)
            if (!g) continue
            const gp = await planIn(pds, did, gate, rkey, g.cid, g.value)
            if (gp) planned.push(gp)
          }
        }
      }
      const {done, refused: no} = await writeIntoSpace(pds, did, pace, planned)
      for (const p of no) {
        skip.add(p.uri)
        refused.push(p.uri)
      }
      // Only once the space holds them do the public copies go.
      await deletePublic(pds, did, pace, done)
      moved += done.length
      onProgress?.({
        direction: 'private',
        collection,
        moved,
        refused: [...refused],
      })
    }
  }
  return {moved, refused}
}

/** Move your records back public, all but those that must stay inside. */
async function moveOut(
  pds: Client,
  did: string,
  {onProgress, signal, pace = realPace}: MoveOpts,
): Promise<{moved: number; refused: string[]}> {
  const space = ownSpace(did).toString()
  const collections = [
    FEED_POST,
    FEED_THREADGATE,
    FEED_POSTGATE,
    FEED_REPOST,
    FEED_LIKE,
  ]
  // Everything you hold there, to work out what stays (a fixpoint).
  const entries: {
    uri: string
    collection: string
    cid?: string
    value: Record<string, unknown>
  }[] = []
  for (const collection of collections) {
    let cursor: string | undefined
    for (let page = 0; page < 1000; page++) {
      const out = await paced(pace, () =>
        listSpaceRecords(pds, {
          space,
          repo: did,
          collection,
          limit: 100,
          cursor,
        }),
      )
      for (const r of out.records) {
        if (r.value && typeof r.value === 'object') {
          entries.push({
            uri: r.uri,
            collection,
            ...(r.cid ? {cid: r.cid} : {}),
            value: r.value as Record<string, unknown>,
          })
        }
      }
      cursor = out.cursor
      if (!cursor) break
    }
  }
  const stays = staysPrivate(did, entries)
  let moved = 0
  const refused: string[] = []
  const going = entries.filter(e => !stays.has(e.uri))
  for (const collection of collections) {
    const mine = going.filter(e => e.collection === collection)
    for (let i = 0; i < mine.length; i += BATCH) {
      if (signal?.aborted) return {moved, refused}
      const batch = mine.slice(i, i + BATCH)
      const writes: unknown[] = []
      const done: {rkey: string}[] = []
      for (const e of batch) {
        const rkey = rkeyOf(e.uri)
        const value = goingPublicValue(did, e.value)
        // Never a public record naming a space address: it stays, reported.
        if (leaksHidden(value)) {
          refused.push(e.uri)
          continue
        }
        const there = await getPublic(pds, did, collection, rkey)
        done.push({rkey})
        if (there && e.cid && there.cid === e.cid) continue
        writes.push({
          $type: there
            ? 'com.atproto.repo.applyWrites#update'
            : 'com.atproto.repo.applyWrites#create',
          collection,
          rkey,
          value,
        })
      }
      try {
        if (writes.length) {
          await paced(pace, () =>
            pdsProcedure(pds, REPO.applyWrites, {
              repo: did,
              writes,
              validate: false,
            }),
          )
        }
      } catch (error) {
        if (!(error instanceof UmbraePdsError) || error.status === 429)
          throw error
        refused.push(...batch.map(e => e.uri))
        continue
      }
      // Public again: the space copies go.
      await paced(pace, () =>
        applySpaceWrites(pds, {
          space,
          repo: did,
          writes: done.map(d => spaceWrite('delete', collection, d.rkey)),
        }),
      )
      moved += done.length
      onProgress?.({
        direction: 'public',
        collection,
        moved,
        refused: [...refused],
      })
    }
  }
  return {moved, refused}
}

/**
 * The PDS's own move, when it has one (Aurora-Locus): the records it left
 * where they were, or undefined when it doesn't serve the move.
 */
async function nativeMove(
  pds: Client,
  direction: 'private' | 'public',
): Promise<string[] | undefined> {
  try {
    const out = await pdsProcedure<{refused?: unknown} | undefined>(
      pds,
      PRIVATE_METHODS.move,
      {direction},
    )
    return Array.isArray(out?.refused)
      ? out.refused.filter((u): u is string => typeof u === 'string')
      : []
  } catch (error) {
    if (isNotImplemented(error)) return undefined
    throw error
  }
}

// --- The switch -----------------------------------------------------------

/**
 * Turn your account private, or carry on turning it (every step is safe to
 * repeat): the gate and stub, the declaration, the private space naming
 * `servingApp`, the rules (approved followers unless given), the followers
 * space, `register`, then the move. Returns what moved and what the space
 * refused (left public, for you to delete or keep).
 */
export async function turnPrivate(
  pds: Client,
  did: string,
  {
    servingApp,
    rules,
    stub = 'keep',
    now = () => new Date().toISOString(),
    ...move
  }: {
    servingApp: string
    rules?: PrivateRule[]
    stub?: PrivateStub | 'keep'
  } & MoveOpts & {now?: () => string},
): Promise<{moved: number; refused: string[]; native: boolean}> {
  if (!isServiceRef(servingApp)) throw new PrivateAccountError('NoServingApp')
  setPendingMove(did, 'private')
  // 1. The gate: signed-out viewers stop seeing you at once.
  const profile = await getPublic(pds, did, PROFILE, SELF)
  await putPublic(pds, did, PROFILE, SELF, gatedProfile(profile?.value, stub))
  const declared = await getOwnPrivateDeclaration(pds, did)
  if (declared?.servingApp !== servingApp) {
    await putPublic(pds, did, PRIVATE_DECLARATION, SELF, {
      $type: PRIVATE_DECLARATION,
      servingApp,
      createdAt: declared?.createdAt ?? now(),
    })
  }
  // 2. The space and the rules.
  await ensurePrivateSpace(pds, did, servingApp)
  if (rules || !(await readOwnPrivateRules(pds, did))) {
    await savePrivateRules(
      pds,
      did,
      rules ?? [{kind: 'approvedFollowers'}],
      now,
    )
  }
  // 3. The app told.
  await registerAt(pds, servingApp)
  // 4. The move.
  const native = await nativeMove(pds, 'private')
  if (native) {
    move.onProgress?.({
      direction: 'private',
      collection: FEED_POST,
      moved: 0,
      refused: native,
      native: true,
    })
    setPendingMove(did, undefined)
    return {moved: 0, refused: native, native: true}
  }
  const moved = await moveIn(pds, did, move)
  if (!move.signal?.aborted) setPendingMove(did, undefined)
  return {...moved, native: false}
}

/**
 * Turn your account public again, or carry on turning it: everything that
 * needn't stay inside moves back, then the gate and the declaration come
 * off. The space, the rules and the app's registration stay: interactions
 * inside keep showing only to those who pass the rules.
 */
export async function turnPublic(
  pds: Client,
  did: string,
  move: MoveOpts = {},
): Promise<{moved: number; refused: string[]; native: boolean}> {
  let result: {moved: number; refused: string[]; native: boolean}
  setPendingMove(did, 'public')
  const native = await nativeMove(pds, 'public')
  if (native) {
    result = {moved: 0, refused: native, native: true}
  } else {
    result = {...(await moveOut(pds, did, move)), native: false}
  }
  if (move.signal?.aborted) return result
  const profile = await getPublic(pds, did, PROFILE, SELF)
  if (profile)
    await putPublic(pds, did, PROFILE, SELF, ungatedProfile(profile.value))
  try {
    await pdsProcedure(pds, REPO.deleteRecord, {
      repo: did,
      collection: PRIVATE_DECLARATION,
      rkey: SELF,
    })
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
  setPendingMove(did, undefined)
  return result
}

// --- Resuming a move -----------------------------------------------------

const MOVE_KEY = (did: string) => `umbrae.private.move.${did}`

/** The direction of a move started on this device and not finished. */
export function pendingPrivateMove(
  did: string,
): 'private' | 'public' | undefined {
  const at = readLocal(MOVE_KEY(did))
  return at === 'private' || at === 'public' ? at : undefined
}

function setPendingMove(
  did: string,
  direction: 'private' | 'public' | undefined,
) {
  writeLocal(MOVE_KEY(did), direction)
}

/**
 * Carry on a move this device started (on app start): nothing but its
 * direction is kept, and the move looks up each record's other copy, so it
 * resumes where it stopped. Undefined when there's none to resume.
 */
export async function resumePrivateMove(
  pds: Client,
  did: string,
  move: MoveOpts = {},
): Promise<{moved: number; refused: string[]; native: boolean} | undefined> {
  const direction = pendingPrivateMove(did)
  if (direction === 'public') return turnPublic(pds, did, move)
  if (direction !== 'private') return undefined
  const declared = await getOwnPrivateDeclaration(pds, did)
  if (!declared) {
    setPendingMove(did, undefined)
    return undefined
  }
  return turnPrivate(pds, did, {servingApp: declared.servingApp, ...move})
}

/** Most records counted for "N left", past which it's "more than N". */
const COUNT_CAP = 10_000

/**
 * How many records a move still has to carry: public posts, reposts and
 * likes going private; your records in the space going public (some of
 * them stay inside, so it's an upper bound). Counted up to a cap.
 */
export async function privateMoveLeft(
  pds: Client,
  did: string,
  direction: 'private' | 'public',
): Promise<{left: number; more: boolean}> {
  let left = 0
  const space = ownSpace(did).toString()
  const collections =
    direction === 'private'
      ? [FEED_POST, FEED_REPOST, FEED_LIKE]
      : [FEED_POST, FEED_THREADGATE, FEED_POSTGATE, FEED_REPOST, FEED_LIKE]
  for (const collection of collections) {
    let cursor: string | undefined
    do {
      if (left >= COUNT_CAP) return {left, more: true}
      const page =
        direction === 'private'
          ? await listPublic(pds, did, collection, cursor)
          : await listSpaceRecords(pds, {
              space,
              repo: did,
              collection,
              limit: 100,
              cursor,
            }).catch(error => {
              if (isNotFound(error)) return {records: [], cursor: undefined}
              throw error
            })
      left += page.records.length
      cursor = page.cursor
    } while (cursor)
  }
  return {left, more: false}
}

/** Your account's state, from your own PDS. */
export type PrivateStatus =
  | {state: 'public'}
  | {state: 'private'; servingApp: string}
  /**
   * A move this device started and hasn't finished (`direction`), or
   * declared private with public posts, reposts or likes still to move.
   */
  | {state: 'moving'; servingApp: string; direction: 'private' | 'public'}

export async function getPrivateStatus(
  pds: Client,
  did: string,
): Promise<PrivateStatus> {
  const declared = await getOwnPrivateDeclaration(pds, did)
  if (!declared) return {state: 'public'}
  const pending = pendingPrivateMove(did)
  if (pending) {
    return {
      state: 'moving',
      servingApp: declared.servingApp,
      direction: pending,
    }
  }
  for (const collection of [FEED_POST, FEED_REPOST, FEED_LIKE]) {
    const page = await pdsQuery<{records?: unknown[]}>(pds, REPO.listRecords, {
      repo: did,
      collection,
      limit: '1',
    })
    if (page.records?.length) {
      return {
        state: 'moving',
        servingApp: declared.servingApp,
        direction: 'private',
      }
    }
  }
  return {state: 'private', servingApp: declared.servingApp}
}

/**
 * Move to another serving app: the policy first (until the new app is told,
 * nobody but you reads: fail closed), then register there, then the
 * declaration, then unregister at the old app. A profile space limited by
 * `allowedApps` needs the new app's client ID added (pass it).
 */
export async function changeServingApp(
  pds: Client,
  did: string,
  newApp: string,
  {
    newAppClientId,
    now = () => new Date().toISOString(),
  }: {newAppClientId?: string; now?: () => string} = {},
) {
  if (!isServiceRef(newApp)) throw new PrivateAccountError('NoServingApp')
  const declared = await getOwnPrivateDeclaration(pds, did)
  if (!declared) throw new PrivateAccountError('NotPrivate')
  // v0.10.7: the unfollows stay behind at the old app, so its departures
  // go first.
  if (declared.servingApp !== newApp) {
    await waitingAndDeparted(pds, did, declared.servingApp).catch(() => {})
  }
  const space = ownSpace(did).toString()
  await updateSpace(pds, {space, policy: policyToObject(managedPolicy(newApp))})
  if (newAppClientId) {
    const {addAllowedApp} = await import('./own-profile')
    await addAllowedApp(pds, did, newAppClientId)
  }
  await registerAt(pds, newApp)
  await putPublic(pds, did, PRIVATE_DECLARATION, SELF, {
    $type: PRIVATE_DECLARATION,
    servingApp: newApp,
    createdAt: declared.createdAt ?? now(),
  })
  if (declared.servingApp !== newApp) {
    try {
      await atApp(pds, declared.servingApp, PRIVATE_METHODS.unregister, {})
    } catch {
      // An old app that's gone fails closed anyway: the policy names the new.
    }
  }
}

// --- Follow requests -------------------------------------------------------

/** Where `actor`'s requests and reads go: their serving app. */
async function appOf(actor: string, app?: string): Promise<string> {
  const at = app ?? (await getPrivateDeclaration(actor))?.servingApp
  if (!at) throw new PrivateAccountError('NotPrivate')
  return at
}

/**
 * Ask a private account to approve you as a follower. Returns `allowed`
 * when you already pass its rules, else `requested`.
 */
export async function requestFollow(
  pds: Client,
  actor: string,
  {app}: {app?: string} = {},
): Promise<'requested' | 'allowed'> {
  return (await requestFollowState(pds, actor, {app})).state
}

/**
 * Ask to follow a Private account, with whether you now follow it
 * (v0.10.7): `following` is true only when an approval of you counts.
 * Throws `PrivateAccountError('BlockedByActor')` when its owner blocks you.
 */
export async function requestFollowState(
  pds: Client,
  actor: string,
  {app}: {app?: string} = {},
): Promise<{state: 'requested' | 'allowed'; following: boolean}> {
  let out: {state?: unknown; following?: unknown} | undefined
  try {
    out = await atApp<{state?: unknown; following?: unknown} | undefined>(
      pds,
      await appOf(actor, app),
      PRIVATE_METHODS.requestFollow,
      {actor},
    )
  } catch (error) {
    // v0.10.8: an owner who hidden-blocks you refuses with BlockedByActor,
    // any other block with NotAllowed.
    if (
      error instanceof UmbraePdsError &&
      (error.error === 'BlockedByActor' || error.error === 'NotAllowed')
    ) {
      throw new PrivateAccountError(error.error)
    }
    throw error
  }
  const state = out?.state === 'allowed' ? 'allowed' : 'requested'
  return {state, following: state === 'allowed' && out?.following === true}
}

/** Withdraw a follow request. */
export async function withdrawRequest(
  pds: Client,
  actor: string,
  {app}: {app?: string} = {},
) {
  await atApp(pds, await appOf(actor, app), PRIVATE_METHODS.withdrawRequest, {
    actor,
  })
}

/** Where you stand with a private account. */
/**
 * Your access to a Private account. `blocked` (v0.10.8): its owner blocks
 * you, so there's nothing to request; never shown as a block notice.
 */
export type PrivateAccess =
  'owner' | 'allowed' | 'requested' | 'blocked' | 'none'

export async function getPrivateAccess(
  pds: Client,
  actor: string,
  {app}: {app?: string} = {},
): Promise<PrivateAccess> {
  return (await getPrivateAccessState(pds, actor, {app})).state
}

function accessOf(out: {state?: unknown; following?: unknown} | undefined): {
  state: PrivateAccess
  following: boolean
} {
  const state =
    (['owner', 'allowed', 'requested', 'blocked'] as const).find(
      s => s === out?.state,
    ) ?? 'none'
  return {state, following: state === 'allowed' && out?.following === true}
}

/**
 * Your access to a Private account, with whether you follow it (v0.10.7):
 * `following` is true only when you're allowed through an approval of you,
 * not through its owner's other rules. Show "Following" and "Unfollow"
 * only then.
 */
export async function getPrivateAccessState(
  pds: Client,
  actor: string,
  {app}: {app?: string} = {},
): Promise<{state: PrivateAccess; following: boolean}> {
  const out = await queryApp<{state?: unknown; following?: unknown}>(
    pds,
    await appOf(actor, app),
    PRIVATE_METHODS.getAccess,
    {actor},
  )
  return accessOf(out)
}

/**
 * Stop following a Private account (v0.10.7): its serving app records the
 * unfollow, and none of its owner's approvals of you count until you ask
 * again, when the owner approves anew. Your replies, likes and reposts
 * inside then hide, unless its other rules admit you: say so first. A
 * public follow you wrote (`publicFollow`, its address) and a hidden follow
 * of it go too. Returns your new access.
 */
export async function unfollowPrivate(
  pds: Client,
  actor: string,
  {app, publicFollow}: {app?: string; publicFollow?: string} = {},
): Promise<{state: PrivateAccess; following: boolean}> {
  const out = await atApp<{state?: unknown; following?: unknown} | undefined>(
    pds,
    await appOf(actor, app),
    PRIVATE_METHODS.unfollow,
    {actor},
  )
  const did = pds.assertDid
  // Only your own public follow, by its address.
  const follow = publicFollow?.match(
    /^at:\/\/([^/]+)\/app\.bsky\.graph\.follow\/([^/]+)$/,
  )
  if (follow && follow[1] === did) {
    try {
      await pdsProcedure(pds, REPO.deleteRecord, {
        repo: did,
        collection: 'app.bsky.graph.follow',
        rkey: follow[2],
      })
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
  }
  const {unfollowHidden} = await import('./follows')
  await unfollowHidden(pds, actor)
  return {...accessOf(out), following: false}
}

/** One account asking to follow you. */
export type FollowRequest = {did: string; handle?: string; createdAt?: string}

/** Requests to follow you, from your serving app (you only). */
export async function listFollowRequests(
  pds: Client,
  did: string,
  {cursor, limit, app}: {cursor?: string; limit?: number; app?: string} = {},
): Promise<{requests: FollowRequest[]; cursor?: string}> {
  const at = await appOf(
    did,
    app ?? (await getOwnPrivateDeclaration(pds, did))?.servingApp,
  )
  const out = await queryApp<{
    requests?: unknown
    cursor?: unknown
    departures?: unknown
  }>(pds, at, PRIVATE_METHODS.listRequests, {
    ...(cursor ? {cursor} : {}),
    ...(limit ? {limit: String(limit)} : {}),
  })
  // Departures (v0.10.7), on a call without a cursor: delete exactly those
  // approvals, quietly.
  if (!cursor) await clearDepartures(pds, did, readDepartures(out.departures))
  const requests = Array.isArray(out.requests)
    ? out.requests.flatMap(r => {
        const each = (r ?? {}) as Record<string, unknown>
        return typeof each.did === 'string' && isValidDid(each.did)
          ? [
              {
                did: each.did,
                ...(typeof each.handle === 'string'
                  ? {handle: each.handle}
                  : {}),
                ...(typeof each.createdAt === 'string'
                  ? {createdAt: each.createdAt}
                  : {}),
              },
            ]
          : []
      })
    : []
  return {
    requests,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/** An account that unfollowed, and its approvals that no longer count. */
type Departure = {did: string; approvals: string[]}

function readDepartures(v: unknown): Departure[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(raw => {
    const d = (raw ?? {}) as {did?: unknown; approvals?: unknown}
    if (typeof d.did !== 'string' || !isValidDid(d.did)) return []
    const approvals = Array.isArray(d.approvals)
      ? d.approvals.filter((k): k is string => typeof k === 'string')
      : []
    return approvals.length ? [{did: d.did, approvals}] : []
  })
}

/**
 * Delete departed approvals: exactly the listed keys, and only those that
 * are approvals of the account they're listed for, so a newer approval of
 * anyone is never touched. Never throws; what's left is listed again.
 */
async function clearDepartures(
  pds: Client,
  did: string,
  departures: Departure[],
) {
  if (!departures.length) return
  try {
    const mine = new Map(
      (await ownApprovals(pds, did)).map(a => [a.rkey, a.subject]),
    )
    const gone = departures.flatMap(d =>
      d.approvals.filter(rkey => mine.get(rkey) === d.did),
    )
    const space = ownSpace(did).toString()
    for (let i = 0; i < gone.length; i += APPROVALS_BATCH) {
      await applySpaceWrites(pds, {
        space,
        repo: did,
        writes: gone
          .slice(i, i + APPROVALS_BATCH)
          .map(rkey => spaceWrite('delete', PRIVATE_APPROVAL, rkey)),
      })
    }
  } catch {
    // Listed again at the next read.
  }
}

/**
 * Every request waiting at your serving app, and the accounts in its
 * departures, clearing those (`listFollowRequests`). Up to 20 pages.
 */
async function waitingAndDeparted(
  pds: Client,
  did: string,
  app?: string,
): Promise<{requests: Set<string>; departed: Set<string>}> {
  const at = await appOf(
    did,
    app ?? (await getOwnPrivateDeclaration(pds, did))?.servingApp,
  )
  const requests = new Set<string>()
  const departed = new Set<string>()
  let cursor: string | undefined
  for (let page = 0; page < 20; page++) {
    const out = await queryApp<{
      requests?: unknown
      cursor?: unknown
      departures?: unknown
    }>(pds, at, PRIVATE_METHODS.listRequests, {
      ...(cursor ? {cursor} : {}),
      limit: '100',
    })
    if (!cursor) {
      const departures = readDepartures(out.departures)
      for (const d of departures) departed.add(d.did)
      await clearDepartures(pds, did, departures)
    }
    for (const r of Array.isArray(out.requests) ? out.requests : []) {
      const each = (r ?? {}) as {did?: unknown}
      if (typeof each.did === 'string') requests.add(each.did)
    }
    cursor = typeof out.cursor === 'string' ? out.cursor : undefined
    if (!cursor) break
  }
  return {requests, departed}
}

/** One account you've approved, with its approval records. */
export type ApprovedFollower = {
  did: string
  /** Its approvals' addresses (one, usually). */
  uris: string[]
  /** When you first approved it. */
  createdAt: string
}

/** Your approvals as stored, from your private space. */
async function ownApprovals(
  pds: Client,
  did: string,
): Promise<{uri: string; rkey: string; subject: string; createdAt: string}[]> {
  const space = ownSpace(did)
  const out: {uri: string; rkey: string; subject: string; createdAt: string}[] =
    []
  let cursor: string | undefined
  for (let page = 0; page < 1000; page++) {
    let listed: Awaited<ReturnType<typeof listSpaceRecords>>
    try {
      listed = await listSpaceRecords(pds, {
        space: space.toString(),
        repo: did,
        collection: PRIVATE_APPROVAL,
        limit: 100,
        cursor,
      })
    } catch (error) {
      if (isNotFound(error)) return out
      throw error
    }
    for (const r of listed.records) {
      const uri = SpaceRecordUri.parse(r.uri)
      if (!uri.ok || !r.value || typeof r.value !== 'object') continue
      try {
        const read = validatePrivateRecord(
          uri.value,
          r.value as Record<string, unknown>,
        )
        if (read?.kind === 'approval') {
          out.push({
            uri: r.uri,
            rkey: uri.value.rkey,
            subject: read.subject,
            createdAt: read.createdAt,
          })
        }
      } catch {
        // Not a valid approval: it counts for nothing.
      }
    }
    cursor = listed.cursor
    if (!cursor) break
  }
  return out
}

/** The accounts you've approved as followers, oldest approval first. */
export async function listApprovedFollowers(
  pds: Client,
  did: string,
): Promise<ApprovedFollower[]> {
  const bySubject = new Map<string, ApprovedFollower>()
  for (const a of await ownApprovals(pds, did)) {
    const held = bySubject.get(a.subject)
    if (held) {
      held.uris.push(a.uri)
      if (a.createdAt < held.createdAt) held.createdAt = a.createdAt
    } else {
      bySubject.set(a.subject, {
        did: a.subject,
        uris: [a.uri],
        createdAt: a.createdAt,
      })
    }
  }
  return [...bySubject.values()].sort((x, y) =>
    x.createdAt.localeCompare(y.createdAt),
  )
}

/** At most this many writes in one approvals batch. */
const APPROVALS_BATCH = 200

function approvalWrite(subject: string, rkey: string, createdAt: string) {
  return spaceWrite('create', PRIVATE_APPROVAL, rkey, {
    $type: PRIVATE_APPROVAL,
    subject,
    createdAt,
  })
}

/**
 * Approve requests (v0.9.1): an approval record for each account not yet
 * approved, in your private space, which the app sees at once. Written
 * with validation unset (a PDS that doesn't know the lexicon refuses it).
 * Declining is just not approving.
 */
export async function approveFollowRequests(
  pds: Client,
  did: string,
  dids: string[],
  now = () => new Date().toISOString(),
) {
  // Only from requests (v0.10.7): an account that unfollowed asks again
  // before an approval of it counts. Reading them clears departures first.
  const {requests} = await waitingAndDeparted(pds, did)
  const have = new Set((await ownApprovals(pds, did)).map(a => a.subject))
  const todo = [...new Set(dids)].filter(
    d => isValidDid(d) && d !== did && !have.has(d) && requests.has(d),
  )
  const space = ownSpace(did).toString()
  const at = now()
  for (let i = 0; i < todo.length; i += APPROVALS_BATCH) {
    await applySpaceWrites(pds, {
      space,
      repo: did,
      writes: todo
        .slice(i, i + APPROVALS_BATCH)
        .map(d => approvalWrite(d, nextTidStr(did), at)),
    })
  }
}

/** Remove a follower: every approval of theirs goes. */
export async function removeApprovedFollower(
  pds: Client,
  did: string,
  subject: string,
) {
  const mine = (await ownApprovals(pds, did)).filter(a => a.subject === subject)
  const space = ownSpace(did).toString()
  for (let i = 0; i < mine.length; i += APPROVALS_BATCH) {
    await applySpaceWrites(pds, {
      space,
      repo: did,
      writes: mine
        .slice(i, i + APPROVALS_BATCH)
        .map(a => spaceWrite('delete', PRIVATE_APPROVAL, a.rkey)),
    })
  }
}

/**
 * The one-time move from the followers space to approvals, for an account
 * made private under 0.8.1 (run at start, once the serving app reads
 * approvals and the session has the approval scope). Each follower with no
 * approval gets one; the rules are rewritten with `approvalsInSpace: true`
 * in the same batch as the last approvals. Interrupted, it runs again
 * safely; once marked, it never runs again, so a follower removed later
 * isn't approved again. Returns whether it ran and how many it copied.
 */
export async function migrateToApprovals(
  pds: Client,
  did: string,
  now = () => new Date().toISOString(),
): Promise<{ran: boolean; copied: number}> {
  if (!(await getOwnPrivateDeclaration(pds, did)))
    return {ran: false, copied: 0}
  const rules = await readOwnPrivateRules(pds, did)
  const marker = approvalsInSpace(rules)
  // Marked (or a marker the account can't read): never again.
  if (marker !== false) return {ran: false, copied: 0}
  // v0.10.7: never an account waiting in requests or that unfollowed.
  const {requests, departed} = await waitingAndDeparted(pds, did)
  const have = new Set((await ownApprovals(pds, did)).map(a => a.subject))
  const members = (await listFollowers(pds, did))
    .map(m => m.did)
    .filter(
      d => d !== did && !have.has(d) && !requests.has(d) && !departed.has(d),
    )
  const at = now()
  const approvals = [...new Set(members)].map(d =>
    approvalWrite(d, nextTidStr(did), at),
  )
  const rulesWrite = spaceWrite(
    rules ? 'update' : 'create',
    PRIVATE_RULES,
    SELF,
    rules
      ? {...rules, approvalsInSpace: true, updatedAt: at}
      : privateRulesRecord(did, DEFAULT_PRIVATE_RULES, at, undefined, true),
  )
  const space = ownSpace(did).toString()
  // At most 199 approvals beside the rules in the last batch.
  let i = 0
  while (approvals.length - i > APPROVALS_BATCH - 1) {
    await applySpaceWrites(pds, {
      space,
      repo: did,
      writes: approvals.slice(i, i + APPROVALS_BATCH),
    })
    i += APPROVALS_BATCH
  }
  await applySpaceWrites(pds, {
    space,
    repo: did,
    writes: [...approvals.slice(i), rulesWrite],
  })
  return {ran: true, copied: approvals.length}
}

// --- Reading another owner's private records -------------------------------

/** A record as the read surface gives it: raw, for native renderers. */
export type PrivateRecordView = {
  uri: string
  cid: string
  author: string
  value: Record<string, unknown>
}

function readViews(v: unknown): PrivateRecordView[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(r => {
    const each = (r ?? {}) as Record<string, unknown>
    return typeof each.uri === 'string' &&
      typeof each.cid === 'string' &&
      typeof each.author === 'string' &&
      each.value &&
      typeof each.value === 'object'
      ? [
          {
            uri: each.uri,
            cid: each.cid,
            author: each.author,
            value: each.value as Record<string, unknown>,
          },
        ]
      : []
  })
}

/** An owner's records in one collection, newest first, as you may see them. */
export async function listPrivateRecords(
  pds: Client,
  actor: string,
  collection: string,
  {cursor, app}: {cursor?: string; app?: string} = {},
): Promise<{records: PrivateRecordView[]; cursor?: string}> {
  let out: {records?: unknown; cursor?: unknown}
  try {
    out = await queryApp<{records?: unknown; cursor?: unknown}>(
      pds,
      await appOf(actor, app),
      PRIVATE_METHODS.listRecords,
      {actor, collection, ...(cursor ? {cursor} : {})},
    )
  } catch (error) {
    // v0.10.8: a block either way, hidden ones included, as an author feed
    // answers it: "This account has blocked you" or "You blocked this
    // account".
    if (
      error instanceof UmbraePdsError &&
      (error.error === 'BlockedByActor' || error.error === 'BlockedActor')
    ) {
      throw new PrivateAccountError(error.error)
    }
    throw error
  }
  return {
    records: readViews(out.records),
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/**
 * Records by address (either form, up to 25, all one owner's), each one
 * you may see; the rest are left out (not found and not allowed alike).
 */
export async function getPrivateRecords(
  pds: Client,
  owner: string,
  uris: string[],
  {app}: {app?: string} = {},
): Promise<PrivateRecordView[]> {
  return (await getPrivateRecordsAndBlocked(pds, owner, uris, {app})).records
}

/**
 * Records by address as `getPrivateRecords` reads them, and those whose
 * author blocks you, or whom you block, where that block alone hides them
 * (v0.10.8), as Bluesky's `blockedPost`.
 */
export async function getPrivateRecordsAndBlocked(
  pds: Client,
  owner: string,
  uris: string[],
  {app}: {app?: string} = {},
): Promise<{records: PrivateRecordView[]; blocked: BlockedPostView[]}> {
  if (!uris.length) return {records: [], blocked: []}
  const out = await queryApp<{records?: unknown}>(
    pds,
    await appOf(owner, app),
    PRIVATE_METHODS.getRecords,
    // An array: the name repeated.
    {uris: uris.slice(0, 25)},
  )
  return {
    records: readViews(out.records),
    blocked: readBlocked(out.records, pds.assertDid),
  }
}

/** The blocked posts among served items, as Bluesky's. */
function readBlocked(v: unknown, me: string): BlockedPostView[] {
  return Array.isArray(v)
    ? v.flatMap(raw => {
        const b = readBlockedPost(raw, me)
        return b ? [b] : []
      })
    : []
}

/** Replies, likes, reposts and quotes of one record, inside and public. */
export async function listPrivateInteractions(
  pds: Client,
  owner: string,
  subject: string,
  {
    collection,
    cursor,
    app,
  }: {collection?: string; cursor?: string; app?: string} = {},
): Promise<{
  records: PrivateRecordView[]
  cursor?: string
  /**
   * Replies and quotes left out for a block either way (v0.10.8), as
   * Bluesky's `blockedPost`; likes and reposts by such authors just aren't
   * there.
   */
  blocked: BlockedPostView[]
}> {
  const out = await queryApp<{
    records?: unknown
    cursor?: unknown
    blocked?: unknown
  }>(pds, await appOf(owner, app), PRIVATE_METHODS.listInteractions, {
    subject,
    ...(collection ? {collection} : {}),
    ...(cursor ? {cursor} : {}),
  })
  return {
    records: readViews(out.records),
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
    blocked: readBlocked(out.blocked, pds.assertDid),
  }
}

/**
 * A page of your Private timeline at one serving app (v0.10.10): posts and
 * reposts from the Private accounts you follow there that let you in, and
 * your own, newest first by `sortAt`. Raw, as the read surface gives them.
 * The cursor is there only on a full page.
 */
export async function getPrivateTimeline(
  pds: Client,
  app: string,
  {cursor, limit}: {cursor?: string; limit?: number} = {},
): Promise<{items: {record: PrivateRecordView; sortAt: string}[]; cursor?: string}> {
  const out = await queryApp<{items?: unknown; cursor?: unknown}>(
    pds,
    app,
    'tools.umbrae.private.getTimeline',
    {...(limit ? {limit: String(limit)} : {}), ...(cursor ? {cursor} : {})},
  )
  const list = Array.isArray(out.items) ? out.items : []
  const items = list.flatMap(raw => {
    const each = (raw ?? {}) as Record<string, unknown>
    const [record] = readViews([each.record])
    return record && typeof each.sortAt === 'string' ? [{record, sortAt: each.sortAt}] : []
  })
  return {items, ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {})}
}

/**
 * Your Private-account notifications at a serving app (Umbrae 0.10.11),
 * newest first: as an owner, likes, reposts, replies, quotes and follow
 * requests on yours; for anyone, mentions in Private accounts that let you
 * in, and your follow requests approved. Each with the record's address,
 * its value, and whether it's read.
 */
export type PrivateNotificationItem = {
  /** The record's address and CID: not on follow-request or follow-approved. */
  uri?: string
  cid?: string
  /** The other party: the one who acted, or for follow-approved the owner. */
  author: string
  reason: string
  reasonSubject?: string
  value?: Record<string, unknown>
  isRead: boolean
  indexedAt: string
}

export async function listPrivateNotifications(
  pds: Client,
  app: string,
  {cursor, limit}: {cursor?: string; limit?: number} = {},
): Promise<{notifications: PrivateNotificationItem[]; cursor?: string; seenAt?: string}> {
  const out = await queryApp<{notifications?: unknown; cursor?: unknown; seenAt?: unknown}>(
    pds,
    app,
    'tools.umbrae.private.listNotifications',
    {...(limit ? {limit: String(limit)} : {}), ...(cursor ? {cursor} : {})},
  )
  const list = Array.isArray(out.notifications) ? out.notifications : []
  const notifications = list.flatMap((raw): PrivateNotificationItem[] => {
    const n = (raw ?? {}) as Record<string, unknown>
    const author = (n.author ?? {}) as Record<string, unknown>
    if (typeof n.reason !== 'string' || typeof n.indexedAt !== 'string' || typeof author.did !== 'string') return []
    return [
      {
        ...(typeof n.uri === 'string' ? {uri: n.uri} : {}),
        ...(typeof n.cid === 'string' ? {cid: n.cid} : {}),
        author: author.did,
        reason: n.reason,
        ...(typeof n.reasonSubject === 'string' ? {reasonSubject: n.reasonSubject} : {}),
        ...(n.record && typeof n.record === 'object' ? {value: n.record as Record<string, unknown>} : {}),
        isRead: n.isRead === true,
        indexedAt: n.indexedAt,
      },
    ]
  })
  return {
    notifications,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
    ...(typeof out.seenAt === 'string' ? {seenAt: out.seenAt} : {}),
  }
}

/** How many of your Private-account notifications are unread, at a serving app. */
export async function getPrivateUnreadCount(pds: Client, app: string): Promise<number> {
  const out = await queryApp<{count?: unknown}>(pds, app, 'tools.umbrae.private.getUnreadCount', {})
  return typeof out.count === 'number' ? out.count : 0
}

/** Mark your Private-account notifications seen up to `seenAt`, at a serving app. */
export async function updatePrivateSeen(pds: Client, app: string, seenAt: string): Promise<void> {
  await atApp(pds, app, 'tools.umbrae.private.updateSeen', {seenAt})
}

/** A raw notification of your own Private account: an interaction inside it, or a follow request. */
export type PrivateNotificationView = {
  reason: string
  author: string
  record?: PrivateRecordView
  indexedAt: string
}

/**
 * Your Private-account notifications at a serving app, newest first: as an
 * owner, likes, reposts, replies and quotes inside yours, and follow
 * requests; and for anyone, mentions of you in Private accounts that let
 * you in. Raw, as the read surface gives them. Without `app`, your own
 * account's serving app.
 */
export async function listOwnPrivateNotifications(
  pds: Client,
  {cursor, app}: {cursor?: string; app?: string} = {},
): Promise<{notifications: PrivateNotificationView[]; cursor?: string}> {
  const did = pds.assertDid
  const out = await queryApp<{notifications?: unknown; cursor?: unknown}>(
    pds,
    await appOf(did, app),
    'app.nearhorizon.umbrae.listPrivateNotifications',
    {limit: '30', ...(cursor ? {cursor} : {})},
  )
  const list = Array.isArray(out.notifications) ? out.notifications : []
  const notifications = list.flatMap(raw => {
    const n = (raw ?? {}) as Record<string, unknown>
    if (typeof n.reason !== 'string' || typeof n.author !== 'string' || typeof n.indexedAt !== 'string') return []
    const [record] = readViews(n.record ? [n.record] : [])
    return [{reason: n.reason, author: n.author, indexedAt: n.indexedAt, ...(record ? {record} : {})}]
  })
  return {
    notifications,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/** A blob a record you may see refers to, through the owner's app. */
export async function getPrivateBlob(
  pds: Client,
  actor: string,
  cid: string,
  {app}: {app?: string} = {},
): Promise<{bytes: ArrayBuffer; type: string}> {
  const at = await appOf(actor, app)
  if (!isServiceRef(at)) throw new PrivateAccountError('NoServingApp')
  return pdsQueryBytes(pds, PRIVATE_METHODS.getBlob, {actor, cid}, {proxy: at})
}
