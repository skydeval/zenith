import {A} from '@solidjs/router'
import {createSignal, For, type JSX, onCleanup, onMount, Show} from 'solid-js'

import {displayName, profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {isFollowing, toggleFollow} from '../state/follows'
import type {ProfileDetailed} from '../types'
import {Avatar} from './Avatar'

/**
 * A paged list of accounts with Follow buttons, loading ahead as it scrolls.
 * `action` puts another control in place of Follow (Unmute, Unblock).
 */
export function PeopleList(props: {
  label: string
  load: (cursor?: string) => Promise<{items: ProfileDetailed[]; cursor?: string}>
  empty?: string
  action?: (p: ProfileDetailed) => JSX.Element
}) {
  const {bridge} = useApp()
  const [items, setItems] = createSignal<ProfileDetailed[]>([])
  const [cursor, setCursor] = createSignal<string>()
  const [loading, setLoading] = createSignal(false)
  const [done, setDone] = createSignal(false)
  const [error, setError] = createSignal<string>()
  let sentinel: HTMLDivElement | undefined

  const more = async () => {
    if (loading() || done()) return
    setLoading(true)
    setError(undefined)
    try {
      const page = await props.load(cursor())
      setItems((prev) => [...prev, ...page.items])
      setCursor(page.cursor)
      if (!page.cursor || page.items.length === 0) setDone(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  onMount(() => {
    void more()
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void more(), {rootMargin: '0px 0px 1200px 0px'})
    if (sentinel) io.observe(sentinel)
    onCleanup(() => io.disconnect())
  })

  return (
    <>
      <ul class="people" aria-label={props.label} aria-busy={loading()}>
        <For each={items()}>
          {(p) => (
            <li class="person">
              <A href={profilePath(p.handle)} class="person-link">
                <Avatar profile={p} size={40} />
                <span class="person-names">
                  <b>{displayName(p)}</b>
                  <span class="handle">@{p.handle}</span>
                  <Show when={p.description}>{(d) => <span class="person-bio">{d()}</span>}</Show>
                </span>
              </A>
              <Show when={props.action}>{(action) => action()(p)}</Show>
              <Show when={!props.action && p.did !== bridge.clients.did && !p.viewer?.blocking && !p.viewer?.blockedBy}>
                <button
                  type="button"
                  class="btn follow-btn"
                  classList={{primary: !isFollowing(p)}}
                  aria-pressed={isFollowing(p)}
                  onClick={() => toggleFollow(bridge.clients.pdsClient, p)}
                >
                  {isFollowing(p) ? 'Following' : 'Follow'}
                  <span class="sr"> {displayName(p)}</span>
                </button>
              </Show>
            </li>
          )}
        </For>
      </ul>
      <div ref={sentinel} class="feed-end">
        <Show when={error()}>
          {(err) => (
            <div class="notice" role="alert">
              <span>Couldn't load: {err()}</span>
              <button type="button" class="btn" onClick={() => void more()}>
                Try again
              </button>
            </div>
          )}
        </Show>
        <Show when={loading()}>
          <span class="muted">Loading…</span>
        </Show>
        <Show when={done() && !loading() && !items().length}>
          <span class="muted">{props.empty ?? 'Nobody here yet.'}</span>
        </Show>
      </div>
    </>
  )
}
