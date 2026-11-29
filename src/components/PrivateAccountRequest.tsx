import {createRoot, createSignal, Show} from 'solid-js'

import {displayName} from '../lib/paths'
import {umbraeReadable} from '../horizon/umbrae'
import {showError, showMessage} from '../state/interactions'
import {accessTo, askToFollow, isPrivateAccount, type PrivateStanding, privateErrorText, unfollowPrivateAccount} from '../state/private-account'
import {noteUmbraeBlockedBy} from '../state/umbrae-blocks'
import type {ProfileDetailed} from '../types'
import {Dialog} from './Dialog'

/*
 * Private accounts, as profiles and hover cards show them: read once per
 * account and shared, so the tag and the button agree. `undefined` while
 * unknown or for an account that isn't Private.
 */
const store = createRoot(() => {
  const [map, setMap] = createSignal(new Map<string, PrivateStanding | null>(), {equals: false})
  return {map, setMap}
})
const loading = new Set<string>()

function privateInfo(did: string): PrivateStanding | undefined {
  if (!umbraeReadable()) return undefined
  const known = store.map().get(did)
  if (known !== undefined) return known ?? undefined
  if (!loading.has(did)) {
    loading.add(did)
    void (async () => ((await isPrivateAccount(did)) ? await accessTo(did).catch((): PrivateStanding => ({access: 'none', following: false})) : null))()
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

const setStanding = (did: string, s: PrivateStanding) => store.setMap((m) => m.set(did, s))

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
 * Following once they've approved you (Umbrae 0.10.7: only an approved
 * follow, not access their rules give some other way). Following, pressed,
 * asks before unfollowing.
 */
export function RequestFollowButton(props: {profile: ProfileDetailed; tabIndex?: number}) {
  const p = () => props.profile
  const following = () => !!privateInfo(p().did)?.following
  const requested = () => privateInfo(p().did)?.access === 'requested'
  const [busy, setBusy] = createSignal(false)
  const [confirming, setConfirming] = createSignal(false)

  const unfollow = async () => {
    setConfirming(false)
    if (busy()) return
    setBusy(true)
    const did = p().did
    try {
      const publicFollow = (p().viewer as {following?: string} | undefined)?.following
      setStanding(did, await unfollowPrivateAccount(did, publicFollow))
      showMessage(`Unfollowed @${p().handle}`)
    } catch (e) {
      showError(privateErrorText(e))
    } finally {
      setBusy(false)
    }
  }

  const press = async () => {
    if (busy()) return
    if (following()) return setConfirming(true)
    setBusy(true)
    const did = p().did
    try {
      const r = await askToFollow(did, !requested())
      setStanding(did, r)
      showMessage(r.access === 'requested' ? 'Request sent' : r.following ? `Following @${p().handle}` : r.access === 'allowed' ? `You can see @${p().handle}’s posts` : 'Request withdrawn')
    } catch (e) {
      showError(privateErrorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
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
      <Dialog
        open={confirming()}
        onClose={() => setConfirming(false)}
        title={`Unfollow @${p().handle}?`}
        description="They’re a Private account. Your replies and likes on their posts will be hidden from their followers, and to follow again you’ll need to ask and be approved again."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setConfirming(false)}>
            Cancel
          </button>
          <button type="button" class="btn danger" onClick={() => void unfollow()}>
            Unfollow
          </button>
        </div>
      </Dialog>
    </>
  )
}
