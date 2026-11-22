import {overwriteSavedFeeds} from '@bsky/sdk'
import {createMemo, createSignal, createUniqueId, For, Show} from 'solid-js'

import {Group, PrefsStatus, SettingsPage} from '../../components/settings'
import {useApp} from '../../state/api-context'
import {accountPrefs, accountPrefsError, changeAccountPrefs} from '../../state/account-prefs'
import {type ResolvedFeed, savedFeeds} from '../../state/saved-feeds'
import {editSaved} from '../../lib/settings-edits'
import type {SavedFeed} from '../../types'
import {app} from '../../lexicons'
import {FeedResults} from '../Search'

/*
 * Saved feeds: pinned feeds (the tabs, in order) can be moved
 * and unpinned; other saved feeds can be pinned or removed. Every change
 * saves to the account at once and the tabs follow.
 */

type Found = Parameters<typeof FeedResults>[0]['load'] extends () => Promise<infer T> ? T : never

export function SavedFeedsSettings() {
  const {api, bridge} = useApp()
  const av = bridge.clients.appviewClient
  const searchId = createUniqueId()
  const [draft, setDraft] = createSignal('')
  const [query, setQuery] = createSignal('')
  const resolved = savedFeeds(api)
  const raw = () => (accountPrefs()?.savedFeeds ?? []) as SavedFeed[]
  const byId = createMemo(() => new Map(resolved().map((f) => [f.id, f])))
  const pinned = () => raw().filter((s) => s.pinned)
  const unpinned = () => raw().filter((s) => !s.pinned)

  const apply = (id: string, op: Parameters<typeof editSaved>[2]) => {
    const next = editSaved(raw(), id, op)
    if (next === raw()) return
    void changeAccountPrefs(
      (p) => ({...p, savedFeeds: next as never}),
      (pds) => pds.call(overwriteSavedFeeds, next as never),
    ).catch(() => {})
  }

  const Row = (props: {s: SavedFeed; index: number; count: number}) => {
    const f = (): ResolvedFeed | undefined => byId().get(props.s.id)
    const name = () => f()?.name ?? (props.s.type === 'timeline' ? 'Following' : 'Feed not found')
    return (
      <li class="saved-feed">
        <Show when={f()?.avatar} fallback={<span class="saved-feed-pic" aria-hidden="true" />}>
          <img class="saved-feed-pic" src={f()!.avatar} alt="" />
        </Show>
        <span class="saved-feed-text">
          <b>{name()}</b>
          <Show when={f()?.detail}>
            <span class="muted">{f()!.detail}</span>
          </Show>
        </span>
        <span class="saved-feed-actions">
          <Show
            when={props.s.pinned}
            fallback={
              <>
                <button type="button" class="btn" onClick={() => apply(props.s.id, 'pin')} aria-label={`Pin ${name()}`}>
                  Pin
                </button>
                <Show when={props.s.type !== 'timeline'}>
                  <button type="button" class="btn" onClick={() => apply(props.s.id, 'remove')} aria-label={`Remove ${name()}`}>
                    Remove
                  </button>
                </Show>
              </>
            }
          >
            <button type="button" class="btn" disabled={props.index === 0} onClick={() => apply(props.s.id, 'up')} aria-label={`Move ${name()} up`}>
              ↑
            </button>
            <button
              type="button"
              class="btn"
              disabled={props.index === props.count - 1}
              onClick={() => apply(props.s.id, 'down')}
              aria-label={`Move ${name()} down`}
            >
              ↓
            </button>
            <button type="button" class="btn" onClick={() => apply(props.s.id, 'unpin')} aria-label={`Unpin ${name()}`}>
              Unpin
            </button>
          </Show>
        </span>
      </li>
    )
  }

  return (
    <SettingsPage title="Saved feeds" back={{href: '/settings/content-and-media', label: 'Content and media'}}>
      <PrefsStatus loading={!accountPrefs()} error={accountPrefsError()} />
      <Show when={accountPrefs()}>
        <Group title="Pinned feeds" description="Pinned feeds are your tabs, in this order.">
          <Show when={pinned().length} fallback={<p class="muted">You don’t have any pinned feeds.</p>}>
            <ul class="saved-feeds">
              <For each={pinned()}>{(s, i) => <Row s={s} index={i()} count={pinned().length} />}</For>
            </ul>
          </Show>
        </Group>
        <Group title="Saved feeds">
          <Show when={unpinned().length} fallback={<p class="muted">You don’t have any saved feeds.</p>}>
            <ul class="saved-feeds">
              <For each={unpinned()}>{(s, i) => <Row s={s} index={i()} count={unpinned().length} />}</For>
            </ul>
          </Show>
        </Group>
        <Group title="Find more feeds" description="Saving a feed pins it to your feeds.">
          <form
            role="search"
            class="search-form"
            onSubmit={(e) => {
              e.preventDefault()
              setQuery(draft().trim())
            }}
          >
            <label for={searchId} class="sr">
              Search feeds
            </label>
            <input id={searchId} type="search" placeholder="Search feeds" value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} autocomplete="off" />
            <button type="submit" class="btn primary">
              Search
            </button>
          </form>
          <Show
            when={query()}
            keyed
            fallback={
              <FeedResults
                label="Suggested feeds"
                empty="No suggestions right now."
                load={async () => ((await av.call(app.bsky.feed.getSuggestedFeeds, {limit: 10} as never)) as unknown as {feeds: Found}).feeds}
              />
            }
          >
            {(q) => (
              <FeedResults
                label={`Feeds matching ${q}`}
                empty="No feeds found."
                load={async () => ((await av.call(app.bsky.unspecced.getPopularFeedGenerators, {query: q, limit: 30} as never)) as unknown as {feeds: Found}).feeds}
              />
            )}
          </Show>
        </Group>
      </Show>
    </SettingsPage>
  )
}
