import {createResource, createSignal, Show} from 'solid-js'

import {umbraeReadable} from '../horizon/umbrae'
import {showError, showMessage} from '../state/interactions'
import {accessTo, askToFollow, isPrivateAccount, privateErrorText} from '../state/private-account'

/*
 * On someone else's profile: when it's a Private account, a "Private account"
 * tag, and Request to follow (Requested, pressed again, withdraws it). Once
 * they've let you in, just the tag.
 */
export function PrivateAccountRequest(props: {did: string; handle: string}) {
  const [info, {mutate}] = createResource(
    () => (umbraeReadable() ? props.did : undefined),
    async (did) => ((await isPrivateAccount(did)) ? {access: await accessTo(did).catch(() => 'none' as const)} : undefined),
  )
  const [busy, setBusy] = createSignal(false)
  const press = async () => {
    const i = info()
    if (!i || busy()) return
    setBusy(true)
    try {
      const want = i.access !== 'requested'
      const r = await askToFollow(props.did, want)
      mutate({access: r === 'allowed' ? 'allowed' : r})
      showMessage(r === 'requested' ? 'Request sent' : r === 'allowed' ? `You can see @${props.handle}’s posts` : 'Request withdrawn')
    } catch (e) {
      showError(privateErrorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Show when={info()}>
      {(i) => (
        <>
          <span class="pill">Private account</span>
          <Show when={i().access === 'none' || i().access === 'requested'}>
            <button type="button" class="btn follow-btn" aria-pressed={i().access === 'requested'} aria-busy={busy()} onClick={() => void press()}>
              {i().access === 'requested' ? 'Requested' : 'Request to follow'}
            </button>
          </Show>
        </>
      )}
    </Show>
  )
}
