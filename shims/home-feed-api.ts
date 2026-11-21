/*
 * `#/features/followingV2/home/api/home` for the timeline merge, which imports
 * only this marker from it. The real module pulls in the stock app's feed
 * preferences, analytics and storage. Keep this identical to the original:
 * only `post.uri` is ever compared.
 */
export const FALLBACK_MARKER_POST = {
  post: {
    uri: 'fallback-marker-post',
    cid: 'fake',
    record: {},
    author: {did: 'did:fake', handle: 'fake.com'},
    indexedAt: new Date().toISOString(),
  },
} as const
