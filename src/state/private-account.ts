import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  approveFollowRequests,
  type ApprovedFollower,
  listApprovedFollowers,
  migrateToApprovals,
  PRISM_READS_APPROVALS,
  removeApprovedFollower,
  type FollowRequest,
  getPrivateAccess,
  getPrivateAccessState,
  getPrivateDeclaration,
  getPrivateStatus,
  pendingPrivateMove,
  privateMoveLeft,
  resumePrivateMove,
  listFollowRequests,
  type MoveProgress,
  type PrivateAccess,
  PrivateAccountError,
  type PrivateRule,
  type PrivateStatus,
  readOwnPrivateRules,
  requestFollowState,
  savePrivateRules,
  turnPrivate,
  turnPublic,
  unfollowPrivate,
  withdrawRequest,
} from '#/horizon/umbrae/private-account'
import {setOwnPrivate} from '#/horizon/umbrae/private-writes'
import {servingManagingApp} from '#/horizon/umbrae/profile-scopes'
import {addToFollowersGroup, removeFromFollowersGroup} from './umbrae-social'
import {umbraePrivateGranted} from '#/horizon/umbrae/gate'
import {readPrivateRules} from '#/horizon/umbrae/rules/private'

/*
 * Private account (Umbrae v0.8.1): one switch puts the whole account behind
 * an Umbrae boundary. Signed-out viewers stop seeing it at once; its posts,
 * reposts and likes then move inside, batch by batch (resumable), and only
 * the people its rules let in see them. Follows, blocks and lists stay public.
 * Going public moves them back out. Kept for the signed-in account only.
 */

const store = createRoot(() => {
  const [status, setStatus] = createSignal<PrivateStatus>()
  const [progress, setProgress] = createSignal<MoveProgress>()
  const [running, setRunning] = createSignal<'private' | 'public'>()
  const [requests, setRequests] = createSignal<FollowRequest[]>()
  return {status, setStatus, progress, setProgress, running, setRunning, requests, setRequests}
})

let forDid: string | undefined
let abort: AbortController | undefined

function sameAccount() {
  const did = getCurrentClients()?.did
  if (did !== forDid) {
    forDid = did
    abort?.abort()
    store.setStatus(undefined)
    store.setProgress(undefined)
    store.setRunning(undefined)
    store.setRequests(undefined)
  }
}

/** Your account's state: public, private, or private with records still moving in. Undefined until read. */
export function privateStatus(): PrivateStatus | undefined {
  sameAccount()
  return store.status()
}
export const moveProgress = () => store.progress()
/** Which way a move is running now, if one is. */
export const moving = () => store.running()

export async function refreshPrivateStatus(): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) return
  sameAccount()
  const s = await getPrivateStatus(c.pdsClient, c.did)
  if (getCurrentClients()?.did === c.did) store.setStatus(s)
}

/** The rules: who sees the account (approved followers unless you chose otherwise). */
export async function readRules(): Promise<PrivateRule[]> {
  const c = getCurrentClients()
  if (!c?.did) return []
  return readPrivateRules(c.did, (await readOwnPrivateRules(c.pdsClient, c.did)) as never)
}

export async function saveRules(rules: PrivateRule[]): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  await savePrivateRules(c.pdsClient, c.did, rules)
}

/**
 * Make the account private (or carry on moving where it stopped). Progress
 * shows as it goes; `stopMoving` pauses between batches.
 */
export async function startPrivate(rules: PrivateRule[]): Promise<{moved: number; refused: string[]}> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  if (store.running()) throw new Error('A move is already running.')
  const servingApp = await servingManagingApp()
  if (!servingApp) throw new PrivateAccountError('NoServingApp')
  /*
   * Ask the Umbrae service first, before anything changes: one without
   * Private accounts would leave the account half-switched (gated and
   * declared, with nothing able to serve it).
   */
  try {
    await getPrivateAccess(c.pdsClient, c.did)
  } catch (e) {
    if (e instanceof Error && /MethodNotImplemented|\b501\b/.test(e.message)) throw e
  }
  /* From here on, what you post goes into your private space. */
  setOwnPrivate(c.did, true)
  return run('private', (signal) =>
    turnPrivate(c.pdsClient, c.did, {servingApp, rules, onProgress: (p) => store.setProgress(p), signal}),
  )
}

/** Make the account public again: its records move back out, except those that must stay inside. */
export async function startPublic(): Promise<{moved: number; refused: string[]}> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  if (store.running()) throw new Error('A move is already running.')
  const out = await run('public', (signal) => turnPublic(c.pdsClient, c.did, {onProgress: (p) => store.setProgress(p), signal}))
  /* Read again on the next write: public once the declaration is gone. */
  setOwnPrivate(c.did, false)
  return out
}

async function run(direction: 'private' | 'public', go: (signal: AbortSignal) => Promise<{moved: number; refused: string[]}>) {
  abort = new AbortController()
  store.setRunning(direction)
  store.setProgress({direction, collection: '', moved: 0, refused: []})
  try {
    return await go(abort.signal)
  } finally {
    store.setRunning(undefined)
    abort = undefined
    void refreshPrivateStatus()
  }
}

/**
 * A move this device started and didn't finish (the app closed part way):
 * carried on at start-up, with its progress shown as usual.
 */
export async function resumePendingMove(): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did || store.running()) return
  const direction = pendingPrivateMove(c.did)
  if (!direction) return
  await run(direction, async (signal) => (await resumePrivateMove(c.pdsClient, c.did, {onProgress: (p) => store.setProgress(p), signal})) ?? {moved: 0, refused: []})
}

/** How many records are still to move that way ("more" when there are more than were counted). */
export async function movesLeft(direction: 'private' | 'public'): Promise<{left: number; more: boolean}> {
  const c = getCurrentClients()
  if (!c?.did) return {left: 0, more: false}
  return privateMoveLeft(c.pdsClient, c.did, direction)
}

/** Pause a running move; it carries on from there next time. */
export function stopMoving() {
  abort?.abort()
}

/* ---- Follow requests (yours, as a Private account) ---- */

export const followRequests = () => store.requests()

export async function refreshFollowRequests(): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) return
  const all: FollowRequest[] = []
  let cursor: string | undefined
  for (let i = 0; i < 10; i++) {
    const page = await listFollowRequests(c.pdsClient, c.did, {cursor, limit: 100})
    all.push(...page.requests)
    cursor = page.cursor
    if (!cursor) break
  }
  if (getCurrentClients()?.did === c.did) store.setRequests(all)
}
/** Approve: they become approved followers and see the account. */
export async function approve(dids: string[]): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  await approveFollowRequests(c.pdsClient, c.did, dids)
  store.setRequests((r) => r?.filter((x) => !dids.includes(x.did)))
  /* They join the Umbrae Followers group too, so they see your Followers posts. */
  await addToFollowersGroup(dids).catch((e) => {
    throw new Error(`Approved, but they couldn’t be added to your Umbrae Followers group: ${e instanceof Error ? e.message : String(e)}`)
  })
}

/* ---- Your approved followers (v0.9.1: approvals in your private space) ---- */

const approvedStore = createRoot(() => {
  const [list, setList] = createSignal<ApprovedFollower[]>()
  return {list, setList}
})
export const approvedFollowers = () => approvedStore.list()

export async function refreshApprovedFollowers(): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) return
  const list = await listApprovedFollowers(c.pdsClient, c.did)
  if (getCurrentClients()?.did === c.did) approvedStore.setList(list)
}

/** Remove a follower: they stop seeing the account. */
export async function removeFollower(subject: string): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  await removeApprovedFollower(c.pdsClient, c.did, subject)
  approvedStore.setList((l) => l?.filter((x) => x.did !== subject))
  /* And out of the Umbrae Followers group, so your Followers posts stop too. */
  await removeFromFollowersGroup([subject]).catch((e) => {
    throw new Error(`Removed, but they’re still in your Umbrae Followers group: ${e instanceof Error ? e.message : String(e)}`)
  })
}

/*
 * Once, for an account made private before v0.9.1: its approved followers
 * are copied into approvals. Only once prism reads them, and with the
 * approval permission.
 */
export async function migrateApprovalsIfDue(): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did || !PRISM_READS_APPROVALS) return
  if (!(await umbraePrivateGranted(c.did, c.pdsClient).catch(() => false))) return
  await migrateToApprovals(c.pdsClient, c.did)
}

/* ---- Someone else's Private account ---- */

/** Whether an account is a Private account (its public declaration); undefined while read. */
export async function isPrivateAccount(did: string): Promise<boolean> {
  return !!(await getPrivateDeclaration(did).catch(() => undefined))
}

/**
 * Where you stand with someone's Private account (Umbrae 0.10.7): see it,
 * wait on your request, ask, or blocked; `following` only when they approved
 * you (not when their rules let you in some other way).
 */
export type PrivateStanding = {access: PrivateAccess; following: boolean}

export async function accessTo(did: string): Promise<PrivateStanding> {
  const c = getCurrentClients()
  if (!c?.did) return {access: 'none', following: false}
  const s = await getPrivateAccessState(c.pdsClient, did)
  return {access: s.state, following: s.following}
}

/** Ask to follow (on) or withdraw the request (off). */
export async function askToFollow(did: string, on: boolean): Promise<PrivateStanding> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  if (!on) {
    await withdrawRequest(c.pdsClient, did)
    return {access: 'none', following: false}
  }
  const s = await requestFollowState(c.pdsClient, did)
  return {access: s.state, following: s.following}
}

/** Stop following a Private account that approved you; `publicFollow`, your public follow of it, goes too. */
export async function unfollowPrivateAccount(did: string, publicFollow?: string): Promise<PrivateStanding> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  const s = await unfollowPrivate(c.pdsClient, did, publicFollow ? {publicFollow} : {})
  return {access: s.state, following: s.following}
}

/** What a Private account call's failure means, in words. */
export function privateErrorText(e: unknown): string {
  if (e instanceof PrivateAccountError) {
    switch (e.reason) {
      case 'NoServingApp':
        return 'No Umbrae service is serving this account yet, so it can’t be made private here.'
      case 'WrongPolicy':
        return 'Your private space is set up for another service. Change it there first.'
      case 'NotPrivate':
        return 'This account isn’t private.'
      case 'BlockedByActor':
        return 'This account has blocked you.'
      case 'BlockedActor':
        return 'You blocked this account.'
      case 'NotAllowed':
        return 'A block between you and this account means you can’t ask to follow it.'
    }
  }
  if (e instanceof Error && /ScopeMissing/.test(e.message)) return MISSING_PERMISSION
  if (e instanceof Error && /MethodNotImplemented|\b501\b/.test(e.message)) return 'Your Umbrae service doesn’t support Private accounts yet. Nothing more was changed; try again once it does.'
  return e instanceof Error && e.message ? e.message : 'Something went wrong.'
}

export const MISSING_PERMISSION = 'This sign-in doesn’t have permission for a Private account yet. Sign in again to give it, then continue.'
