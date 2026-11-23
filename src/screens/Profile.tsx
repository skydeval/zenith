import {A, useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, createSignal, For, Show} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {MediaGrid} from '../components/MediaGrid'
import {FeedList} from '../components/FeedList'
import {EditProfile} from '../components/EditProfile'
import {openLightbox} from '../components/Lightbox'
import {ProfileCollection} from '../components/ProfileCollection'
import {ProfileIdentity} from '../components/ProfileIdentity'
import {NameBadges} from '../components/NameBadges'
import {ProfileActions} from '../components/ProfileActions'
import {ProfileMenu} from '../components/ProfileMenu'
import {RichText} from '../components/RichText'
import type {ProfileTab} from '../horizon/feeds'
import {displayName, profilePath} from '../lib/paths'
import {count} from '../lib/time'
import {useApp} from '../state/api-context'
import {followerCount, isFollowing, toggleFollow} from '../state/follows'
import {profileFeed} from '../state/home'
import {setScreenTitle} from '../state/titles'

/** Tabs that aren't feeds: the account's feeds, starter packs and lists. */
type CollectionTab = 'feeds' | 'starterpacks' | 'lists'
type Tab = ProfileTab | CollectionTab
const isCollection = (t: Tab): t is CollectionTab => t === 'feeds' || t === 'starterpacks' || t === 'lists'

const TAB_LABEL: Record<Tab, string> = {
  posts: 'Posts',
  replies: 'Replies',
  media: 'Images',
  videos: 'Videos',
  likes: 'Likes',
  feeds: 'Feeds',
  starterpacks: 'Starter Packs',
  lists: 'Lists',
  kryphocron: 'Kryphocron',
}

/*
 * A profile with the shared tabs. Likes shows only on the viewer's own
 * profile (only those can be read). Kryphocron shows to a member on every
 * profile, since whether the owner is a member isn't knowable.
 * The tabs are an ARIA tablist: arrow keys move between them.
 */
/** `actor`: the account to show, when it's in a column rather than at the address. */
export function Profile(props: {actor?: string}) {
  const params = useParams<{actor: string}>()
  const {api, bridge} = useApp()
  const actor = () => props.actor ?? decodeURIComponent(params.actor)
  const [profile, {refetch}] = createResource(actor, (a) => api.profile(a))
  const [editing, setEditing] = createSignal(false)
  const loaded = () => (profile.error ? undefined : profile())
  const [tab, setTab] = createSignal<Tab>('posts')

  /* the shared order; Feeds, Starter Packs and Lists only when the account has some. */
  const tabs = createMemo<Tab[]>(() => {
    const p = loaded()
    const out: Tab[] = ['posts', 'replies', 'media', 'videos']
    if (p && p.did === bridge.clients.did) out.push('likes')
    const a = (p?.associated ?? {}) as {feedgens?: number; starterPacks?: number; lists?: number}
    if (a.feedgens) out.push('feeds')
    if (a.starterPacks) out.push('starterpacks')
    if (a.lists) out.push('lists')
    if (bridge.source()) out.push('kryphocron')
    return out
  })

  /* A new profile starts on Posts. */
  createEffect(() => {
    actor()
    setTab('posts')
  })

  createEffect(() => {
    const p = loaded()
    if (p && !editing()) setScreenTitle(`@${p.handle}`)
  })

  const feed = createMemo(() => {
    const p = loaded()
    const t = tabs().includes(tab()) ? tab() : 'posts'
    return p && !isCollection(t) ? profileFeed(api, bridge, p.did, t) : undefined
  })

  let tabRefs: HTMLButtonElement[] = []
  const onTabKey = (e: KeyboardEvent, i: number) => {
    const list = tabs()
    let next = -1
    if (e.key === 'ArrowRight') next = (i + 1) % list.length
    else if (e.key === 'ArrowLeft') next = (i - 1 + list.length) % list.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = list.length - 1
    if (next < 0) return
    e.preventDefault()
    setTab(list[next]!)
    tabRefs[next]?.focus()
  }

  return (
    <>
    {/* Editing takes the profile's own place (its column, or the page); the profile stays underneath, as it was. */}
    <Show when={editing() && loaded()}>
      {(p) => <EditProfile profile={p()} onClose={() => setEditing(false)} onSaved={() => void refetch()} />}
    </Show>
    <section aria-labelledby="profile-name" hidden={editing()}>
      <Show when={profile.error}>
        <div class="notice" role="alert">
          <span>Couldn't load this profile.</span>
        </div>
      </Show>
      <Show when={loaded()}>
        {(p) => (
          <header class="profile-head">
            <Show when={p().banner}>
              {(b) => (
                <button
                  type="button"
                  class="banner-btn"
                  onClick={() => openLightbox([{src: b(), alt: `${displayName(p())}’s banner`, kind: 'banner'}])}
                >
                  <img class="banner" src={b()} alt="" />
                  <span class="sr">Open {displayName(p())}’s banner</span>
                </button>
              )}
            </Show>
            <div class="profile-id">
              <Show when={p().avatar} fallback={<Avatar profile={p()} size={72} noCard />}>
                {(src) => (
                  <button
                    type="button"
                    class="avatar-btn"
                    onClick={() => openLightbox([{src: src(), alt: `${displayName(p())}’s profile picture`, kind: 'avatar'}])}
                  >
                    <Avatar profile={p()} size={72} noCard />
                    <span class="sr">Open {displayName(p())}’s profile picture</span>
                  </button>
                )}
              </Show>
              <div class="profile-names">
                <h1 id="profile-name">
                  {displayName(p())}
                  <NameBadges profile={p()} />
                </h1>
                <p class="handle">@{p().handle}</p>
                {/* Pronouns (and a plural system's badge) under the handle, lined up with it; then "Follows you", as on hover cards. */}
                <ProfileIdentity did={p().did} blueskyPronouns={p().pronouns} />
                <Show when={p().viewer?.followedBy}>
                  <span class="pill profile-follows">Follows you</span>
                </Show>
              </div>
              <div class="profile-actions">
                <ProfileMenu profile={p()} onChanged={() => void refetch()} />
                <Show when={p().did !== bridge.clients.did && !p().viewer?.blocking && !p().viewer?.blockedBy}>
                  <ProfileActions profile={p()} />
                </Show>
                <Show when={p().did === bridge.clients.did}>
                  <button type="button" class="btn follow-btn" onClick={() => setEditing(true)}>
                    Edit profile
                  </button>
                </Show>
              </div>
              <Show when={p().did !== bridge.clients.did && !p().viewer?.blocking && !p().viewer?.blockedBy}>
                <button
                  type="button"
                  class="btn follow-btn"
                  classList={{primary: !isFollowing(p())}}
                  aria-pressed={isFollowing(p())}
                  onClick={() => toggleFollow(bridge.clients.pdsClient, p())}
                >
                  {isFollowing(p()) ? 'Following' : 'Follow'}
                  <span class="sr"> {displayName(p())}</span>
                </button>
              </Show>
            </div>
            <Show when={p().viewer?.blocking || p().viewer?.blockedBy}>
              <p class="profile-block-note">{p().viewer?.blocking ? 'You blocked this account.' : 'This account blocked you.'}</p>
            </Show>
            <Show when={p().description}>{(d) => <RichText text={d()} class="profile-bio" />}</Show>
            <ul class="profile-stats">
              <li>
                <A href={`${profilePath(p().handle)}/followers`}>
                  <b>{count(followerCount(p()))}</b> followers
                </A>
              </li>
              <li>
                <A href={`${profilePath(p().handle)}/follows`}>
                  <b>{count(p().followsCount)}</b> following
                </A>
              </li>
              <li>
                <b>{count(p().postsCount)}</b> posts
              </li>
            </ul>
          </header>
        )}
      </Show>
      <Show when={loaded() && !loaded()!.viewer?.blocking && !loaded()!.viewer?.blockedBy}>
        <div class="profile-tabs" role="tablist" aria-label="Profile sections">
          <For each={tabs()}>
            {(t, i) => (
              <button
                ref={(el) => (tabRefs[i()] = el)}
                type="button"
                role="tab"
                id={`ptab-${t}`}
                class="feed-tab"
                classList={{active: tab() === t}}
                aria-selected={tab() === t}
                aria-controls="ptab-panel"
                tabIndex={tab() === t ? 0 : -1}
                onClick={() => setTab(t)}
                onKeyDown={(e) => onTabKey(e, i())}
              >
                {TAB_LABEL[t]}
              </button>
            )}
          </For>
        </div>
        <div id="ptab-panel" role="tabpanel" aria-labelledby={`ptab-${tab()}`}>
          <Show when={isCollection(tab()) && loaded()}>
            {(p) => <ProfileCollection kind={tab() as CollectionTab} did={p().did} />}
          </Show>
          <Show when={feed() && (tab() === 'media' || tab() === 'videos') && feed()} keyed>
            {(f) => (
              <MediaGrid
                feed={f}
                kind={tab() === 'videos' ? 'videos' : 'images'}
                label={`${TAB_LABEL[tab()]} by ${loaded() ? displayName(loaded()!) : actor()}`}
                empty={tab() === 'videos' ? 'No videos yet.' : 'No images yet.'}
              />
            )}
          </Show>
          <Show when={feed() && tab() !== 'media' && tab() !== 'videos' && feed()} keyed>
            {(f) => (
              <FeedList
                feed={f}
                label={`${TAB_LABEL[tab()]} by ${loaded() ? displayName(loaded()!) : actor()}`}
                empty={tab() === 'kryphocron' ? 'No kryphocron posts you can see.' : 'Nothing here yet.'}
              />
            )}
          </Show>
        </div>
      </Show>
    </section>
    </>
  )
}
