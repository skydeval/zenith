import {A} from '@solidjs/router'
import {createEffect, createSignal, For, Match, on, onCleanup, onMount, Show, Switch} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {PostCard} from '../components/PostCard'
import {ACTIVITY_FEATURE} from '#/horizon/private/activity-subscriptions/common'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'

import {
  fetchNotificationsPage,
  kryphocronFilters,
  markSeen,
  type NotificationsFilter,
  type NotificationView,
  type NotificationsMode,
  PUBLIC_FILTERS,
} from '../horizon/notifications'
import {displayName, postPath, profilePath} from '../lib/paths'
import {ago, now} from '../lib/time'
import {useApp} from '../state/api-context'
import {refreshUnread} from '../state/unread'

function useTick(subscribe: (l: () => void) => () => void) {
  const [tick, setTick] = createSignal(0)
  onCleanup(subscribe(() => setTick((t) => t + 1)))
  return tick
}

const VERB: Record<string, string> = {
  like: 'liked your post',
  likeViaRepost: 'liked your repost',
  repost: 'reposted your post',
  repostViaRepost: 'reposted your repost',
  follow: 'followed you',
  followBack: 'followed you back',
  generatorLike: 'liked your feed',
  multiPostLike: 'liked several of your posts',
  multiPostRepost: 'reposted several of your posts',
  multiPostLikeViaRepost: 'liked several of your reposts',
  multiPostRepostViaRepost: 'reposted several of your reposts',
  verified: 'verified you',
  unverified: 'removed your verification',
  starterPackJoined: 'joined through your starter pack',
  contactMatch: 'is on Horizon from your contacts',
}

function who(n: NotificationView) {
  const first = n.actors?.[0] ?? n.actor
  if (!first) return 'Someone'
  const others = (n.count ?? n.actors?.length ?? 1) - 1
  return others > 0 ? `${displayName(first)} and ${others} other${others === 1 ? '' : 's'}` : displayName(first)
}

/** An actor-group row: who, what, and the post it's about. */
function GroupRow(props: {n: NotificationView}) {
  const subject = () => props.n.post ?? props.n.posts?.[0]
  return (
    <article class="notif" classList={{unread: !props.n.isRead}} aria-label={`${who(props.n)} ${VERB[props.n.type] ?? ''}`}>
      <div class="notif-avatars" aria-hidden="true">
        <For each={(props.n.actors ?? (props.n.actor ? [props.n.actor] : [])).slice(0, 6)}>
          {(a) => (
            <A href={profilePath(a.handle)} tabIndex={-1}>
              <Avatar profile={a} size={28} />
            </A>
          )}
        </For>
      </div>
      <p class="notif-line">
        <Show when={props.n.actors?.[0] ?? props.n.actor} fallback={<b>Someone</b>}>
          {(a) => (
            <A href={profilePath(a().handle)} class="notif-who">
              {who(props.n)}
            </A>
          )}
        </Show>{' '}
        {VERB[props.n.type] ?? props.n.type}
        <span class="dot" aria-hidden="true">
          {' '}
          ·{' '}
        </span>
        <time class="muted" datetime={props.n.indexedAt}>
          {ago(props.n.indexedAt, now())}
        </time>
      </p>
      <Show when={subject()}>
        {(p) => (
          <A href={postPath(p().uri)} class="notif-subject">
            {p().record.text || 'Your post'}
          </A>
        )}
      </Show>
    </article>
  )
}

function Row(props: {n: NotificationView}) {
  return (
    <li>
      <Switch fallback={<GroupRow n={props.n} />}>
        <Match when={['reply', 'quote', 'mention'].includes(props.n.type) && props.n.post}>
          {(p) => (
            <div classList={{unread: !props.n.isRead}}>
              <PostCard post={p()} replyTo={props.n.type === 'reply' && props.n.parent?.type === 'post' ? props.n.parent.post.author : undefined} />
            </div>
          )}
        </Match>
        <Match when={props.n.type === 'subscribedPost' && props.n.items}>
          {(items) => <For each={items()}>{(it) => <PostCard post={it.post} />}</For>}
        </Match>
      </Switch>
    </li>
  )
}

/*
 * Notifications, Public and (for a member) Kryphocron, as the shared code shows them:
 * grouped likes, reposts and follows; replies, quotes and mentions as posts.
 * Opening a mode marks it seen up to the first page's request time.
 */
export function Notifications() {
  const {bridge} = useApp()
  const [mode, setMode] = createSignal<NotificationsMode>('public')
  /* the shared pills within each view; a view starts on All. */
  const [filter, setFilter] = createSignal<NotificationsFilter>('all')
  const features = useTick(subscribePrismFeatures)
  const activityShown = () => (features(), servesFeature(ACTIVITY_FEATURE, bridge.clients.did))
  const filters = (): Array<{key: NotificationsFilter; label: string}> => (mode() === 'public' ? PUBLIC_FILTERS : kryphocronFilters(activityShown()))
  const [items, setItems] = createSignal<NotificationView[]>([])
  const [cursor, setCursor] = createSignal<string>()
  const [loading, setLoading] = createSignal(false)
  const [done, setDone] = createSignal(false)
  const [error, setError] = createSignal<string>()
  let sentinel: HTMLDivElement | undefined
  let generation = 0

  const load = async (first: boolean) => {
    if (loading() || (!first && done())) return
    const gen = generation
    setLoading(true)
    setError(undefined)
    try {
      const page = await fetchNotificationsPage(bridge, mode(), first ? undefined : cursor(), filter())
      if (gen !== generation) return
      setItems((prev) => (first ? page.notifications : [...prev, ...page.notifications]))
      setCursor(page.cursor)
      setDone(!page.cursor || page.notifications.length === 0)
      /* Only All marks what it loads as seen. */
      if (first && filter() === 'all') {
        void markSeen(bridge, mode(), page.requestedAt).then(() => refreshUnread(bridge))
      }
    } catch (e) {
      if (gen === generation) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (gen === generation) setLoading(false)
    }
  }

  createEffect(on(mode, () => setFilter('all'), {defer: true}))
  createEffect(
    on([mode, filter], () => {
      generation++
      setItems([])
      setCursor(undefined)
      setDone(false)
      setLoading(false)
      void load(true)
    }),
  )

  onMount(() => {
    document.title = 'Notifications · Horizon'
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void load(false), {
      rootMargin: '0px 0px 1200px 0px',
    })
    if (sentinel) io.observe(sentinel)
    onCleanup(() => io.disconnect())
  })

  const modes = () => (bridge.source() ? (['public', 'kryphocron'] as const) : (['public'] as const))

  return (
    <section aria-labelledby="notif-title">
      <div class="screen-head">
        <h1 id="notif-title">Notifications</h1>
      </div>
      <Show when={modes().length > 1}>
        <nav class="feed-tabs" aria-label="Notification kinds">
          <For each={modes()}>
            {(m) => (
              <button
                type="button"
                class="feed-tab"
                classList={{active: mode() === m}}
                aria-pressed={mode() === m}
                onClick={() => setMode(m)}
              >
                {m === 'public' ? 'Public' : 'Kryphocron'}
              </button>
            )}
          </For>
        </nav>
      </Show>
      <div class="pills" role="group" aria-label="Show">
        <For each={filters()}>
          {(f) => (
            <button type="button" class="pill-btn" classList={{active: filter() === f.key}} aria-pressed={filter() === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          )}
        </For>
      </div>
      <ol
        class="notif-list"
        aria-label={`${mode() === 'public' ? 'Public' : 'Kryphocron'} notifications: ${filters().find((f) => f.key === filter())?.label ?? 'All'}`}
        aria-busy={loading()}
      >
        <For each={items()}>{(n) => <Row n={n} />}</For>
      </ol>
      <div ref={sentinel} class="feed-end">
        <Show when={error()}>
          {(err) => (
            <div class="notice" role="alert">
              <span>Couldn't load notifications: {err()}</span>
              <button type="button" class="btn" onClick={() => void load(items().length === 0)}>
                Try again
              </button>
            </div>
          )}
        </Show>
        <Show when={loading()}>
          <span class="muted">Loading…</span>
        </Show>
        <Show when={done() && !loading() && !error()}>
          <span class="muted">{items().length ? 'That’s everything.' : 'No notifications yet.'}</span>
        </Show>
      </div>
    </section>
  )
}
