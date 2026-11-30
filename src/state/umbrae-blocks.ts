import {createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {handToPrism} from '#/horizon/umbrae/handoff'
import {getHiddenBlocks, hiddenBlock, hiddenUnblock, takeHiddenBlockNotices} from '#/horizon/umbrae/hidden-blocks'
import {blocksSpace} from '#/horizon/umbrae/rules/space'
import {getHiddenRelationships} from '#/horizon/umbrae/actor-profile'
import {hasUmbraeParityScopes} from '#/horizon/umbrae/scopes'
import {loadedOAuthClient} from '../auth'
import {umbraeReadable} from '../horizon/umbrae'

/*
 * Umbrae blocks: a block kept in your Umbrae block space, never written to
 * your public account. The shared `umbrae/hidden-blocks.ts` keeps them; this
 * only tells the views when they change.
 */
const [version, setVersion] = createSignal(0)

/** Signal a load or change that happened elsewhere (the host's first read). */
export const umbraeBlocksChanged = () => setVersion((v) => v + 1)

/** Whether you block `subject` in Umbrae. */
export function umbraeBlocks(subject: string): boolean {
  version()
  return getHiddenBlocks(getCurrentClients()?.did).includes(subject)
}

/*
 * Accounts that block you in Umbrae, as prism tells it
 * (`tools.umbrae.actor.getRelationships`, Umbrae 0.10.8: hidden blocks only;
 * public blocks come from the AppView's viewer fields). Each account is asked
 * once a minute at most; until prism answers, nobody blocks you.
 */
const [blockedBy, setBlockedBy] = createSignal<ReadonlySet<string>>(new Set())
const askedAt = new Map<string, number>()
const ASK_AGAIN_MS = 60_000

/* Accounts asked about in the same moment go in one batch (the shared call sends 25 at a time). */
let waiting = new Set<string>()
let flushing = false

function askRelationship(subject: string) {
  const c = getCurrentClients()
  if (!c?.did || subject === c.did || !umbraeReadable()) return
  const at = askedAt.get(subject)
  if (at !== undefined && Date.now() - at < ASK_AGAIN_MS) return
  askedAt.set(subject, Date.now())
  waiting.add(subject)
  if (flushing) return
  flushing = true
  queueMicrotask(() => {
    const batch = [...waiting]
    waiting = new Set()
    flushing = false
    void getHiddenRelationships(c.pdsClient, batch).then(
      (out) => noteUmbraeBlockedBy(batch, batch.filter((d) => out.get(d)?.blockedBy)),
      () => undefined,
    )
  })
}

/** Whether `subject` blocks you in Umbrae. */
export function umbraeBlocksYou(subject: string): boolean {
  askRelationship(subject)
  return blockedBy().has(subject)
}

/** Record prism's answer for `subjects`: which of them block you. */
export function noteUmbraeBlockedBy(subjects: string[], blocking: string[]) {
  const next = new Set(blockedBy())
  for (const s of subjects) next.delete(s)
  for (const s of blocking) next.add(s)
  setBlockedBy(next)
}

/*
 * Whether this sign-in carries the permission Umbrae blocks need (v0.10.6).
 * A sign-in from before it was asked for doesn't, until the user agrees again.
 * Read from the stored sign-in, once per account.
 */
const [granted, setGranted] = createSignal<Record<string, boolean>>({})
const reading = new Set<string>()

export function umbraeBlockGranted(): boolean | undefined {
  const did = getCurrentClients()?.did
  if (!did) return undefined
  const known = granted()[did]
  if (known !== undefined || reading.has(did)) return known
  reading.add(did)
  void loadedOAuthClient()
    .restore(did, false)
    .then((s) => s.getTokenInfo(false))
    .then((info) => hasUmbraeParityScopes(info.scope))
    .catch(() => false)
    .then((ok) => setGranted((g) => ({...g, [did]: ok})))
    .finally(() => reading.delete(did))
  return undefined
}

/** Block or unblock in Umbrae. Throws with the server's reason when it can't. */
export async function setUmbraeBlock(subject: string, on: boolean): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  try {
    if (on) {
      await hiddenBlock(c.pdsClient, subject)
      /* prism enforces it from the block space, handed over at start once there's a block; the first one hands it over now. */
      const space = blocksSpace(c.did)
      if (space.ok) handToPrism(c.pdsClient, space.value.toString())
    } else await hiddenUnblock(c.pdsClient, subject)
  } catch (e) {
    const why = e instanceof Error && e.message ? e.message : String(e)
    throw new Error(`${on ? 'The block couldn’t be saved' : 'The block couldn’t be removed'}: ${why}`)
  } finally {
    umbraeBlocksChanged()
  }
  void tellBlockNotices()
}

/*
 * A community's app gets your Umbrae blocks once you're a member and have
 * any, so they apply there too. The first time a community gets them, say
 * so, once.
 */
export async function tellBlockNotices(): Promise<void> {
  const c = getCurrentClients()
  if (!c) return
  const shared = takeHiddenBlockNotices(c.did)
  if (!shared.length) return
  const {communityId, myCommunities, refreshMyCommunities} = await import('./umbrae-communities')
  if (!myCommunities()) await refreshMyCommunities().catch(() => {})
  const names = [
    ...new Set(shared.map((ref) => myCommunities()?.find((m) => communityId(m.community) === communityId(ref))?.name ?? 'A community')),
  ]
  const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const {showMessage} = await import('./interactions')
  showMessage(`${who} now ${names.length === 1 ? 'has' : 'have'} your Umbrae blocks, so they apply there too.`)
}
