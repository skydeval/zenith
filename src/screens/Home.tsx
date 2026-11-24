import {A} from '@solidjs/router'
import {createMemo, createResource, createUniqueId, onMount, Show} from 'solid-js'

import {FeedList} from '../components/FeedList'
import {focusAfter} from '../lib/focus'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {setSettings, settings} from '../state/settings'
import {homeFeed} from '../state/home'
import {setScreenTitle} from '../state/titles'

/*
 * A new account's first steps, as the shared onboarding covers them: a
 * profile, interests, people to follow and feeds. Shown on Home while the
 * account follows no one and hasn't posted, until dismissed.
 */
export function Welcome() {
  const {api} = useApp()
  const [me] = createResource(() => api.profile(api.did))
  const fresh = () => {
    const p = me.error ? undefined : me()
    return !!p && !settings.welcomeDismissed && (p.followsCount ?? 0) === 0 && (p.postsCount ?? 0) === 0
  }
  const titleId = createUniqueId()
  return (
    <Show when={fresh()}>
      <aside class="welcome" aria-labelledby={titleId}>
        <h3 id={titleId}>Welcome to Horizon</h3>
        <p class="muted">A few things to get you started:</p>
        <ul>
          <li>
            <A href={profilePath(me()!.handle)}>Set up your profile</A> – a name, a picture and a few words.
          </li>
          <li>
            <A href="/settings/interests">Choose your interests</A> to shape what you see.
          </li>
          <li>
            <A href="/search">Find people to follow</A>.
          </li>
          <li>
            <A href="/feeds">Pick some feeds</A>.
          </li>
        </ul>
        <button
          type="button"
          class="btn"
          onClick={(e) => {
            /* The box goes: focus moves to its column's title rather than the top of the page. */
            const col = e.currentTarget.closest('[data-box-id]')
            setSettings('welcomeDismissed', true)
            focusAfter([() => col?.querySelector('.col-title'), '#main'])
          }}
        >
          Dismiss
        </button>
      </aside>
    </Show>
  )
}

export function Home() {
  const {bridge} = useApp()
  /* Swaps to the merged feed when kryphocron membership is confirmed. */
  const feed = createMemo(() => homeFeed(bridge))
  onMount(() => {
    setScreenTitle('Following')
  })
  return (
    <section aria-label="Following">
      <Welcome />
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label="Following feed" empty="Follow some accounts to fill your feed." />}
      </Show>
    </section>
  )
}
