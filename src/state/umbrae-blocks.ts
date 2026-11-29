import {createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {handToPrism} from '#/horizon/umbrae/handoff'
import {getHiddenBlocks, hiddenBlock, hiddenUnblock} from '#/horizon/umbrae/hidden-blocks'
import {blocksSpace} from '#/horizon/umbrae/rules/space'
import {hasUmbraeParityScopes} from '#/horizon/umbrae/scopes'
import {loadedOAuthClient} from '../auth'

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
}
