/*
 * Saving a picture. Bluesky's image server (cdn.bsky.app) lets no other
 * site read its pictures, so they can't be fetched to save; its own
 * `download` preset sends the JPEG as a file to save (named <cid>.jpg), so
 * following that link downloads it.
 */
const CDN_PRESET = /(\/img\/)(default|avatar_thumbnail|avatar|banner|feed_fullsize|feed_thumbnail|download)(\/)/

/** The image server's download link for a picture of its; undefined for others. */
export const cdnDownloadUrl = (src: string) => (src.startsWith('https://cdn.bsky.app/img/') ? src.replace(CDN_PRESET, '$1download$3') : undefined)

/** `<cid>.jpg`, the name the download preset gives. */
export const savedName = (src: string) => `${(src.split(/[?#]/)[0]!.split('/').pop() ?? '').split('@')[0]!.replace(/[^A-Za-z0-9_-]/g, '') || 'image'}.jpg`
