import {Show} from 'solid-js'

import {moderateProfileView} from '../lib/moderation'
import type {ProfileBasic} from '../types'
import {HoverCard} from './HoverCard'

/*
 * Decorative: the author's name is always shown beside it. Blurred when
 * moderation says so. A person's avatar (not a feed's or a list's) shows
 * their profile card when the pointer rests on it; `noCard` for the places
 * that already are the profile.
 */
export function Avatar(props: {profile: ProfileBasic; size?: number; noCard?: boolean}) {
  const person = () => !props.noCard && props.profile.did.startsWith('did:')
  return (
    <Show when={person()} fallback={<AvatarImage profile={props.profile} size={props.size} />}>
      <HoverCard actor={props.profile.did} class="avatar-card">
        <AvatarImage profile={props.profile} size={props.size} />
      </HoverCard>
    </Show>
  )
}

function AvatarImage(props: {profile: ProfileBasic; size?: number}) {
  const size = () => props.size ?? 40
  const initial = () => (props.profile.displayName?.trim() || props.profile.handle).slice(0, 1).toUpperCase()
  return (
    <span
      class="avatar"
      classList={{'avatar-blur': moderateProfileView(props.profile).blurAvatar}}
      style={{width: `${size()}px`, height: `${size()}px`}}
      aria-hidden="true"
    >
      <Show when={props.profile.avatar} fallback={<span class="avatar-initial">{initial()}</span>}>
        {(src) => <img src={src()} alt="" width={size()} height={size()} loading="lazy" decoding="async" />}
      </Show>
    </span>
  )
}
