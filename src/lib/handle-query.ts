/*
 * Whether what's typed in search could be an exact account: a handle
 * (with or without its @) or a DID. Then the dropdown looks that account
 * up directly and puts it first, since typeahead doesn't always rank an
 * exact handle at the top.
 */
const HANDLE = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i
const DID = /^did:(plc|web):[a-zA-Z0-9._:%-]+$/

export function exactActor(q: string): string | undefined {
  const t = q.trim().replace(/^@/, '')
  if (DID.test(t)) return t
  if (HANDLE.test(t) && /\.[a-z]{2,}$/i.test(t)) return t.toLowerCase()
  return undefined
}

/**
 * The accounts matching what's typed, as Search's dropdown finds them:
 * the typeahead (which leaves out blocks either way), with an exact handle
 * or DID looked up directly and put first. So a blocked account only turns
 * up once its whole handle is typed.
 */
export async function suggestActors<T extends {did: string}>(
  call: (nsid: unknown, params: unknown) => Promise<unknown>,
  nsids: {getProfile: unknown; typeahead: unknown},
  term: string,
  limit = 8,
): Promise<T[]> {
  if (!term.trim()) return []
  const exact = exactActor(term)
  const [found, list] = await Promise.all([
    exact ? call(nsids.getProfile, {actor: exact}).catch(() => undefined) : Promise.resolve(undefined),
    call(nsids.typeahead, {q: term.trim().replace(/^@/, ''), limit}).catch(() => ({actors: []})),
  ])
  return withExactFirst(found as T | undefined, ((list as {actors?: T[]}).actors ?? []) as T[]).slice(0, limit)
}

/** The exact account first, then the typeahead's, each account once. */
export function withExactFirst<T extends {did: string}>(exact: T | undefined, others: T[]): T[] {
  return exact ? [exact, ...others.filter((o) => o.did !== exact.did)] : others
}
