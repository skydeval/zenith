import {createRoot, createSignal} from 'solid-js'

import {getCurrentDid} from '#/horizon/routing/current-clients'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'
import {isPrivateMember, subscribeMembership} from '#/horizon/routing/membership'
import {PRISM_URL} from '#/horizon/routing/prism'

import config from '../../zenith.config'
import {settings} from './settings'

/*
 * Whether the music player is shown. prism says who may use it: an account's
 * feature list carries `amp`, and its public features answer for signed-out
 * visitors. Until prism has answered, members get it and others don't.
 */

const STORE_KEY = 'zenith-public-features'
const RECHECK_MS = 5 * 60_000

function stored(): string[] | undefined {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')
    return Array.isArray(v) ? v.filter((f): f is string => typeof f === 'string') : undefined
  } catch {
    return undefined
  }
}

const state = createRoot(() => {
  const [publicFeatures, setPublicFeatures] = createSignal<string[] | undefined>(stored())
  const [tick, setTick] = createSignal(0)
  subscribePrismFeatures(() => setTick((t) => t + 1))
  subscribeMembership(() => setTick((t) => t + 1))
  return {publicFeatures, setPublicFeatures, tick}
})

export type AmpSetting = 'prism' | 'on' | 'off'

/**
 * The decision itself: `listed` is whether the signed-in account's features
 * carry `amp`, `member` whether it's a member.
 */
export function decideAmp(
  setting: AmpSetting,
  publicFeatures: string[] | undefined,
  signedIn: boolean,
  listed: boolean,
  member: boolean,
): boolean {
  if (setting === 'on') return true
  if (setting === 'off') return false
  if (signedIn && listed) return true
  if (!publicFeatures) return signedIn && member
  return !signedIn && publicFeatures.includes('amp')
}

/** Whether this visitor is offered it at all. */
export function ampOffered(): boolean {
  state.tick()
  const did = getCurrentDid()
  return decideAmp(config.amp, state.publicFeatures(), !!did, !!did && servesFeature('amp', did), isPrivateMember(did))
}

/** Whether it's shown: offered, and not turned off in Settings › Zenith. */
export function ampAllowed(): boolean {
  return ampOffered() && settings.playerOn
}

async function loadPublicFeatures() {
  try {
    const res = await fetch(`${PRISM_URL}/xrpc/app.nearhorizon.server.getPublicFeatures`, {signal: AbortSignal.timeout(10_000)})
    if (!res.ok) return
    const body = (await res.json()) as {features?: unknown}
    if (!Array.isArray(body.features)) return
    const features = body.features.filter((f): f is string => typeof f === 'string')
    state.setPublicFeatures(features)
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(features))
    } catch {
      /* Kept for this visit only. */
    }
  } catch {
    /* Keep the last answer. */
  }
}

/** Ask prism now and every few minutes. Returns the stop function. */
export function startAmpAccess(): () => void {
  if (config.amp !== 'prism') return () => {}
  void loadPublicFeatures()
  const timer = setInterval(() => void loadPublicFeatures(), RECHECK_MS)
  return () => clearInterval(timer)
}
