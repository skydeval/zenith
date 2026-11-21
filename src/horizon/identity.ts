import {type IdentityAnswer, identityQueryOptions} from '#/horizon/identity/queries'
import {isEngaging, type PluralFront, type PluralMember, type PluralSystem, type Pronouns} from '#/horizon/identity/parse'

/*
 * An account's Horizon identity, read with the shared identity queries
 * (horizon/identity/queries: prism's batched reads, or the account's own
 * repo), as the shared usePluralProfile combines them: pronouns, the plural
 * system, its front and members, and the members fronting now. Anything
 * not answered reads as stock, so a plural account never shows as one
 * person while a member loads.
 */
type QC = {fetchQuery: (o: unknown) => Promise<unknown>}
type Listed = {rkey: string; value: PluralMember}

export type Identity = {
  pronouns?: Pronouns
  system?: PluralSystem
  front?: PluralFront | null
  members?: {members: Listed[]; partial: boolean}
  /** Engaging members, in member-list order, all answered; empty when any isn't. */
  fronting: Array<{rkey: string; member: PluralMember}>
}

async function read<T>(qc: QC, kind: string, args: Record<string, string>): Promise<IdentityAnswer<T> | undefined> {
  try {
    return (await qc.fetchQuery(identityQueryOptions(kind, args))) as IdentityAnswer<T>
  } catch {
    return undefined
  }
}

export async function loadIdentity(queryClient: unknown, did: string): Promise<Identity> {
  const qc = queryClient as QC
  const [pronouns, system, front, members] = await Promise.all([
    read<Pronouns>(qc, 'pronouns', {did}),
    read<PluralSystem>(qc, 'system', {did}),
    read<PluralFront>(qc, 'front', {did}),
    qc.fetchQuery(identityQueryOptions('members', {did})).then(
      (m) => m as Identity['members'],
      () => undefined,
    ),
  ])
  const out: Identity = {
    pronouns: pronouns?.kind === 'record' ? pronouns.value : undefined,
    system: system?.kind === 'record' ? system.value : undefined,
    front: front ? (front.kind === 'record' ? front.value : null) : undefined,
    members,
    fronting: [],
  }
  if (out.system && out.front) {
    const ids = [...new Set(out.front.members.filter(isEngaging).map((m) => m.id))].sort()
    const answers = await Promise.all(ids.map((rkey) => read<PluralMember>(qc, 'member', {did, rkey})))
    if (answers.every((a) => a?.kind === 'record')) {
      const order = new Map((out.members?.members ?? []).map((m, i) => [m.rkey, i]))
      out.fronting = ids
        .map((rkey, i) => ({rkey, member: (answers[i] as {value: PluralMember}).value}))
        .sort((a, b) => (order.get(a.rkey) ?? 1e9) - (order.get(b.rkey) ?? 1e9))
    }
  }
  return out
}
