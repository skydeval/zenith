/*
 * the shared Umbrae modules (hidden posts in groups), as the app's
 * client imports them in place. Checked by the shared typecheck; these
 * declare only what Zenith uses.
 */

declare module '#/horizon/umbrae/switch' {
  export const UMBRAE_BUILD: boolean
}

declare module '#/horizon/umbrae/scopes' {
  export const UMBRAE_SCOPES: readonly string[]
  export function withUmbraeScopes(base: string): string
  export function hasUmbraeScopes(granted: string | undefined): boolean
  export function hasUmbraeAccountScopes(granted: string | undefined): boolean
}

declare module '#/horizon/umbrae/sign-in' {
  export function signInScope(identifier: string): Promise<string>
}

declare module '#/horizon/umbrae/gate' {
  import type {Client} from '@atproto/lex'
  export function umbraeGranted(did: string, pdsClient: Client): Promise<boolean>
  export function umbraeAccountsGranted(did: string, pdsClient: Client): Promise<boolean>
  export function prismServesUmbrae(did: string | undefined): boolean
}

declare module '#/horizon/umbrae/delegations' {
  export type PutDelegationsOutput = {results: {space: string; status: string}[]; wanted: string[]; callAgainBy: string}
  export type DelegationEnv = {
    putDelegations(delegations: {space: string; token: string}[]): Promise<PutDelegationsOutput>
    getDelegationToken(space: string): Promise<string>
    now(): number
  }
  export class Delegator {
    constructor(env: DelegationEnv)
    needs(space: string): void
    run(): Promise<number>
  }
  export type ForegroundEnv = {isForeground(): boolean; subscribe(listener: () => void): () => void}
  export function startDelegations(delegator: Delegator, foreground: ForegroundEnv): () => void
}

declare module '#/horizon/umbrae/handoff' {
  import type {Client} from '@atproto/lex'
  export function connectHandoff(next: ((pdsClient: Client, space: string) => void) | undefined): void
  export function handToPrism(pdsClient: Client, space: string): void
}

declare module '#/horizon/umbrae/prism' {
  import type {Client} from '@atproto/lex'
  export const UMBRAE_METHODS: Record<string, string> & {putDelegations: string}
  export class UmbraeCallError extends Error {
    readonly status: number
    readonly error: string | undefined
    get notEnabled(): boolean
  }
  export type CallInit = {method: 'GET'; params?: Record<string, string>} | {method: 'POST'; body: unknown}
  export function umbraeCall<T>(pdsClient: Client, lxm: string, init: CallInit): Promise<T>
}

declare module '#/horizon/umbrae/protocol' {
  import type {Client} from '@atproto/lex'
  export function getDelegationToken(pds: Client, space: string): Promise<string>
}

declare module '#/horizon/umbrae/rules/uri' {
  export type UriError =
    | 'NotSpaceUri'
    | 'LegacyForm'
    | 'BadShape'
    | 'QueryOrFragment'
    | 'InvalidAuthority'
    | 'InvalidSpaceType'
    | 'InvalidSkey'
    | 'InvalidAuthor'
    | 'InvalidCollection'
    | 'InvalidRkey'
  export type Result<T, E> = {ok: true; value: T} | {ok: false; error: E}
  export class SpaceRef {
    readonly authority: string
    readonly spaceType: string
    readonly skey: string
    static parse(input: string): Result<SpaceRef, UriError>
    toString(): string
  }
  export class SpaceRecordUri {
    readonly space: SpaceRef
    readonly author: string
    readonly collection: string
    readonly rkey: string
    static parse(input: string): Result<SpaceRecordUri, UriError>
    toString(): string
  }
  export function isSpaceUri(input: string): boolean
  export function containsSpaceUri(text: string): boolean
  export function upgradeLegacy(input: string): string | undefined
}

declare module '#/horizon/umbrae/rules/space' {
  import type {Result, SpaceRef, UriError} from '#/horizon/umbrae/rules/uri'
  export function onlyMeSpace(author: string): Result<SpaceRef, UriError>
}

declare module '#/horizon/umbrae/exemptions' {
  import type {Client} from '@atproto/lex'
  export function loadExemptions(pds: Client, did: string): Promise<void>
  export function withLabelExemptions<A>(agent: A): A
}

declare module '#/horizon/umbrae/lists' {
  import type {Client} from '@atproto/lex'
  export function loadHiddenLists(pds: Client, did: string): Promise<void>
}

declare module '#/horizon/umbrae/followers' {
  import type {Client} from '@atproto/lex'
  import type {SpaceRef} from '#/horizon/umbrae/rules/uri'
  export function getFollowersGroup(pdsClient: Client, did: string): Promise<SpaceRef | undefined>
}

declare module '#/horizon/umbrae/timeline' {
  import type {FeedAPI} from '#/features/followingV2/home/api/types'
  export function withHiddenTimeline(feedDesc: string, api: FeedAPI): FeedAPI
  export function prewarmHiddenTimeline(): void
  export function resetHiddenTimeline(): void
  export function onHiddenTimelineLanded(listener: () => void): () => void
}

declare module '#/horizon/umbrae/post-uri' {
  export function isHiddenPostUri(uri: string | undefined): boolean
  export function hiddenPostParts(uri: string | undefined): {author: string; rkey: string} | undefined
  export function isHiddenDisplay(uri: string | undefined): boolean
  export function isHiddenPostPath(path: string): boolean
}
