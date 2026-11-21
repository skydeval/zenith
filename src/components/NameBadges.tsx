import {Show} from 'solid-js'

import {accountPrefs} from '../state/account-prefs'

/*
 * The badges after a name: the verification check (a
 * verified account, or a trusted verifier) unless you hide badges in
 * Verification settings, and the automation badge for an account with the
 * bot self-label.
 */
type Badged = {
  did: string
  labels?: Array<{val: string; src?: string}>
  verification?: {verifiedStatus?: string; trustedVerifierStatus?: string}
}

export function NameBadges(props: {profile: Badged}) {
  const verifier = () => props.profile.verification?.trustedVerifierStatus === 'valid'
  const verified = () => verifier() || props.profile.verification?.verifiedStatus === 'valid'
  const hidden = () => !!accountPrefs()?.verificationPrefs?.hideBadges
  const bot = () => !!props.profile.labels?.some((l) => l.val === 'bot' && (!l.src || l.src === props.profile.did))
  return (
    <>
      <Show when={verified() && !hidden()}>
        <span class="badge-verified" classList={{verifier: verifier()}} title={verifier() ? 'Trusted verifier' : 'Verified'}>
          <span aria-hidden="true">✓</span>
          <span class="sr">{verifier() ? ', trusted verifier' : ', verified'}</span>
        </span>
      </Show>
      <Show when={bot()}>
        <span class="badge-bot" title="Automated account">
          <span aria-hidden="true">🤖</span>
          <span class="sr">, automated account</span>
        </span>
      </Show>
    </>
  )
}
