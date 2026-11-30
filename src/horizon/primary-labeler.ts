import {Client as LexClient} from '@atproto/lex'

import {cairnUrl, checkCairnPrimaryLabeler, subscribeCairnPrimaryLabeler} from '#/horizon/cairn/primary-labeler'
import {configureGlobalAppLabelers} from '#/state/session/additional-moderation-authorities'

/*
 * The operator's primary moderation labeler: always applied, for every
 * account and signed out, and never a subscription (so there's nothing to
 * unsubscribe from; its labels can still be set to hide, warn or show).
 * Checked at start, every few minutes, and when the tab comes back; when it
 * changes, the app's labelers are rebuilt and `onChange` reads again under
 * them. Does nothing when the build has no moderation service address.
 */

/** How often the primary is checked again while the app is open. */
const RECHECK_MS = 5 * 60_000

export function startPrimaryLabelerSync(onChange: () => void): () => void {
  if (!cairnUrl()) return () => {}
  const check = () => void checkCairnPrimaryLabeler().catch(() => {})
  const unsubscribe = subscribeCairnPrimaryLabeler(() => {
    configureGlobalAppLabelers([...LexClient.appLabelers])
    onChange()
  })
  const onVisible = () => {
    if (document.visibilityState === 'visible') check()
  }
  check()
  const timer = setInterval(check, RECHECK_MS)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    unsubscribe()
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
