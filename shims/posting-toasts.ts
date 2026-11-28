/*
 * A stand-in for `#/horizon/posting-as/toasts`, for the shared modules: the
 * original toasts are React, so Zenith shows the same words in its message area.
 * The front-failed message has no button here; posting again from the
 * composer updates the front.
 */
import {showMessage} from '../src/state/interactions'

export function showFrontFailedToast(_retry: () => void) {
  showMessage('Posted. The front couldn’t be updated.')
}

/** "Posted as @other": the composer's success message when the post went from another account. */
export function postedAsText(handle: string): string {
  return `Posted as @${handle}`
}
