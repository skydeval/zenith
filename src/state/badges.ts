import {createRoot, createSignal, type Accessor, type Setter} from 'solid-js'

import {fetchBadgeCatalog, heldBadgesLoader} from '#/horizon/verification/api'
import {type Badge, badgesToShow, type HeldBadge, type ShownBadge} from '#/horizon/verification/badges'

import {accountPrefs} from './account-prefs'

/*
 * Horizon's verification badges, from prism by DID (the AppView knows
 * nothing of them), as the shared verification/hooks.ts reads them:
 *
 * - The catalogue is kept on this device, so badges draw at once on the
 *   next visit, and read again each hour.
 * - Which badges an account holds goes through the shared loader, which
 *   batches every name drawn in a moment into one call and keeps answers a
 *   minute. Each account's answer is its own signal, so a badge arriving
 *   redraws only that account's names.
 */
const CATALOG_KEY = 'horizon-solid:badge-catalog'
const CATALOG_EVERY = 60 * 60_000
const HELD_EVERY = 60_000

function keptCatalog(): Badge[] | undefined {
  try {
    const raw = localStorage.getItem(CATALOG_KEY)
    return raw ? (JSON.parse(raw) as Badge[]) : undefined
  } catch {
    return undefined
  }
}

const catalogState = createRoot(() => createSignal<Badge[] | undefined>(keptCatalog()))
export const badgeCatalog = catalogState[0]
let catalogReadAt = 0

function readCatalog() {
  catalogReadAt = Date.now()
  fetchBadgeCatalog().then(
    (list) => {
      catalogState[1](list)
      try {
        localStorage.setItem(CATALOG_KEY, JSON.stringify(list))
      } catch {}
    },
    () => {},
  )
}

type Held = {get: Accessor<HeldBadge[] | undefined>; set: Setter<HeldBadge[] | undefined>; askedAt: number}
const held = new Map<string, Held>()

function heldFor(did: string): HeldBadge[] | undefined {
  if (Date.now() - catalogReadAt > CATALOG_EVERY) readCatalog()
  let h = held.get(did)
  if (!h) {
    const [get, set] = createRoot(() => createSignal<HeldBadge[] | undefined>(heldBadgesLoader.peek(did)))
    h = {get, set, askedAt: 0}
    held.set(did, h)
  }
  if (Date.now() - h.askedAt > HELD_EVERY) {
    h.askedAt = Date.now()
    const mine = h
    void heldBadgesLoader.load(did).then((list) => {
      const was = mine.get()
      if (was && JSON.stringify(was) === JSON.stringify(list)) return
      mine.set(list)
    })
  }
  return h.get()
}

/** The badges to draw after `did`'s name, in the catalogue's order; none when you hide verification badges. */
export function shownBadges(did: string | undefined): ShownBadge[] {
  if (!did || accountPrefs()?.verificationPrefs?.hideBadges) return []
  return badgesToShow(heldFor(did), badgeCatalog())
}
