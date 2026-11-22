import {addSavedFeeds, deleteLike, like, overwriteSavedFeeds} from '@bsky/sdk'
import {A} from '@solidjs/router'
import {createResource, createSignal, Show} from 'solid-js'

import {toShareUrl} from '#/lib/strings/url-helpers'

import {app} from '../lexicons'
import {editSaved} from '../lib/settings-edits'
import {profilePath, readableLink} from '../lib/paths'
import {count} from '../lib/time'
import {useApp} from '../state/api-context'
import {accountPrefs, changeAccountPrefs, loadAccountPrefs} from '../state/account-prefs'
import {showMessage} from '../state/interactions'
import {feedPath} from '../state/saved-feeds'
import type {SavedFeed} from '../types'
import {Avatar} from './Avatar'
import {ReportDialog} from './ReportDialog'
import {RichText} from './RichText'

/*
 * A custom feed's header, as the shared CustomFeedHeader and its info
 * dialog: avatar, name, creator, description, how many like it (a link to
 * who), and Like, Pin or Unpin, Save or Remove, Share and Report. Like and
 * the saved state change at once and go back if the write fails.
 */
export type Generator = {
  uri: string
  cid: string
  did?: string
  acceptsInteractions?: boolean
  displayName: string
  description?: string
  descriptionFacets?: unknown[]
  avatar?: string
  likeCount?: number
  creator: {did: string; handle: string; displayName?: string}
  viewer?: {like?: string}
}

export function FeedHeader(props: {uri: string; onName?: (name: string) => void; onView?: (view: Generator) => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const [info] = createResource(
    () => props.uri,
    async (feed) => {
      const r = (await c.appviewClient.call(app.bsky.feed.getFeedGenerator, {feed: feed as never})) as unknown as {view: Generator; isOnline: boolean; isValid: boolean}
      props.onName?.(r.view.displayName)
      props.onView?.(r.view)
      return r
    },
  )
  const [likeUri, setLikeUri] = createSignal<string | undefined>()
  const [liking, setLiking] = createSignal(false)
  const [reporting, setReporting] = createSignal(false)
  const view = () => (info.error ? undefined : info()?.view)
  const liked = () => likeUri() ?? view()?.viewer?.like
  const likeCount = () => {
    const v = view()
    if (!v) return 0
    const base = v.likeCount ?? 0
    const had = !!v.viewer?.like
    const now = !!liked()
    return base + (now && !had ? 1 : !now && had ? -1 : 0)
  }
  const raw = () => (accountPrefs()?.savedFeeds ?? []) as SavedFeed[]
  const saved = () => raw().find((s) => s.value === props.uri)

  const toggleLike = async () => {
    const v = view()
    if (!v || liking()) return
    setLiking(true)
    const was = liked()
    try {
      if (was) {
        setLikeUri('')
        await c.pdsClient.call(deleteLike, was as never)
      } else {
        const res = await c.pdsClient.call(like, {uri: v.uri as never, cid: v.cid})
        setLikeUri(res.uri)
      }
    } catch {
      setLikeUri(was)
      showMessage('There was an issue contacting the server, please check your internet connection and try again.')
    } finally {
      setLiking(false)
    }
  }

  const writeSaved = (next: SavedFeed[], done: string) =>
    changeAccountPrefs(
      (p) => ({...p, savedFeeds: next as never}),
      (pds) => pds.call(overwriteSavedFeeds, next as never),
    ).then(
      () => showMessage(done),
      () => showMessage('There was an issue updating your feeds, please check your internet connection and try again.'),
    )

  const addFeed = (pinned: boolean, done: string) =>
    changeAccountPrefs(
      (p) => p,
      (pds) => pds.call(addSavedFeeds, [{type: 'feed', value: props.uri as never, pinned}]),
    ).then(
      () => {
        showMessage(done)
        void loadAccountPrefs(c.pdsClient).catch(() => {})
      },
      () => showMessage('There was an issue contacting the server'),
    )

  const togglePinned = () => {
    const s = saved()
    const name = view()?.displayName ?? 'Feed'
    if (!s) return void addFeed(true, `Pinned ${name} to Home`)
    void writeSaved(editSaved(raw(), s.id, s.pinned ? 'unpin' : 'pin'), s.pinned ? `Unpinned ${name} from Home` : `Pinned ${name} to Home`)
  }
  const toggleSaved = () => {
    const s = saved()
    if (!s) return void addFeed(false, 'Saved to your feeds')
    void writeSaved(editSaved(raw(), s.id, 'remove'), 'Removed from your feeds')
  }

  return (
    <Show when={view()} fallback={<Show when={info.error}>{<p class="muted pad">Could not load feed.</p>}</Show>}>
      {(v) => (
        <header class="feed-header">
          <div class="feed-header-top">
            <Avatar profile={{did: v().uri, handle: v().displayName, avatar: v().avatar}} size={48} />
            <div class="feed-header-names">
              <h1 class="feed-header-title">{v().displayName}</h1>
              <p class="muted">
                By <A href={profilePath(v().creator.handle)}>@{v().creator.handle}</A>
              </p>
            </div>
          </div>
          <Show when={info()?.isOnline === false || info()?.isValid === false}>
            <p class="notice" role="status">
              This feed is offline or misconfigured right now.
            </p>
          </Show>
          <Show when={v().description}>
            <RichText text={v().description!} facets={v().descriptionFacets as never} />
          </Show>
          <Show when={likeCount() > 0}>
            <p>
              <A href={`${feedPath('feed', v().uri)}/liked-by`} class="muted">
                Liked by {count(likeCount())} {likeCount() === 1 ? 'user' : 'users'}
              </A>
            </p>
          </Show>
          <div class="row-actions">
            <button type="button" class="btn" aria-pressed={!!liked()} disabled={liking()} onClick={() => void toggleLike()}>
              {liked() ? 'Unlike' : 'Like'}
            </button>
            <button type="button" class="btn" classList={{primary: !saved()?.pinned}} onClick={togglePinned}>
              {saved()?.pinned ? 'Unpin feed' : 'Pin feed'}
            </button>
            <button type="button" class="btn" onClick={toggleSaved}>
              {saved() ? 'Remove from my feeds' : 'Save to my feeds'}
            </button>
            <button
              type="button"
              class="btn"
              onClick={() => void navigator.clipboard?.writeText(readableLink(toShareUrl(feedPath('feed', v().uri)))).then(() => showMessage('Copied to clipboard'))}
            >
              Copy link
            </button>
            <button type="button" class="btn" onClick={() => setReporting(true)}>
              Report feed
            </button>
          </div>
          <Show when={reporting()}>
            <ReportDialog
              subject={{type: 'feed', uri: v().uri, cid: v().cid, nsid: 'app.bsky.feed.generator'}}
              label="Report feed"
              open
              onClose={() => setReporting(false)}
            />
          </Show>
        </header>
      )}
    </Show>
  )
}
