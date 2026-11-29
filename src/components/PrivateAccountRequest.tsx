import {createRoot, createSignal, Show} from 'solid-js'

import type {PrivateAccess} from '#/horizon/umbrae/private-account'
import {displayName} from '../lib/paths'
import {umbraeReadable} from '../horizon/umbrae'
import {showError, showMessage} from '../state/interactions'
import {accessTo, askToFollow, isPrivateAccount, privateErrorText} from '../state/private-account'
import {noteUmbraeBlockedBy} from '../state/umbrae-blocks'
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
      .then((v) => {
        /* They block you in Umbrae: the profile shows it as a block, with no follow button. */
        if (v?.access === 'blocked') noteUmbraeBlockedBy([did], [did])
        store.setMap((m) => m.set(did, v))
      })
      .finally(() => loading.delete(did))
  }
  return undefined
}

const setAccess = (did: string, access: PrivateAccess) => store.setMap((m) => m.set(did, {access}))

/** Whether this is someone else's Private account, so its follow button is the request one. */
export function isOthersPrivateAccount(did: string): boolean {
  const a = privateInfo(did)?.access
  return !!a && a !== 'owner' && a !== 'blocked'
}

/** "Private account" beside the buttons on someone else's Private account. */
export function PrivateAccountTag(props: {did: string}) {
  return (
    <Show when={isOthersPrivateAccount(props.did)}>
      <span class="pill">Private account</span>
    </Show>
  )
}

/*
 * A Private account's follow button, in Follow's place and look:
 * Request to follow, then Requested (pressed again, it withdraws), and
 * Following once they've approved you.
 */
export function RequestFollowButton(props: {profile: ProfileDetailed; tabIndex?: number}) {
  const p = () => props.profile
  const access = () => privateInfo(p().did)?.access ?? 'none'
  const following = () => access() === 'allowed'
  const requested = () => access() === 'requested'
  const [busy, setBusy] = createSignal(false)
  const press = async () => {
    if (busy()) return
    setBusy(true)
    const did = p().did
    try {
      if (following()) {
        await askToFollow(did, false)
        const now = await accessTo(did).catch(() => 'allowed' as const)
        setAccess(did, now)
        showMessage(now === 'allowed' ? `You still follow @${p().handle}: unfollowing a Private account isn’t available yet` : `Unfollowed @${p().handle}`)
        return
      }
      const r = await askToFollow(did, !requested())
      setAccess(did, r)
      showMessage(r === 'requested' ? 'Request sent' : r === 'allowed' ? `Following @${p().handle}` : 'Request withdrawn')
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
      classList={{primary: !following() && !requested()}}
      aria-busy={busy()}
      onClick={() => void press()}
    >
      {/* As with Follow, its words carry the state; past the first press, it says what a press does. */}
      {following() ? 'Following' : requested() ? 'Requested' : 'Request to follow'}
      <span class="sr">
        {' '}
        {displayName(p())}
        {following() ? ', press to unfollow' : requested() ? ', press to withdraw the request' : ''}
      </span>
    </button>
  )
}
