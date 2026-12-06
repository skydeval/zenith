import {A} from '@solidjs/router'
import {createLexClient} from '#/lib/lexClient'
import {PUBLIC_BSKY_SERVICE} from '#/lib/constants'
import {createSignal, For, onCleanup, onMount, Show} from 'solid-js'

import {app} from '../lexicons'
import {starterPackPath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {feedPath} from '../state/saved-feeds'
import {Avatar} from './Avatar'

/*
 * A profile's Feeds, Starter Packs and Lists tabs: the
 * account's feed generators, starter packs and lists, paged as it scrolls.
 * Feeds and lists open in this client; a starter pack shows its details
 * until the starter pack screens arrive.
 */
type Kind = 'feeds' | 'starterpacks' | 'lists'
type Item = {uri: string; name: string; avatar?: string; detail?: string; href?: string}

export function ProfileCollection(props: {kind: Kind; did: string; signedOut?: boolean}) {
  const {bridge} = useApp()
  /* A revealed profile's (Reveal (Cairn-Mod)): read as a signed-out reader, where no block applies. */
  const av = props.signedOut ? createLexClient({service: PUBLIC_BSKY_SERVICE}) : bridge.clients.appviewClient
  const [items, setItems] = createSignal<Item[]>([])
  const [cursor, setCursor] = createSignal<string>()
  const [done, setDone] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [error, setError] = createSignal<string>()
  let sentinel: HTMLDivElement | undefined

  const page = async (c?: string): Promise<{items: Item[]; cursor?: string}> => {
    const actor = props.did as never
    if (props.kind === 'feeds') {
      const r = (await av.call(app.bsky.feed.getActorFeeds, {actor, limit: 30, cursor: c} as never)) as unknown as {
        feeds: Array<{uri: string; displayName: string; avatar?: string; description?: string; likeCount?: number}>
        cursor?: string
      }
      return {
        cursor: r.cursor,
        items: r.feeds.map((f) => ({uri: f.uri, name: f.displayName, avatar: f.avatar, detail: f.description, href: feedPath('feed', f.uri)})),
      }
    }
    if (props.kind === 'lists') {
      const r = (await av.call(app.bsky.graph.getLists, {actor, limit: 30, cursor: c} as never)) as unknown as {
        lists: Array<{uri: string; name: string; avatar?: string; description?: string; purpose: string}>
        cursor?: string
      }
      return {
        cursor: r.cursor,
        items: r.lists.map((l) => ({
          uri: l.uri,
          name: l.name,
          avatar: l.avatar,
          detail: `${l.purpose.endsWith('#modlist') ? 'Moderation list' : 'User list'}${l.description ? ` · ${l.description}` : ''}`,
          href: feedPath('list', l.uri),
        })),
      }
    }
    const r = (await av.call(app.bsky.graph.getActorStarterPacks, {actor, limit: 30, cursor: c} as never)) as unknown as {
      starterPacks: Array<{uri: string; record: {name?: string; description?: string}; joinedAllTimeCount?: number}>
      cursor?: string
    }
    return {
      cursor: r.cursor,
      items: r.starterPacks.map((sp) => ({
        uri: sp.uri,
        name: sp.record.name ?? 'Starter pack',
        href: starterPackPath(sp.uri),
        detail: [sp.record.description, sp.joinedAllTimeCount ? `${sp.joinedAllTimeCount} joined` : undefined].filter(Boolean).join(' · '),
      })),
    }
  }

  const more = async () => {
    if (loading() || done()) return
    setLoading(true)
    setError(undefined)
    try {
      const r = await page(cursor())
      setItems((prev) => [...prev, ...r.items])
      setCursor(r.cursor)
      if (!r.cursor || r.items.length === 0) setDone(true)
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

  const label = () => (props.kind === 'feeds' ? 'Feeds' : props.kind === 'lists' ? 'Lists' : 'Starter packs')
  return (
    <>
      <ul class="people" aria-label={label()} aria-busy={loading()}>
        <For each={items()}>
          {(it) => (
            <li class="person">
              <Show
                when={it.href}
                fallback={
                  <div class="person-link">
                    <Avatar profile={{did: it.uri, handle: it.name, avatar: it.avatar}} size={40} />
                    <span class="person-names">
                      <b>{it.name}</b>
                      <Show when={it.detail}>
                        <span class="person-bio">{it.detail}</span>
                      </Show>
                    </span>
                  </div>
                }
              >
                <A href={it.href!} class="person-link">
                  <Avatar profile={{did: it.uri, handle: it.name, avatar: it.avatar}} size={40} />
                  <span class="person-names">
                    <b>{it.name}</b>
                    <Show when={it.detail}>
                      <span class="person-bio">{it.detail}</span>
                    </Show>
                  </span>
                </A>
              </Show>
            </li>
          )}
        </For>
      </ul>
      <div ref={sentinel} class="feed-end">
        <Show when={error()}>
          <div class="notice" role="alert">
            <span>Couldn't load: {error()}</span>
            <button type="button" class="btn" onClick={() => void more()}>
              Try again
            </button>
          </div>
        </Show>
        <Show when={loading()}>
          <span class="muted">Loading…</span>
        </Show>
        <Show when={done() && !loading() && !items().length}>
          <span class="muted">Nothing here yet.</span>
        </Show>
      </div>
    </>
  )
}
