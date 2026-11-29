import {createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {handToPrism} from '#/horizon/umbrae/handoff'
import {getHiddenBlocks, hiddenBlock, HiddenBlockWriteError, hiddenUnblock} from '#/horizon/umbrae/hidden-blocks'
import {blocksSpace} from '#/horizon/umbrae/rules/space'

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

/** Block or unblock in Umbrae. Throws with words to show when the block can't be written. */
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
    if (e instanceof HiddenBlockWriteError) throw e
    throw new Error(on ? 'The block couldn’t be saved. Try again.' : 'The block couldn’t be removed. Try again.')
  } finally {
    umbraeBlocksChanged()
  }
}
