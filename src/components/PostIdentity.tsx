import {For, Show} from 'solid-js'

import {quietLoad} from '../lib/quiet-load'

import {readFronters} from '#/horizon/identity/fronters'
import {formatPronouns, formatSets, fronterSeparator} from '#/horizon/identity/format'
import {type IdentityAnswer, identityQueryOptions} from '#/horizon/identity/queries'
import {type BlobInfo, type PluralMember, type PluralSystem, type Pronouns} from '#/horizon/identity/parse'
import {sanitizeDisplayName} from '#/lib/strings/display-names'

import {useApp} from '../state/api-context'

/*
 * Identity in a post's header:
 * - the post's fronters in place of the display name, each with a dot in
 *   its colour, joined with ", " and " & " (a member that was deleted is
 *   left out; one that hasn't answered holds the whole line, so two
 *   fronters never show as one);
 * - the single fronter's picture in place of the account's;
 * - pronouns after the handle: one fronter's own, none for several (all of
 *   them by name with `full`), else the account's by three
 *   answers: its record (empty sets show nothing), Bluesky's short field
 *   when it proved to have none, nothing while it's unknown.
 * Reads go through the core identity queries, which batch and cache them
 * across a feed.
 */
type QC = {fetchQuery: (o: unknown) => Promise<unknown>}

async function answer<T>(qc: QC, kind: string, args: Record<string, string>): Promise<IdentityAnswer<T> | undefined> {
  try {
    return (await qc.fetchQuery(identityQueryOptions(kind as never, args as never))) as IdentityAnswer<T>
  } catch {
    return undefined
  }
}

export type PostFronter = {rkey: string; member: PluralMember}

/** The fronters that have answered, or null while any is unknown or there's no system. Deleted members are left out. */
export function resolvePostFronters(
  system: IdentityAnswer<PluralSystem> | undefined,
  members: ReadonlyArray<{rkey: string; answer: IdentityAnswer<PluralMember> | undefined}>,
): PostFronter[] | null {
  if (!system || system.kind !== 'record') return null
  const out: PostFronter[] = []
  for (const {rkey, answer: a} of members) {
    if (!a) return null
    if (a.kind === 'record') out.push({rkey, member: a.value})
  }
  return out.length ? out : null
}

/** A post's fronters, or undefined to show the account as it is. */
export function usePostFronters(did: () => string, record: () => unknown) {
  const {bridge} = useApp()
  const fronters = quietLoad(
    () => {
      const ids = readFronters(record())
      return ids?.length ? {did: did(), ids} : undefined
    },
    async ({did, ids}) => {
      const qc = bridge.clients.queryClient as QC
      const [system, ...members] = await Promise.all([
        answer<PluralSystem>(qc, 'system', {did}),
        ...ids.map((rkey) => answer<PluralMember>(qc, 'member', {did, rkey})),
      ])
      return resolvePostFronters(system as IdentityAnswer<PluralSystem> | undefined, ids.map((rkey, i) => ({rkey, answer: members[i] as IdentityAnswer<PluralMember> | undefined}))) ?? undefined
    },
  )
  return fronters
}

export const memberName = (f: PostFronter) => sanitizeDisplayName(f.member.displayName)

/** The CDN picture of a member. */
export function memberImageUrl(did: string, blob: Pick<BlobInfo, 'cid'>, preset: 'avatar_thumbnail' | 'avatar' | 'banner') {
  return `https://cdn.bsky.app/img/${preset}/plain/${did}/${blob.cid}@jpeg`
}

/** The single fronter's picture, when there's one fronter with a picture. */
export function fronterAvatar(did: string, fronters: PostFronter[] | undefined, preset: 'avatar_thumbnail' | 'avatar' = 'avatar_thumbnail') {
  const one = fronters?.length === 1 ? fronters[0]!.member.avatar : undefined
  return one ? memberImageUrl(did, one, preset) : undefined
}

/** A dot in a member's colour (never the text's colour). */
export function MemberSwatch(props: {color?: string; small?: boolean}) {
  return (
    <Show when={props.color}>
      <span class={props.small ? 'name-swatch' : 'member-swatch'} style={{background: props.color}} aria-hidden="true" />
    </Show>
  )
}

/** The fronters' names, drawn: dot, name, separators. Hidden from screen readers; `fronterLabel` says it in words. */
export function FronterNames(props: {fronters: PostFronter[]}) {
  return (
    <span aria-hidden="true">
      <For each={props.fronters}>
        {(f, i) => (
          <>
            {fronterSeparator(i(), props.fronters.length)}
            <MemberSwatch color={f.member.color} small />
            <bdi>{memberName(f)}</bdi>
          </>
        )}
      </For>
    </span>
  )
}

/** The fronters in words for a link's label: "Wren and Sparrow, of The Flock, @flock.example, she/her". */
export function fronterLabel(fronters: PostFronter[], account: {displayName?: string; handle: string}) {
  const single = fronters.length === 1
  const words = fronters.map((f) => {
    const p = single ? '' : formatSets(f.member.pronouns)
    return p ? `${memberName(f)}, ${p}` : memberName(f)
  })
  const names = words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
  const parts = [names]
  const dn = sanitizeDisplayName(account.displayName ?? '').trim()
  if (dn) parts.push(`of ${dn}`)
  parts.push(`@${account.handle}`)
  if (single) {
    const p = formatSets(fronters[0]!.member.pronouns)
    if (p) parts.push(p)
  }
  return parts.join(', ')
}

/** The fronters' pronouns: one fronter's own; for several, nothing, or each by name with `full`. */
export function fronterPronounsText(fronters: readonly PostFronter[], full: boolean) {
  if (fronters.length === 1) return formatSets(fronters[0]!.member.pronouns)
  if (!full) return ''
  return fronters
    .map((f) => {
      const sets = formatSets(f.member.pronouns)
      return sets ? `${memberName(f)} (${sets})` : ''
    })
    .filter(Boolean)
    .join(', ')
}

/** An account's pronouns from its answer: the text to show ('' for nothing). */
export function pronounsFromAnswer(a: IdentityAnswer<Pronouns> | undefined, fallback: string | undefined) {
  if (!a) return ''
  if (a.kind === 'none') return fallback?.trim() ?? ''
  return formatPronouns(a.value) || ''
}

/** An account's pronouns by the three answers. */
export function useAccountPronouns(did: () => string | undefined, fallback: () => string | undefined) {
  const {bridge} = useApp()
  const read = quietLoad(did, (d) => answer<Pronouns>(bridge.clients.queryClient as QC, 'pronouns', {did: d}))
  return () => pronounsFromAnswer(read(), fallback())
}

/** Pronouns after a post's handle: its fronters' when it names any, else the account's. */
export function AuthorPronouns(props: {did: string; fallback?: string; fronters?: PostFronter[]; full?: boolean}) {
  const account = useAccountPronouns(
    () => props.did,
    () => props.fallback,
  )
  const shown = () => (props.fronters ? fronterPronounsText(props.fronters, !!props.full) : account())
  return (
    <Show when={shown()}>
      {(p) => (
        <span class="pronouns post-pronouns">
          <span aria-hidden="true"> · </span>
          {p()}
        </span>
      )}
    </Show>
  )
}
