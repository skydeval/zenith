import {A} from '@solidjs/router'
import {createEffect, createResource, createSignal, type JSX, onCleanup, Show, Suspense} from 'solid-js'
import {Portal} from 'solid-js/web'

import {blockWalled, blocksYou, muteNote, youBlock} from '../lib/moderation'
import {displayName, profilePath} from '../lib/paths'
import {count} from '../lib/time'
import {useApp} from '../state/api-context'
import {followerCount} from '../state/follows'
import {FollowButton} from './FollowButton'
import type {ProfileDetailed} from '../types'
import {Avatar} from './Avatar'
import {NameBadges} from './NameBadges'
import {ProfileIdentity} from './ProfileIdentity'

/*
 * A profile preview when the pointer rests on a name or avatar:
 * it opens after 500 ms and closes 150 ms
 * after the pointer leaves both the trigger and the card, and at once on
 * scroll. Pointer only: keyboard and screen reader users go
 * to the profile itself.
 */
const SHOW_DELAY = 500
const HIDE_DELAY = 150

export function HoverCard(props: {actor: string; class?: string; children: JSX.Element}) {
  const {api, bridge} = useApp()
  const [open, setOpen] = createSignal(false)
  /* Below the trigger, or above it when the trigger is low on the screen. */
  const [pos, setPos] = createSignal<{x: number; y?: number; bottom?: number}>({x: 0, y: 0})
  let timer: number | undefined
  let trigger: HTMLSpanElement | undefined
  const [profile] = createResource(
    () => (open() ? props.actor : undefined),
    (a) => api.profile(a) as Promise<ProfileDetailed>,
  )
  const clear = () => window.clearTimeout(timer)
  const show = () => {
    clear()
    timer = window.setTimeout(() => {
      const r = trigger?.getBoundingClientRect()
      if (r) {
        const x = Math.max(8, Math.min(r.left, window.innerWidth - 388))
        setPos(r.bottom > window.innerHeight * 0.55 ? {x, bottom: window.innerHeight - r.top + 6} : {x, y: r.bottom + 6})
      }
      setOpen(true)
    }, SHOW_DELAY)
  }
  const hide = () => {
    clear()
    timer = window.setTimeout(() => setOpen(false), HIDE_DELAY)
  }
  const onScroll = () => {
    clear()
    setOpen(false)
  }
  /* Columns scroll inside themselves, so any scroll on the page closes it. */
  document.addEventListener('scroll', onScroll, {passive: true, capture: true})
  onCleanup(() => {
    clear()
    document.removeEventListener('scroll', onScroll, {capture: true})
  })
  /* Escape puts it away without moving the pointer (WCAG 1.4.13); it comes back on the next hover. */
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    clear()
    setOpen(false)
  }
  createEffect(() => {
    if (!open()) return
    document.addEventListener('keydown', onKey, true)
    onCleanup(() => document.removeEventListener('keydown', onKey, true))
  })
  const p = () => (profile.error ? undefined : profile())
  return (
    <span ref={trigger} class={`hover-trigger ${props.class ?? ''}`} onPointerEnter={(e) => e.pointerType === 'mouse' && show()} onPointerLeave={hide}>
      {props.children}
      <Show when={open()}>
        <Portal>
          {/* Its own loading boundary: the profile read must not send the column it's in back to Loading. */}
          <Suspense>
          <div class="hover-card" style={{left: `${pos().x}px`, ...(pos().bottom !== undefined ? {bottom: `${pos().bottom}px`} : {top: `${pos().y}px`})}} onPointerEnter={clear} onPointerLeave={hide} aria-hidden="true">
            <Show when={p()} fallback={<p class="muted">{profile.error ? 'Couldn’t load this profile.' : 'Loading…'}</p>}>
              {(pr) => (
                <>
                  {/* Follow (Subscribe, for a labeler) on a row of its own in the top-right corner, so it never squeezes the name, handle or pronouns. */}
                  <Show when={pr().did !== bridge.clients.did && !blockWalled(pr())}>
                    <div class="hover-card-bar">
                      <FollowButton profile={pr()} tabIndex={-1} />
                    </div>
                  </Show>
                  <div class="hover-card-head">
                    <A href={profilePath(pr().handle)} tabIndex={-1}>
                      <Avatar profile={pr()} size={56} noCard />
                    </A>
                    {/* Name, handle and pronouns, beside the picture. */}
                    <div class="hover-card-who">
                      {/* Across a block: the handle and pronouns only. */}
                      <Show when={!blockWalled(pr())}>
                        <A href={profilePath(pr().handle)} class="hover-card-name" tabIndex={-1}>
                          <b>{displayName(pr())}</b>
                          <NameBadges profile={pr()} />
                        </A>
                      </Show>
                      <span class="hover-card-handle">
                        <span class="handle">@{pr().handle}</span>
                      </span>
                      <ProfileIdentity did={pr().did} blueskyPronouns={pr().pronouns} card pronounsOnly={blockWalled(pr())} />
                      {/* After the pronouns. */}
                      <Show when={pr().viewer?.followedBy}>
                        <span class="pill hover-card-follows">Follows you</span>
                      </Show>
                    </div>
                  </div>
                  {/* Each direction of a block on its own line, as on the profile. */}
                  <Show when={blockWalled(pr())}>
                    <p class="profile-block-note hover-card-block-note">
                      <Show when={youBlock(pr())}>
                        <span>You blocked this account.</span>
                      </Show>
                      <Show when={blocksYou(pr())}>
                        <span>This account is blocking you.</span>
                      </Show>
                    </p>
                  </Show>
                  <Show when={!blockWalled(pr()) && muteNote(pr())}>
                    {(note) => <p class="profile-block-note hover-card-block-note">{note()}</p>}
                  </Show>
                  <Show when={!blockWalled(pr())}>
                  <p class="hover-card-stats">
                    <b>{count(followerCount(pr()))}</b> followers · <b>{count(pr().followsCount)}</b> following
                  </p>
                  <Show when={pr().description}>
                    <p class="hover-card-bio">{pr().description}</p>
                  </Show>
                  </Show>
                </>
              )}
            </Show>
          </div>
          </Suspense>
        </Portal>
      </Show>
    </span>
  )
}
