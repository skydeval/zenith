import {A, useLocation, useNavigate} from '@solidjs/router'
import {createResource, createSignal, For, Show} from 'solid-js'

import {getTrends, trendHref} from '../horizon/trends'
import {useApp} from '../state/api-context'
import {accountPrefs} from '../state/account-prefs'
import {settings} from '../state/settings'
import {savedFeeds} from '../state/saved-feeds'
import {FeedbackDialog} from './FeedbackDialog'

/*
 * the shared desktop right rail: a search box (not on the search screen
 * itself), your pinned feeds with "More feeds", trending topics, and the footer: Feedback,
 * Privacy, Terms, Help. Shown beside the column on wide screens only.
 */
export function RightRail() {
  const {api, bridge} = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const feeds = savedFeeds(api)
  const [q, setQ] = createSignal('')
  const [feedback, setFeedback] = createSignal(false)
  const pinned = () => feeds().filter((f) => f.pinned)
  /* the shared sidebar trending topics, unless turned off in Content and media. */
  const [trends] = createResource(
    () => (settings.trendingDisabled || !accountPrefs() ? undefined : accountPrefs()),
    (prefs) =>
      getTrends(bridge, {
        interests: (prefs.interests?.tags ?? []) as string[],
        contentLanguages: settings.languages.contentLanguages,
        mutedWords: (prefs.moderationPrefs?.mutedWords ?? []) as unknown[],
      }),
  )
  return (
    <aside class="right-rail" aria-label="Sidebar">
      <Show when={!location.pathname.startsWith('/search')}>
        <form
          class="rail-card"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            const text = q().trim()
            if (text) navigate(`/search?q=${encodeURIComponent(text)}`)
          }}
        >
          <label class="sr" for="rail-search">
            Search
          </label>
          <input id="rail-search" class="input" type="search" placeholder="Search" value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        </form>
      </Show>
      <nav class="rail-card" aria-label="Your feeds">
        <ul class="rail-feeds">
          <For each={pinned()}>
            {(f) => (
              <li>
                <A href={f.path} activeClass="active" end>
                  {f.name}
                </A>
              </li>
            )}
          </For>
          <li>
            <A href="/feeds" class="muted">
              More feeds
            </A>
          </li>
        </ul>
      </nav>
      <Show when={!settings.trendingDisabled && !trends.error && trends()?.length}>
        <nav class="rail-card" aria-labelledby="rail-trending">
          <h2 id="rail-trending" class="rail-head">
            Trending
          </h2>
          <ul class="rail-trends">
            <For each={trends()}>
              {(t) => (
                <li>
                  <A href={trendHref(t.link)} aria-label={`Browse topic ${t.displayName}`}>
                    {t.displayName}
                  </A>
                </li>
              )}
            </For>
          </ul>
        </nav>
      </Show>
      <div class="rail-card rail-footer">
        <button type="button" class="linklike" onClick={() => setFeedback(true)}>
          Feedback
        </button>
        <span aria-hidden="true"> ∙ </span>
        <A href="/about/support/privacy-policy">Privacy</A>
        <span aria-hidden="true"> ∙ </span>
        <A href="/about/support/tos">Terms</A>
        <span aria-hidden="true"> ∙ </span>
        <A href="/about/support">Help</A>
      </div>
      <Show when={feedback()}>
        <FeedbackDialog onClose={() => setFeedback(false)} />
      </Show>
    </aside>
  )
}
