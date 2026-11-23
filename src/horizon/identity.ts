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
  /** The pronouns read as the shared three answers see them: a record, a proven none, or unknown (undefined). */
  pronounsAnswer?: IdentityAnswer<Pronouns>
  system?: PluralSystem
  front?: PluralFront | null
  members?: {members: Listed[]; partial: boolean}
  /** Engaging members whose records are known, in member-list order. */
  engaging: Array<{rkey: string; member: PluralMember}>
  /** The header's fronters: every engaging member known (deleted ones left out), else undefined. */
  fronting: Array<{rkey: string; member: PluralMember}>
}

/** The fresh-read floor for a profile or hover card, as the shared (30 s). */
const FRESH_MS = 30_000

async function read<T>(qc: QC, kind: string, args: Record<string, string>, fresh: boolean): Promise<IdentityAnswer<T> | undefined> {
  try {
    return (await qc.fetchQuery({...identityQueryOptions(kind, args), ...(fresh ? {staleTime: FRESH_MS} : {})})) as IdentityAnswer<T>
  } catch {
    return undefined
  }
}

export async function loadIdentity(queryClient: unknown, did: string, fresh = true): Promise<Identity> {
  const qc = queryClient as QC
  const [pronouns, system, front, members] = await Promise.all([
    read<Pronouns>(qc, 'pronouns', {did}, fresh),
    read<PluralSystem>(qc, 'system', {did}, fresh),
    read<PluralFront>(qc, 'front', {did}, fresh),
    qc.fetchQuery({...identityQueryOptions('members', {did}), ...(fresh ? {staleTime: FRESH_MS} : {})}).then(
      (m) => m as Identity['members'],
      () => undefined,
    ),
  ])
  const out: Identity = {
    pronouns: pronouns?.kind === 'record' ? pronouns.value : undefined,
    pronounsAnswer: pronouns,
    system: system?.kind === 'record' ? system.value : undefined,
    front: front ? (front.kind === 'record' ? front.value : null) : undefined,
    members,
    engaging: [],
    fronting: [],
  }
  if (out.system && out.front) {
    const ids = [...new Set(out.front.members.filter(isEngaging).map((m) => m.id))].sort()
    const listedById = new Map((members?.members ?? []).map((m) => [m.rkey, m.value]))
    const answers = await Promise.all(ids.map((rkey) => (listedById.has(rkey) ? Promise.resolve({kind: 'record' as const, value: listedById.get(rkey)!}) : read<PluralMember>(qc, 'member', {did, rkey}, false))))
    const order = new Map((members?.members ?? []).map((m, i) => [m.rkey, i]))
    const byOrder = (a: {rkey: string}, b: {rkey: string}) => (order.get(a.rkey) ?? 1e9) - (order.get(b.rkey) ?? 1e9)
    out.engaging = ids.flatMap((rkey, i) => (answers[i]?.kind === 'record' ? [{rkey, member: (answers[i] as {value: PluralMember}).value}] : [])).sort(byOrder)
    /* A member missing from a complete list, or answered none, was deleted: left out. One still unknown holds the whole line. */
    const complete = members && !members.partial
    const held = ids.some((rkey, i) => !answers[i] && !(complete && !listedById.has(rkey)))
    out.fronting = held ? [] : out.engaging
  }
  return out
}
