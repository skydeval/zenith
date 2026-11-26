import {createSignal, For, type JSX, Show} from 'solid-js'

import {getLinkHost, getSupportProvider} from '#/features/profileLinks/providers'
import {filterModeratedLinkViews, linksFromProfileView} from '#/features/profileLinks/record'
import {type ProfileLink} from '#/features/profileLinks/types'

import {moderationOpts} from '../horizon/moderation'
import {linkIconSrc, linkLabel, logoUrl} from '../horizon/profile-links'
import type {ProfileDetailed} from '../types'
import {GlobeIcon} from './Icons'

/*
 * Profile links: a button with the site's icon and
 * its name. Links to support sites (Ko-fi, Patreon and the like) are the
 * green support button with the site's logo.
 */

/** A support site's logo, in the colour of the text around it (the SVG is a mask). */
export function SiteLogo(props: {name: string; class?: string}) {
  return (
    <Show when={logoUrl(props.name)} fallback={<GlobeIcon />}>
      {(src) => <span class={`site-logo ${props.class ?? ''}`} style={{'--logo': `url("${src()}")`} as JSX.CSSProperties} aria-hidden="true" />}
    </Show>
  )
}

export function LinkIcon(props: {link: ProfileLink; did?: string}) {
  const [failed, setFailed] = createSignal(false)
  const icon = () => linkIconSrc(props.link, props.did)
  return (
    <Show when={!failed() && icon()} fallback={<GlobeIcon />}>
      {(i) =>
        i().logo ? (
          <span class="site-logo" style={{'--logo': `url("${i().src}")`} as JSX.CSSProperties} aria-hidden="true" />
        ) : (
          <img class="profile-link-icon" src={i().src} alt="" onError={() => setFailed(true)} />
        )
      }
    </Show>
  )
}

/** A link's look: icon and words, green for a support site. `as`: a link that opens it, or a button. */
export function LinkPill(props: {
  link: ProfileLink
  did?: string
  as: 'a' | 'button'
  label?: string
  onClick?: (e: MouseEvent) => void
  ref?: (el: HTMLElement) => void
  extra?: JSX.Element
}) {
  const support = () => !!getSupportProvider(props.link.url)
  const words = () => linkLabel(props.link)
  const inner = () => (
    <>
      <LinkIcon link={props.link} did={props.did} />
      <span class="profile-link-name">{words()}</span>
    </>
  )
  return props.as === 'a' ? (
    <a class="profile-link" classList={{support: support()}} href={props.link.url} target="_blank" rel="noopener noreferrer nofollow ugc" title={props.link.url}>
      {inner()}
      <span class="sr">
        {words() !== getLinkHost(props.link.url) ? `, ${getLinkHost(props.link.url)}` : ''} (opens in a new tab)
      </span>
    </a>
  ) : (
    <button type="button" ref={props.ref} class="profile-link" classList={{support: support()}} aria-label={props.label} onClick={(e) => props.onClick?.(e)}>
      {inner()}
      {props.extra}
    </button>
  )
}

/*
 * A profile's links under the bio, opening in a new tab. Links a label
 * would hide for this viewer aren't shown, and none show until moderation
 * settings load, so a hidden one never flashes in.
 */
export function ProfileLinks(props: {profile: ProfileDetailed}) {
  const links = () => {
    const opts = moderationOpts()
    if (!opts) return []
    return linksFromProfileView(filterModeratedLinkViews(props.profile.links, opts))
  }
  return <ProfileLinkList links={links()} did={props.profile.did} />
}

/** Links already checked (the Umbrae face's, say), drawn as the profile's are. */
export function ProfileLinkList(props: {links: ProfileLink[]; did: string}) {
  return (
    <Show when={props.links.length}>
      <ul class="profile-links" aria-label="Links">
        <For each={props.links}>
          {(link) => (
            <li>
              <LinkPill link={link} did={props.did} as="a" />
            </li>
          )}
        </For>
      </ul>
    </Show>
  )
}
