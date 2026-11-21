/*
 * The other apps exports the app's code uses, declared for the app's
 * typecheck. At build time Vite resolves these to the real files in
 * ./src (see vite.config.ts); the shared typecheck covers
 * those files. Keep each declaration matched to its source. When a source
 * signature changes, this build still runs, so check this file when
 * the shared code's maintainers reports a change to one of them.
 */

declare module '#/lib/lexClient' {
  import type {Agent, AgentOptions, Client, ClientOptions} from '@atproto/lex'
  export function createLexClient(agent: Agent | AgentOptions, options?: ClientOptions): Client
}

declare module '#/features/followingV2/home/api/types' {
  export interface FeedAPIResponse {
    cursor?: string
    startCursor?: string
    feed: unknown[]
  }
  export interface FeedAPI {
    peekLatest(opts?: unknown): Promise<unknown>
    fetch(args: {cursor: string | undefined; since?: string; limit: number; signal?: AbortSignal}): Promise<FeedAPIResponse>
  }
}

declare module '#/features/followingV2/home/api/following' {
  import type {Client} from '@atproto/lex'
  import type {FeedAPI} from '#/features/followingV2/home/api/types'
  export class FollowingFeedAPI implements FeedAPI {
    constructor(args: {client: Client})
    peekLatest(): Promise<unknown>
    fetch(args: {cursor: string | undefined; since?: string; limit: number}): Promise<import('#/features/followingV2/home/api/types').FeedAPIResponse>
  }
}

declare module '#/horizon/private/membership' {
  import type {Client} from '@atproto/lex'
  export type PrivateFeedSource = {did: string; prism: Client; appview: Client}
}

declare module '#/horizon/private/feed/timeline-merge' {
  import type {FeedAPI} from '#/features/followingV2/home/api/types'
  import type {PrivateFeedSource} from '#/horizon/private/membership'
  export function withPrivateTimeline(feedDesc: string, source: PrivateFeedSource | undefined, api: FeedAPI): FeedAPI
}

declare module '#/horizon/routing/current-clients' {
  import type {Client} from '@atproto/lex'
  export type CurrentClients = {
    did: string
    handle: string
    pdsUrl: string | undefined
    pdsClient: Client
    prismClient: Client
    appviewClient: Client
    chatClient?: Client
    /** A @tanstack/query-core QueryClient. */
    queryClient?: unknown
  }
  export function publishCurrentClients(next: CurrentClients): void
  export function clearCurrentClients(published?: CurrentClients): void
}

declare module '#/horizon/routing/features' {
  export function servesFeature(feature: string, did?: string): boolean
  export function subscribePrismFeatures(listener: () => void): () => void
}

declare module '#/horizon/routing/membership' {
  import type {Client} from '@atproto/lex'
  export function isPrivateMember(did: string | undefined): did is string
  export function subscribeMembership(listener: () => void): () => void
  export function startMembershipProbe(did: string, prismClient: Client): () => void
}

declare module '#/horizon/routing/prism' {
  import type {Client} from '@atproto/lex'
  export function getPrismClient(pdsClient: Client): Client
}

declare module '#/horizon/switches' {
  export const PRIVATE_READING: boolean
}

declare module '#/horizon/private/uri' {
  export const PP_COLLECTION: string
  export function isPrivatePostUri(uri: string | undefined): boolean
}
