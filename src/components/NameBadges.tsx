import {Show} from 'solid-js'

import {accountPrefs} from '../state/account-prefs'
import {shownBadges} from '../state/badges'
import {HorizonBadges} from './HorizonBadges'

/*
 * The badges after a name: the verification check (a
 * verified account, or a trusted verifier) unless you hide badges in
 * Verification settings; Horizon's badges from prism, where its default
 * badge stands in for the check; and the automation badge for an account
 * with the bot self-label. `interactive`: Horizon's badges open what they
 * mean and who gave them (where the name isn't itself a link).
 */
type Badged = {
  did: string
  handle: string
  displayName?: string
  labels?: Array<{val: string; src?: string}>
  verification?: {verifiedStatus?: string; trustedVerifierStatus?: string}
}

export function NameBadges(props: {profile: Badged; interactive?: boolean}) {
  const verifier = () => props.profile.verification?.trustedVerifierStatus === 'valid'
  const verified = () => verifier() || props.profile.verification?.verifiedStatus === 'valid'
  const hidden = () => !!accountPrefs()?.verificationPrefs?.hideBadges
  const horizon = () => shownBadges(props.profile.did)
  const horizonDefault = () => horizon().some((b) => b.badge.isDefault)
  const bot = () => !!props.profile.labels?.some((l) => l.val === 'bot' && (!l.src || l.src === props.profile.did))
  return (
    <>
      <Show when={verified() && !hidden() && !horizonDefault()}>
        <span class="badge-verified" classList={{verifier: verifier()}} title={verifier() ? 'Trusted verifier' : 'Verified'}>
          <span aria-hidden="true">✓</span>
          <span class="sr">{verifier() ? ', trusted verifier' : ', verified'}</span>
        </span>
      </Show>
      <HorizonBadges badges={horizon()} profile={props.profile} interactive={props.interactive} />
      <Show when={bot()}>
        <span class="badge-bot" title="Automated account">
          <span aria-hidden="true">🤖</span>
          <span class="sr">, automated account</span>
        </span>
      </Show>
    </>
  )
}
