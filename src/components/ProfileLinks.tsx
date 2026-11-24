import {createSignal, For, Show} from 'solid-js'

import {getLinkHost} from '#/features/profileLinks/providers'
import {filterModeratedLinkViews, linksFromProfileView} from '#/features/profileLinks/record'
import {type ProfileLink} from '#/features/profileLinks/types'

import {moderationOpts} from '../horizon/moderation'
import {linkIconSrc} from '../horizon/profile-links'
import type {ProfileDetailed} from '../types'
import {GlobeIcon} from './Icons'

/*
 * A profile's links (payment pages, other sites), under the bio: each its
 * icon and name, opening in a new tab. Links a label would hide for this
 * viewer aren't shown, and none show until moderation settings load, so a
 * hidden one never flashes in.
 */
export function LinkIcon(props: {link: ProfileLink; did?: string}) {
  const [failed, setFailed] = createSignal(false)
  const icon = () => linkIconSrc(props.link, props.did)
  return (
    <Show when={!failed() && icon()} fallback={<GlobeIcon />}>
      {(i) => <img class="profile-link-icon" classList={{logo: i().logo}} src={i().src} alt="" onError={() => setFailed(true)} />}
    </Show>
  )
}

export function ProfileLinks(props: {profile: ProfileDetailed}) {
  const links = () => {
    const opts = moderationOpts()
    if (!opts) return []
    return linksFromProfileView(filterModeratedLinkViews(props.profile.links, opts))
  }
  return (
    <Show when={links().length}>
      <ul class="profile-links" aria-label="Links">
        <For each={links()}>
          {(link) => {
            const host = getLinkHost(link.url)
            const name = link.title || host
            return (
              <li>
                <a class="profile-link" href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc" title={link.url}>
                  <LinkIcon link={link} />
                  <span class="profile-link-name">{name}</span>
                  <span class="sr">
                    {name !== host ? `, ${host}` : ''} (opens in a new tab)
                  </span>
                </a>
              </li>
            )
          }}
        </For>
      </ul>
    </Show>
  )
}
