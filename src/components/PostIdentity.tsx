import {createResource, Show} from 'solid-js'

import {readFronters} from '#/horizon/identity/fronters'
import {formatFronterNames, formatMemberLabel, formatPronouns} from '#/horizon/identity/format'
import {type IdentityAnswer, identityQueryOptions} from '#/horizon/identity/queries'
import {type PluralMember, type PluralSystem, type Pronouns} from '#/horizon/identity/parse'

import {useApp} from '../state/api-context'

/*
 * Identity in a post's header: the post's fronters
 * in place of the display name (only when the author is a plural system and
 * every named member is answered, so two fronters never show as one), and
 * the author's pronouns after the handle (Horizon's sets, else Bluesky's
 * short field). Reads go through the shared identity queries, which batch and
 * cache them across a feed.
 */
type QC = {fetchQuery: (o: unknown) => Promise<unknown>}

async function answer<T>(qc: QC, kind: string, args: Record<string, string>): Promise<IdentityAnswer<T> | undefined> {
  try {
    return (await qc.fetchQuery(identityQueryOptions(kind, args))) as IdentityAnswer<T>
  } catch {
    return undefined
  }
}

export function useFronterNames(did: () => string, record: () => unknown) {
  const {bridge} = useApp()
  const [names] = createResource(
    () => {
      const ids = readFronters(record())
      return ids ? {did: did(), ids} : undefined
    },
    async ({did, ids}) => {
      const qc = bridge.clients.queryClient as QC
      const system = await answer<PluralSystem>(qc, 'system', {did})
      if (system?.kind !== 'record') return undefined
      const members = await Promise.all(ids.map((rkey) => answer<PluralMember>(qc, 'member', {did, rkey})))
      if (!members.every((m) => m?.kind === 'record')) return undefined
      return formatFronterNames(members.map((m) => formatMemberLabel((m as {value: PluralMember}).value)))
    },
  )
  return () => (names.error ? undefined : names())
}

export function AuthorPronouns(props: {did: string; fallback?: string}) {
  const {bridge} = useApp()
  const [pronouns] = createResource(
    () => props.did,
    async (did) => {
      const a = await answer<Pronouns>(bridge.clients.queryClient as QC, 'pronouns', {did})
      return a?.kind === 'record' ? formatPronouns(a.value) : undefined
    },
  )
  const shown = () => (pronouns.error ? undefined : pronouns()) || props.fallback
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
