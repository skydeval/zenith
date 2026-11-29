import {createRoot, createSignal, Show} from 'solid-js'

import {displayName} from '../lib/paths'
import {umbraeReadable} from '../horizon/umbrae'
import {showError, showMessage} from '../state/interactions'
import {accessTo, askToFollow, isPrivateAccount, privateErrorText} from '../state/private-account'
import type {PrivateAccess} from '#/horizon/umbrae/private-account'
import type {ProfileDetailed} from '../types'

/*
 * Private accounts, as profiles and hover cards show them: read once per
 * account and shared, so the tag and the button agree. `undefined` while
 * unknown or for an account that isn't Private.
 */
const store = createRoot(() => {
  const [map, setMap] = createSignal(new Map<string, {access: PrivateAccess} | null>(), {equals: false})
  return {map, setMap}
})
const loading = new Set<string>()

function privateInfo(did: string): {access: PrivateAccess} | undefined {
  if (!umbraeReadable()) return undefined
  const known = store.map().get(did)
  if (known !== undefined) return known ?? undefined
  if (!loading.has(did)) {
    loading.add(did)
    void (async () => ((await isPrivateAccount(did)) ? {access: await accessTo(did).catch(() => 'none' as const)} : null))()
      .catch(() => null)
      .then((v) => store.setMap((m) => m.set(did, v)))
      .finally(() => loading.delete(did))
  }
  return undefined
}

/** Whether Request to follow takes Follow's place for this account. */
export function asksToFollow(did: string): boolean {
  const a = privateInfo(did)?.access
  return a === 'none' || a === 'requested'
}

/** "Private account" beside the buttons on someone else's Private account. */
export function PrivateAccountTag(props: {did: string}) {
  return (
    <Show when={privateInfo(props.did)}>
      <span class="pill">Private account</span>
    </Show>
  )
}

/*
 * Request to follow, in Follow's place and look: Requested once sent, and
 * pressed again it withdraws. Once they've let you in, Follow comes back.
 */
export function RequestFollowButton(props: {profile: ProfileDetailed; tabIndex?: number}) {
  const p = () => props.profile
  const requested = () => privateInfo(p().did)?.access === 'requested'
  const [busy, setBusy] = createSignal(false)
  const press = async () => {
    if (busy()) return
    setBusy(true)
    try {
      const r = await askToFollow(p().did, !requested())
      store.setMap((m) => m.set(p().did, {access: r}))
      showMessage(r === 'requested' ? 'Request sent' : r === 'allowed' ? `You can see @${p().handle}’s posts` : 'Request withdrawn')
    } catch (e) {
      showError(privateErrorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      type="button"
      class="btn follow-btn"
      tabIndex={props.tabIndex}
      classList={{primary: !requested()}}
      aria-busy={busy()}
      onClick={() => void press()}
    >
      {/* As with Follow, its words carry the state; requested, it says what a press does. */}
      {requested() ? 'Requested' : 'Request to follow'}
      <span class="sr">
        {' '}
        {displayName(p())}
        {requested() ? ', press to withdraw the request' : ''}
      </span>
    </button>
  )
}
