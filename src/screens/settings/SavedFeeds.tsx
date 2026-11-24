import {overwriteSavedFeeds} from '@bsky/sdk'
import {createMemo, createSignal, createUniqueId, For, Show} from 'solid-js'

import {Dialog} from '../../components/Dialog'
import {Group, PrefsStatus, SettingsPage} from '../../components/settings'
import {useApp} from '../../state/api-context'
import {accountPrefs, accountPrefsError, changeAccountPrefs} from '../../state/account-prefs'
import {type ResolvedFeed, savedFeeds} from '../../state/saved-feeds'
import {focusAfter, neighbourOf} from '../../lib/focus'
import {editSaved} from '../../lib/settings-edits'
import {announceDeck} from '../../state/deck'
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

  /* A row's button by feed and action, found after the lists redraw (every change redraws every row). */
  const button = (root: Element | null | undefined, id: string | undefined, op: string) => () =>
    id ? [...(root?.querySelectorAll<HTMLElement>('li.saved-feed') ?? [])].find((li) => li.dataset.feed === id)?.querySelector<HTMLElement>(`[data-op="${op}"]`) : undefined

  const [removing, setRemoving] = createSignal<{id: string; name: string; from: HTMLElement}>()
  const apply = (id: string, op: Parameters<typeof editSaved>[2], from?: HTMLElement) => {
    const next = editSaved(raw(), id, op)
    if (next === raw()) return
    /* Keep focus with the feed (or, once it's removed, the next one) (WCAG 2.4.3). */
    const root = from?.closest('section.settings')
    if (op === 'remove') {
      const near = (neighbourOf(from?.closest('li'), 'li') as HTMLElement | null)?.dataset.feed
      focusAfter([button(root, near, 'remove'), button(root, near, 'pin'), button(root, near, 'unpin'), `#${CSS.escape(searchId)}`])
    } else {
      focusAfter([button(root, id, op === 'pin' ? 'unpin' : op === 'unpin' ? 'pin' : op), `#${CSS.escape(searchId)}`])
    }
    if (op === 'up' || op === 'down') {
      const pins = next.filter((s) => s.pinned)
      const name = byId().get(id)?.name ?? 'Feed'
      announceDeck(`${name} moved to place ${pins.findIndex((s) => s.id === id) + 1} of ${pins.length}`)
    }
    void changeAccountPrefs(
      (p) => ({...p, savedFeeds: next as never}),
      (pds) => pds.call(overwriteSavedFeeds, next as never),
    ).catch(() => {})
  }

  const Row = (props: {s: SavedFeed; index: number; count: number}) => {
    const f = (): ResolvedFeed | undefined => byId().get(props.s.id)
    const name = () => f()?.name ?? (props.s.type === 'timeline' ? 'Following' : 'Feed not found')
    return (
      <li class="saved-feed" data-feed={props.s.id}>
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
                <button type="button" class="btn" data-op="pin" onClick={(e) => apply(props.s.id, 'pin', e.currentTarget)} aria-label={`Pin ${name()}`}>
                  Pin
                </button>
                <Show when={props.s.type !== 'timeline'}>
                  <button type="button" class="btn" data-op="remove" onClick={(e) => setRemoving({id: props.s.id, name: name(), from: e.currentTarget})} aria-label={`Remove ${name()}`}>
                    Remove
                  </button>
                </Show>
              </>
            }
          >
            <button
              type="button"
              class="btn"
              data-op="up"
              aria-disabled={props.index === 0 ? 'true' : undefined}
              onClick={(e) => props.index > 0 && apply(props.s.id, 'up', e.currentTarget)}
              aria-label={`Move ${name()} up`}
            >
              ↑
            </button>
            <button
              type="button"
              class="btn"
              data-op="down"
              aria-disabled={props.index === props.count - 1 ? 'true' : undefined}
              onClick={(e) => props.index < props.count - 1 && apply(props.s.id, 'down', e.currentTarget)}
              aria-label={`Move ${name()} down`}
            >
              ↓
            </button>
            <button type="button" class="btn" data-op="unpin" onClick={(e) => apply(props.s.id, 'unpin', e.currentTarget)} aria-label={`Unpin ${name()}`}>
              Unpin
            </button>
          </Show>
        </span>
      </li>
    )
  }

  return (
    <SettingsPage title="Pinned feeds" plain>
      <PrefsStatus loading={!accountPrefs()} error={accountPrefsError()} />
      <Show when={accountPrefs()}>
        <Group title="Pinned feeds" description="Pinned feeds are your tabs, in this order.">
          <Show when={pinned().length} fallback={<p class="muted">You don’t have any pinned feeds.</p>}>
            <ul class="saved-feeds">
              <For each={pinned()}>{(s, i) => <Row s={s} index={i()} count={pinned().length} />}</For>
            </ul>
          </Show>
        </Group>
        {/* Feeds saved but not pinned, when there are any. */}
        <Show when={unpinned().length}>
          <Group title="Saved feeds">
            <ul class="saved-feeds">
              <For each={unpinned()}>{(s, i) => <Row s={s} index={i()} count={unpinned().length} />}</For>
            </ul>
          </Group>
        </Show>
        <Group title="Find more feeds">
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
                hidePinned
                load={async () => ((await av.call(app.bsky.feed.getSuggestedFeeds, {limit: 10} as never)) as unknown as {feeds: Found}).feeds}
              />
            }
          >
            {(q) => (
              <FeedResults
                label={`Feeds matching ${q}`}
                empty="No feeds found."
                hidePinned
                load={async () => ((await av.call(app.bsky.unspecced.getPopularFeedGenerators, {query: q, limit: 30} as never)) as unknown as {feeds: Found}).feeds}
              />
            )}
          </Show>
        </Group>
      </Show>
      {/* Removing a saved feed asks first (Cancel first, so it has focus). */}
      <Dialog
        open={!!removing()}
        onClose={() => setRemoving(undefined)}
        title={`Remove ${removing()?.name ?? 'this feed'}?`}
        description="It leaves your saved feeds. You can find it and save it again."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setRemoving(undefined)}>
            Cancel
          </button>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              const r = removing()
              setRemoving(undefined)
              if (r) apply(r.id, 'remove', r.from)
            }}
          >
            Remove
          </button>
        </div>
      </Dialog>
    </SettingsPage>
  )
}
