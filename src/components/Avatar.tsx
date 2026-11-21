import {Show} from 'solid-js'

import type {ProfileBasic} from '../types'

/** Decorative: the author's name is always shown beside it. */
export function Avatar(props: {profile: ProfileBasic; size?: number}) {
  const size = () => props.size ?? 40
  const initial = () => (props.profile.displayName?.trim() || props.profile.handle).slice(0, 1).toUpperCase()
  return (
    <span class="avatar" style={{width: `${size()}px`, height: `${size()}px`}} aria-hidden="true">
      <Show when={props.profile.avatar} fallback={<span class="avatar-initial">{initial()}</span>}>
        {(src) => <img src={src()} alt="" width={size()} height={size()} loading="lazy" decoding="async" />}
      </Show>
    </span>
  )
}
