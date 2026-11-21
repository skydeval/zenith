import {A, useLocation, useNavigate} from '@solidjs/router'
import {createSignal, For, Show} from 'solid-js'

import {useApp} from '../state/api-context'
import {savedFeeds} from '../state/saved-feeds'
import {FeedbackDialog} from './FeedbackDialog'

/*
 * the shared desktop right rail: a search box (not on the search screen
 * itself), your pinned feeds with "More feeds", and the footer: Feedback,
 * Privacy, Terms, Help. Shown beside the column on wide screens only.
 */
export function RightRail() {
  const {api} = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const feeds = savedFeeds(api)
  const [q, setQ] = createSignal('')
  const [feedback, setFeedback] = createSignal(false)
  const pinned = () => feeds().filter((f) => f.pinned)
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
