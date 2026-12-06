import {createRoot, createSignal} from 'solid-js'

import {cairnUrl} from '#/horizon/cairn/primary-labeler'
import {getTeamPermissions, type TeamLabeler} from '../horizon/moderate'

/*
 * The labelers the signed-in account moderates for, from the moderation
 * service's own roster: read when the shell starts and every ten minutes. An
 * empty list (everyone not on a team, or any failure) shows no Moderate.
 */
const state = createRoot(() => {
  const [team, setTeam] = createSignal<TeamLabeler[]>([])
  /* Whether the moderation service says this account holds its reveal role anywhere (Reveal (Cairn-Mod)). */
  const [reveal, setReveal] = createSignal(false)
  return {team, setTeam, reveal, setReveal}
})

/** The labelers this account may moderate for ([] for almost everyone). */
export const teamLabelers = state.team
export const canModerate = () => state.team().length > 0
/** Reveal (Cairn-Mod): the account holds the moderation service's reveal role. */
export const canReveal = state.reveal

/*
 * The reveal role last confirmed for an account, kept on this device so the
 * switch applies from the first read after a reload; the service's answer
 * then confirms or clears it. A stale one does no harm: the service checks the
 * role itself on every reveal read, and a refused read falls back to the
 * usual thread.
 */
const roleKey = (did: string) => `zenith:reveal-role:${did}`
function cachedRole(did: string): boolean {
  try {
    return localStorage.getItem(roleKey(did)) === '1'
  } catch {
    return false
  }
}
function keepRole(did: string, held: boolean) {
  try {
    if (held) localStorage.setItem(roleKey(did), '1')
    else localStorage.removeItem(roleKey(did))
  } catch {
    /* This visit only. */
  }
}

type Clients = {did: string; pdsClient: Parameters<typeof getTeamPermissions>[0]}
let clients: (() => Clients | undefined) | undefined
let forDid: string | undefined
let waits = 0
export async function refreshTeam(): Promise<void> {
  if (!cairnUrl()) return void (state.setTeam([]), state.setReveal(false))
  const c = clients?.()
  /* The sign-in may still be restoring as the shell starts: asked again shortly. */
  if (!c?.did) {
    if (clients && waits++ < 120) setTimeout(() => void refreshTeam(), 250)
    return void state.setTeam([])
  }
  waits = 0
  const did = c.did
  if (forDid !== did) state.setReveal(cachedRole(did))
  forDid = did
  try {
    const answer = await getTeamPermissions(c.pdsClient)
    if (forDid !== did) return
    state.setTeam((answer.labelers ?? []).filter((l) => l.member !== false && (l.actions?.length ?? 0) > 0))
    state.setReveal(answer.reveal === true)
    keepRole(did, answer.reveal === true)
  } catch {
    /* A failed read leaves the role as last known (the service still checks it); the team list empties. */
    if (forDid === did) state.setTeam([])
  }
}

/** Start reading the team for the signed-in account (the bridge's own clients: the account's PDS mints the service token). */
export function startTeamWatch(read: () => Clients | undefined): () => void {
  clients = read
  void refreshTeam()
  const timer = setInterval(() => void refreshTeam(), 600_000)
  return () => {
    clearInterval(timer)
    clients = undefined
    forDid = undefined
    state.setTeam([])
    state.setReveal(false)
  }
}
