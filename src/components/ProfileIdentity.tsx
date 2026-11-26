import {createResource, createSignal, For, type Resource, Show} from 'solid-js'

import {formatFrontState, formatMemberLabel, formatSets} from '#/horizon/identity/format'
import {isEngaging, type PluralFront} from '#/horizon/identity/parse'
import {sanitizeDisplayName} from '#/lib/strings/display-names'

import {type Identity, loadIdentity} from '../horizon/identity'
import {useApp} from '../state/api-context'
import {Dialog} from './Dialog'
import {MemberSwatch, memberImageUrl, pronounsFromAnswer} from './PostIdentity'

/*
 * A profile's Horizon identity, under the handle:
 * - pronouns: with one member fronting, that member's; else the account's
 *   by the three answers (its record, Bluesky's field when it has none,
 *   nothing while unknown);
 * - for a plural system, its badge (name, else collective noun, else
 *   "Plural system", and the member count), which opens the member list
 *   (not in a hover card);
 * - the front indicator: the state or "Nobody fronting", the members in
 *   front other than the header's single fronter (with pronouns, and a
 *   status when not engaging), and the comment. On your own profile it's a
 *   button that opens the front switcher ("Set front" / "Change front"
 *   when there's nothing to show).
 */
const MIDDLE_DOT = ' · '

function label(text: unknown): string {
  if (!text) return ''
  if (typeof text === 'string') return text
  const d = text as {message?: string; id?: string}
  return d.message ?? d.id ?? ''
}

/** An account's identity, read fresh (as a profile or hover card reads it). */
export function useIdentity(did: () => string | undefined) {
  const {bridge} = useApp()
  const [identity, {refetch}] = createResource(did, (d) => loadIdentity(bridge.clients.queryClient, d))
  return {identity, refetch}
}

const readOf = (r: Resource<Identity>) => (r.error ? undefined : r())

function memberCountText(id: Identity) {
  const reported = id.system?.memberCount?.trim()
  if (reported) return /^\d+$/.test(reported) ? `${reported} ${reported === '1' ? 'member' : 'members'}` : `Members: ${reported}`
  const list = id.members
  if (!list?.members.length) return undefined
  const n = list.members.length
  return `${n} ${n === 1 ? 'member' : 'members'}${list.partial ? ' and more' : ''}`
}

export function ProfileIdentity(props: {
  did: string
  blueskyPronouns?: string
  /** Pronouns to show instead (the Umbrae face's); '' shows none. */
  pronouns?: string
  /** Already loaded by the profile (so its header can use the fronters too); else read here. */
  identity?: Resource<Identity>
  /** In a hover card: the badge isn't a button. */
  card?: boolean
  /** Across a block: the pronouns and nothing else (no system badge, front or members). */
  pronounsOnly?: boolean
  /** Your own profile: the front indicator opens the front switcher, the member list can edit. */
  onChangeFront?: () => void
  onEditPlurality?: () => void
}) {
  const own = props.identity ? undefined : useIdentity(() => props.did)
  const id = () => readOf(props.identity ?? own!.identity)
  const [members, setMembers] = createSignal(false)
  const single = () => (id()?.fronting.length === 1 ? id()!.fronting[0] : undefined)
  const pronouns = () => {
    if (props.pronouns !== undefined) return props.pronouns || undefined
    const one = single()
    if (one) return formatSets(one.member.pronouns)
    return pronounsFromAnswer(id()?.pronounsAnswer, props.blueskyPronouns)
  }
  const badgeText = () => {
    const sys = id()?.system
    const name = sys?.name?.trim() || sys?.collectiveNoun?.trim() || 'Plural system'
    const count = id() ? memberCountText(id()!) : undefined
    return count ? `${name}${MIDDLE_DOT}${count}` : name
  }
  return (
    <div class="profile-identity">
      <Show when={pronouns()}>
        {(p) => (
          <span class="pronouns">
            <span class="sr">Pronouns: </span>
            {p()}
          </span>
        )}
      </Show>
      <Show when={!props.pronounsOnly && id()?.system}>
        {(sys) => (
          <>
            <Show when={!props.card} fallback={<span class="pill identity-badge">{badgeText()}</span>}>
              <button type="button" class="pill identity-badge" onClick={() => setMembers(true)} aria-haspopup="dialog" aria-label={`${badgeText()}. Show members`}>
                {badgeText()}
              </button>
            </Show>
            <FrontIndicator identity={id()!} onPress={props.onChangeFront} />
            <Show when={!props.card}>
              <Dialog open={members()} onClose={() => setMembers(false)} title={sys().name?.trim() || 'Members'} description={sys().description?.trim()}>
                <Show when={props.onChangeFront || props.onEditPlurality}>
                  <div class="member-list-actions">
                    <Show when={props.onChangeFront}>
                      <button
                        type="button"
                        class="btn"
                        onClick={() => {
                          setMembers(false)
                          props.onChangeFront!()
                        }}
                      >
                        Change front
                      </button>
                    </Show>
                    <Show when={props.onEditPlurality}>
                      <button
                        type="button"
                        class="btn"
                        onClick={() => {
                          setMembers(false)
                          props.onEditPlurality!()
                        }}
                      >
                        Edit
                      </button>
                    </Show>
                  </div>
                </Show>
                <MemberList did={props.did} identity={id()!} />
                <div class="dialog-actions">
                  <button type="button" class="btn" onClick={() => setMembers(false)}>
                    Close
                  </button>
                </div>
              </Dialog>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}

/** The front's members the indicator lists: every front member known, but the header's single fronter. */
function indicatorMembers(id: Identity, front: PluralFront) {
  const byRkey = new Map(id.engaging.map((f) => [f.rkey, f]))
  for (const m of id.members?.members ?? []) if (!byRkey.has(m.rkey)) byRkey.set(m.rkey, {rkey: m.rkey, member: m.value})
  const skip = id.fronting.length === 1 ? id.fronting[0]!.rkey : undefined
  const seen = new Set<string>()
  return [...front.members]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .flatMap((entry) => {
      if (entry.id === skip || seen.has(entry.id)) return []
      seen.add(entry.id)
      const f = byRkey.get(entry.id)
      return f ? [{fronter: f, status: isEngaging(entry) ? undefined : entry.status?.trim()}] : []
    })
}

function FrontIndicator(props: {identity: Identity; onPress?: () => void}) {
  const front = () => props.identity.front
  const state = () => label(formatFrontState(front()?.state ?? undefined))
  const comment = () => front()?.comment?.trim()
  const nobody = () => !!front() && front()!.members.length === 0
  const members = () => (front() && !nobody() ? indicatorMembers(props.identity, front()!) : [])
  const empty = () => !nobody() && !state() && !comment() && members().length === 0
  const words = () =>
    [
      nobody() ? 'Front: nobody fronting' : state() ? `Front: ${state()}` : 'Front',
      ...members().map(({fronter, status}) => [sanitizeDisplayName(fronter.member.displayName), formatSets(fronter.member.pronouns), status].filter(Boolean).join(', ')),
      comment(),
    ]
      .filter(Boolean)
      .join('. ')
  const content = () => (
    <span class="front-indicator-content" aria-hidden={props.onPress ? 'true' : undefined}>
      <Show when={nobody()} fallback={<Show when={state()}>{(s) => <b class="front-state">{s()}</b>}</Show>}>
        <b class="front-state">Nobody fronting</b>
      </Show>
      <For each={members()}>
        {({fronter, status}, i) => {
          const extra = [formatSets(fronter.member.pronouns), status].filter(Boolean).join(', ')
          return (
            <>
              <Show when={i() > 0 || nobody() || state()}>
                <span class="muted" aria-hidden="true">
                  {' · '}
                </span>
              </Show>
              <span class="front-member">
                <MemberSwatch color={fronter.member.color} small />
                <bdi>{formatMemberLabel(fronter.member)}</bdi>
                <Show when={extra}>
                  <span class="muted"> {extra}</span>
                </Show>
              </span>
            </>
          )
        }}
      </For>
      <Show when={comment()}>{(c) => <span class="front-comment">{c()}</span>}</Show>
    </span>
  )
  return (
    <Show
      when={props.onPress}
      fallback={
        <Show when={front() && !empty()}>
          <p class="front-indicator">
            {/* Said before the drawn state and names (an aria-label on a paragraph isn't read). */}
            <span class="sr">Front: </span>
            {content()}
          </p>
        </Show>
      }
    >
      {(press) => (
        <Show
          when={front() && !empty()}
          fallback={
            <button type="button" class="btn front-trigger" onClick={press()} aria-label={front() === null ? 'Set front: choose who’s fronting' : 'Change front: choose who’s fronting'}>
              {front() === null ? 'Set front' : 'Change front'}
            </button>
          }
        >
          <button type="button" class="front-indicator front-indicator-btn" onClick={press()} aria-label={`${words()}. Change who’s fronting`}>
            {content()}
          </button>
        </Show>
      )}
    </Show>
  )
}

/** The member list: picture, emoji, colour, name, pronouns, in front (and status), roles, types, age, proxy, description. */
function MemberList(props: {did: string; identity: Identity}) {
  const list = () => props.identity.members
  const inFront = () => {
    const m = new Map<string, string | undefined>()
    for (const e of props.identity.front?.members ?? []) m.set(e.id, isEngaging(e) ? undefined : e.status)
    return m
  }
  return (
    <Show when={list()} fallback={<p class="muted">Members couldn’t be loaded right now.</p>}>
      {(l) => (
        <Show when={l().members.length} fallback={<p class="muted">No members listed.</p>}>
          <ul class="member-cards">
            <For each={l().members}>
              {(m) => {
                const v = m.value
                const details = [
                  v.roles?.length ? `Roles: ${v.roles.join(', ')}` : '',
                  v.memberTypes?.length ? `Member types: ${v.memberTypes.join(', ')}` : '',
                  v.agePresentation?.trim() ? `Age presentation: ${v.agePresentation.trim()}` : '',
                ].filter(Boolean)
                const proxyName = v.proxy ? l().members.find((x) => x.rkey === v.proxy!.id)?.value.displayName : undefined
                const proxy = v.proxy ? [proxyName ? `Speaks through ${sanitizeDisplayName(proxyName)}` : 'Speaks through another member', v.proxy.note?.trim()].filter(Boolean).join(' – ') : ''
                const status = () => inFront().get(m.rkey)?.trim()
                return (
                  <li class="member-card">
                    <span class="member-card-pic" aria-hidden="true">
                      <Show when={v.avatar} fallback={<span class="member-card-initial" style={{background: v.color ?? undefined}}>{(v.displayName.trim() || '?').slice(0, 1).toUpperCase()}</span>}>
                        {(b) => <img src={memberImageUrl(props.did, b(), 'avatar_thumbnail')} alt="" loading="lazy" />}
                      </Show>
                    </span>
                    <div class="member-card-body">
                      <p class="member-card-name">
                        <MemberSwatch color={v.color} small />
                        <b>
                          <bdi>{formatMemberLabel(v)}</bdi>
                        </b>
                        <Show when={formatSets(v.pronouns)}>{(p) => <span class="muted"> {p()}</span>}</Show>
                        <Show when={inFront().has(m.rkey)}>
                          <span class="pill member-front">{status() ? `In front: ${status()}` : 'In front'}</span>
                        </Show>
                      </p>
                      <For each={details}>{(d) => <p class="member-card-detail">{d}</p>}</For>
                      <Show when={proxy}>
                        <p class="member-card-detail">{proxy}</p>
                      </Show>
                      <Show when={v.description?.trim()}>{(d) => <p class="member-card-desc">{d()}</p>}</Show>
                    </div>
                  </li>
                )
              }}
            </For>
          </ul>
          <Show when={l().partial}>
            <p class="muted">And more</p>
          </Show>
        </Show>
      )}
    </Show>
  )
}
