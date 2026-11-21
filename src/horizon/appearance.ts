import {appearanceMode, getPrismAppearance, readPrismAnswer} from '#/horizon/appearance/prism'
import {readAppearanceRecord} from '#/horizon/appearance/repo'
import {type Appearance} from '#/horizon/appearance/model'
import {subscribePrismFeatures} from '#/horizon/routing/features'
import {subscribeMembership} from '#/horizon/routing/membership'

import type {Bridge} from './bridge'

/*
 * The account's synced appearance, read the way the shared code decides it: prism's
 * row for a member whose prism serves synced kryphocron appearance, else the
 * public record. the shared device-only choice lives in the shared site
 * storage, which this origin can't read, so it reads as the public record or
 * none. Read-only: nothing is ever written from here.
 */
const RESOLVE_WAIT_MS = 6_000

function waitForMode(did: string): Promise<void> {
  if (appearanceMode(did).mode !== 'unresolved') return Promise.resolve()
  return new Promise((resolve) => {
    const check = () => {
      if (appearanceMode(did).mode !== 'unresolved') finish()
    }
    const unMembership = subscribeMembership(check)
    const unFeatures = subscribePrismFeatures(check)
    const timer = setTimeout(finish, RESOLVE_WAIT_MS)
    function finish() {
      unMembership()
      unFeatures()
      clearTimeout(timer)
      resolve()
    }
  })
}

export async function loadAppearance(bridge: Bridge): Promise<Appearance | null> {
  const {did, prismClient, pdsClient} = bridge.clients
  await waitForMode(did)
  if (appearanceMode(did).mode === 'member') {
    try {
      const answer = readPrismAnswer(await getPrismAppearance(prismClient, did))
      if (answer?.row && answer.value) return answer.value.appearance
    } catch {
      /* Fall through to the public record. */
    }
  }
  const record = await readAppearanceRecord(pdsClient, did)
  return record?.kind === 'record' ? record.appearance : null
}
