import {createSignal, Show} from 'solid-js'

import {isPossiblyAUrl} from '#/lib/strings/url-helpers'

import {Dialog} from './Dialog'

/*
 * the shared LinkWarning: a link whose text doesn't match where it goes asks
 * before opening, naming the real site. One dialog for the whole app.
 */
const [pending, setPending] = createSignal<{href: string; displayText: string}>()

export function warnBeforeOpening(link: {href: string; displayText: string}) {
  setPending(link)
}

export function LinkWarningDialog() {
  const misleading = () => !!pending() && isPossiblyAUrl(pending()!.displayText)
  const close = () => setPending(undefined)
  return (
    <Show when={pending()}>
      {(l) => (
        <Dialog open onClose={close} title={misleading() ? 'Potentially misleading link' : 'Leaving Bluesky'}>
          <p>This link is taking you to the following website:</p>
          <p class="link-box">{l().href}</p>
          <Show when={misleading()}>
            <p>Make sure this is where you intend to go!</p>
          </Show>
          <div class="dialog-actions">
            <button type="button" class="btn" onClick={close}>
              Go back
            </button>
            <button
              type="button"
              class="btn primary"
              onClick={() => {
                window.open(l().href, '_blank', 'noopener,noreferrer')
                close()
              }}
            >
              Visit site
            </button>
          </div>
        </Dialog>
      )}
    </Show>
  )
}
