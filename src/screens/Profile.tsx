import {useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, Show} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {FeedList} from '../components/FeedList'
import {RichText} from '../components/RichText'
import {displayName} from '../lib/paths'
import {count} from '../lib/time'
import {useApp} from '../state/api-context'
import {authorFeed} from '../state/home'

export function Profile() {
  const params = useParams<{actor: string}>()
  const {api} = useApp()
  const actor = () => decodeURIComponent(params.actor)
  const [profile] = createResource(actor, (a) => api.profile(a))
  const feed = createMemo(() => authorFeed(api, actor()))

  /* Reading an errored resource throws, so every read checks the error first. */
  const loaded = () => (profile.error ? undefined : profile())

  createEffect(() => {
    const p = loaded()
    if (p) document.title = `${displayName(p)} · Horizon`
  })

  return (
    <section aria-labelledby="profile-name">
      <Show when={profile.error}>
        <div class="notice" role="alert">
          <span>Couldn't load this profile.</span>
        </div>
      </Show>
      <Show when={loaded()}>
        {(p) => (
          <header class="profile-head">
            <Show when={p().banner}>{(b) => <img class="banner" src={b()} alt="" />}</Show>
            <div class="profile-id">
              <Avatar profile={p()} size={72} />
              <div>
                <h1 id="profile-name">{displayName(p())}</h1>
                <p class="handle">@{p().handle}</p>
              </div>
            </div>
            <Show when={p().description}>{(d) => <RichText text={d()} class="profile-bio" />}</Show>
            <ul class="profile-stats">
              <li>
                <b>{count(p().followersCount)}</b> followers
              </li>
              <li>
                <b>{count(p().followsCount)}</b> following
              </li>
              <li>
                <b>{count(p().postsCount)}</b> posts
              </li>
            </ul>
          </header>
        )}
      </Show>
      {/* Keyed on the actor so moving between profiles swaps the list. */}
      <Show when={feed()} keyed>
        {(f) => <FeedList feed={f} label={`Posts by ${actor()}`} empty="No posts yet." />}
      </Show>
    </section>
  )
}
