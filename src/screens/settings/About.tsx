import {createSignal, For, Show} from 'solid-js'

import {validatePublicAppview} from '#/horizon/routing/appview-validation'
import {readPublicAppviewChoice, writePublicAppviewChoice} from '#/horizon/routing/public-appview'
import {CONTACT_EMAIL, type Part, POLICIES_UPDATED, PRIVACY_SECTIONS, type Section, TERMS_SECTIONS} from '#/horizon/support/content'

import {Choice, Group, LinkRows, SettingsPage} from '../../components/settings'
import {announceDeck} from '../../state/deck'

/*
 * About: the terms and privacy policy (Zenith's own text), and the
 * version. Patch notes aren't shown here. Also the AppView switcher:
 * Bluesky's public AppView or a custom one.
 */
declare const __ZENITH_BUILD__: string | undefined

const VERSION = typeof __ZENITH_BUILD__ === 'string' ? __ZENITH_BUILD__ : 'dev'

export function AboutSettings() {
  const [copied, setCopied] = createSignal(false)
  return (
    <SettingsPage title="About">
      <LinkRows
        label="About"
        rows={[
          {href: '/about/support/tos', label: 'Terms of Service'},
          {href: '/about/support/privacy-policy', label: 'Privacy Policy'},
        ]}
      />
      <Group title="Version">
        <p>Zenith Social {VERSION}</p>
        <button
          type="button"
          class="btn"
          onClick={() => {
            void navigator.clipboard?.writeText(`Zenith Social ${VERSION}; ${navigator.userAgent}`).then(
              () => {
                setCopied(true)
                announceDeck('Version copied')
              },
              () => announceDeck('Couldn’t copy the version'),
            )
          }}
        >
          {copied() ? 'Copied' : 'Copy version'}
        </button>
      </Group>
    </SettingsPage>
  )
}

function Parts(props: {parts: Part[]}) {
  return (
    <For each={props.parts}>
      {(p) =>
        typeof p === 'string' ? (
          p
        ) : (
          <a href={p.to} target={p.to.startsWith('mailto:') ? undefined : '_blank'} rel="noopener noreferrer">
            {p.text}
            <Show when={!p.to.startsWith('mailto:')}>
              <span class="sr"> (opens in a new tab)</span>
            </Show>
          </a>
        )
      }
    </For>
  )
}

function Policy(props: {title: string; sections: Section[]}) {
  return (
    <SettingsPage title={props.title} back={{href: '/settings/about', label: 'About'}}>
      <article class="policy">
        <p class="muted">Last updated {POLICIES_UPDATED}</p>
        <For each={props.sections}>
          {(s) => (
            <section>
              <Show when={s.heading}>
                <h2>{s.heading}</h2>
              </Show>
              <For each={s.paragraphs}>
                {(para) => (
                  <p>
                    <Parts parts={para} />
                  </p>
                )}
              </For>
            </section>
          )}
        </For>
      </article>
    </SettingsPage>
  )
}

/** Help and support; the Feedback section joins when the feedback form does. */
export function Support() {
  return (
    <SettingsPage title="Support">
      <Group title="Contact">
        <p>
          Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </Group>
      <Group title="Account, sign-in or moderation problems">
        <p>
          Your account lives on its own server (your PDS), which handles sign-in, passwords and account moderation. For accounts on bsky.social, see{' '}
          <a href="https://bsky.social/about/support" target="_blank" rel="noopener noreferrer">
            Bluesky’s help
            <span class="sr"> (opens in a new tab)</span>
          </a>
          .
        </p>
      </Group>
      <Group title="Policies">
        <LinkRows
          label="Policies"
          rows={[
            {href: '/about/support/privacy-policy', label: 'Privacy policy'},
            {href: '/about/support/tos', label: 'Terms of use'},
          ]}
        />
      </Group>
    </SettingsPage>
  )
}

export const PrivacyPolicy = () => <Policy title="Privacy Policy" sections={PRIVACY_SECTIONS} />
export const TermsOfService = () => <Policy title="Terms of Service" sections={TERMS_SECTIONS} />

/* ---------- AppViews ---------- */

const REASONS: Record<string, string> = {
  empty: 'Enter the address of an AppView.',
  invalid: 'That doesn’t look like a web address.',
  prism: 'That AppView is already connected.',
  pds: 'This is a PDS, not an AppView.',
  'not-found': 'Couldn’t find an AppView at this address. Check the address and try again.',
}

export function AppViewSettings() {
  const saved = readPublicAppviewChoice()
  const [mode, setMode] = createSignal<'bluesky' | 'custom'>(saved ? 'custom' : 'bluesky')
  const [address, setAddress] = createSignal(saved?.url ?? '')
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const save = async (e: Event) => {
    e.preventDefault()
    setError(undefined)
    if (mode() === 'bluesky') {
      if (!saved) return
      writePublicAppviewChoice(undefined)
      location.reload()
      return
    }
    setBusy(true)
    try {
      const res = await validatePublicAppview(address())
      if (!res.ok) {
        setError(REASONS[res.reason] ?? REASONS['not-found'])
        return
      }
      writePublicAppviewChoice(res.choice)
      location.reload()
    } finally {
      setBusy(false)
    }
  }
  return (
    <SettingsPage title="AppViews" back={{href: '/settings/zenith-social', label: 'Zenith Social'}}>
      <form class="settings-group appview-form" onSubmit={save}>
        <Choice
          legend="Public AppView"
          name="appview-mode"
          value={mode()}
          options={[
            {value: 'bluesky', label: 'Bluesky'},
            {value: 'custom', label: 'Custom'},
          ]}
          onChange={setMode}
        />
        <Show when={mode() === 'custom'}>
          <label for="appview-address" class="field-label">
            AppView address
          </label>
          <input
            id="appview-address"
            class="input"
            type="url"
            inputmode="url"
            placeholder="https://appview.example.com"
            value={address()}
            aria-invalid={!!error()}
            aria-describedby={error() ? 'appview-error' : undefined}
            onInput={(e) => setAddress(e.currentTarget.value)}
          />
        </Show>
        <Show when={error()}>
          <p id="appview-error" class="setting-error-inline" role="alert">
            {error()}
          </p>
        </Show>
        <p class="muted setting-desc">The public AppView provides posts, feeds, profiles, search and notifications. Changing it reloads the app.</p>
        <div class="form-actions">
          <button type="submit" class="btn primary" disabled={busy()} aria-busy={busy()}>
            {busy() ? 'Checking…' : 'Save'}
          </button>
        </div>
      </form>
    </SettingsPage>
  )
}
