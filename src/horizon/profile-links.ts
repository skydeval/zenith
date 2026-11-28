import {type BlobRef, type Client, getBlobCidString} from '@atproto/lex'

import {uploadBlob} from '#/lib/api/upload-blob'
import {linksFromRecords} from '#/features/profileLinks/record'
import {type ProfileLink} from '#/features/profileLinks/types'
import {isPaymentUrl, paymentLogoProvider} from '#/horizon/profile-links/payment-domains'
import {getLinkHost, getSupportProvider} from '#/features/profileLinks/providers'

import {app} from '../lexicons'

/*
 * Profile links (app.bsky.actor.link records, listed in order by the
 * profile record's `links`), as the shared features/profileLinks/state.ts
 * reads and writes them, without React Query.
 */

type Ref = {uri: string; cid: string}
const rkeyOf = (uri: string) => uri.split('/').pop()!
const notFound = (e: unknown) => /RecordNotFound|not found|could not locate/i.test(e instanceof Error ? e.message : String(e))

/** The owner's links from their own repo, for editing (saving one back needs its icon blob). */
export async function readOwnLinks(pds: Client, did: string): Promise<ProfileLink[]> {
  let refs: Ref[] | undefined
  try {
    const res = (await pds.get(app.bsky.actor.profile as never, {repo: did} as never)) as unknown as {value: {links?: Ref[]}}
    refs = res.value.links
  } catch (e) {
    if (notFound(e)) return []
    throw e
  }
  const records = await Promise.all(
    (refs ?? []).map(async (ref) => {
      try {
        const res = (await pds.get(app.bsky.actor.link as never, {repo: did, rkey: rkeyOf(ref.uri)} as never)) as unknown as {uri: string; cid: string; value: unknown}
        return {uri: res.uri, cid: res.cid, value: res.value}
      } catch (e) {
        /* The profile can point at a record since deleted. */
        if (notFound(e)) return undefined
        throw e
      }
    }),
  )
  return linksFromRecords(refs, records.filter((r) => r !== undefined))
}

const sameIcon = (a?: BlobRef, b?: BlobRef) => (a && getBlobCidString(a)) === (b && getBlobCidString(b))

/**
 * Writes link records so they match `links`: unchanged ones keep their
 * record, edited ones are rewritten in place, new ones created. Resolves to
 * refs for the profile's `links`, and a cleanup that deletes the removed
 * links' records (run once the profile no longer points at them).
 */
export async function writeLinks(pds: Client, did: string, links: ProfileLink[], existing: ProfileLink[]): Promise<{refs: Ref[]; deleteRemoved: () => Promise<void>}> {
  const before = new Map(existing.flatMap((l) => (l.uri ? [[l.uri, l] as const] : [])))
  const refs = await Promise.all(
    links.map(async (link): Promise<Ref> => {
      const was = link.uri ? before.get(link.uri) : undefined
      if (was?.uri && was.cid && was.url === link.url && was.title === link.title && sameIcon(was.icon, link.icon)) return {uri: was.uri, cid: was.cid}
      const record = {url: link.url, title: link.title, icon: link.icon, createdAt: new Date().toISOString()}
      const res = (
        was?.uri
          ? await pds.put(app.bsky.actor.link as never, record as never, {repo: did, rkey: rkeyOf(was.uri)} as never)
          : await pds.create(app.bsky.actor.link as never, record as never, {repo: did} as never)
      ) as unknown as Ref
      return {uri: res.uri, cid: res.cid}
    }),
  )
  const kept = new Set(refs.map((r) => r.uri))
  const removed = existing.filter((l) => l.uri && !kept.has(l.uri))
  /* A record left behind isn't shown (nothing points at it), so a failed delete doesn't fail the save. */
  const deleteRemoved = async () => {
    await Promise.all(removed.map((l) => pds.delete(app.bsky.actor.link as never, {repo: did, rkey: rkeyOf(l.uri!)} as never).catch(() => {})))
  }
  return {refs, deleteRemoved}
}

const FAVICON_PROXY = 'https://cardyb.bsky.app/v1/favicon?url='

/**
 * A page's title and whether it answers, from Bluesky's link preview
 * service. Never asked about a payment link.
 */
export async function linkMeta(url: string, timeoutMs = 8_000): Promise<{ok: boolean; title?: string}> {
  if (isPaymentUrl(url)) return {ok: true}
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`https://cardyb.bsky.app/v1/extract?url=${encodeURIComponent(url)}`, {signal: controller.signal})
    const body = (await res.json()) as {error?: string; title?: string}
    return body.error || !res.ok ? {ok: false} : {ok: true, title: body.title}
  } catch {
    return {ok: false}
  } finally {
    clearTimeout(timer)
  }
}

/** The page title as a link name: the part before " | " or " - ", cut to a whole word that fits. */
export function suggestTitle(pageTitle: string | undefined, max: number): string {
  const first = (pageTitle ?? '').split(/\s+[|\-\u2013\u2014\u00b7]\s+|:\s+/)[0] ?? ''
  const trimmed = first.trim()
  if (trimmed.length <= max) return trimmed
  const cut = trimmed.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return (space > 0 ? cut.slice(0, space) : cut).trim()
}

/** The words a link shows: its title, "Support on Ko-fi" for a support site, or its site's address. */
export function linkLabel(link: ProfileLink): string {
  if (link.title) return link.title
  const provider = getSupportProvider(link.url)
  return provider ? `Support on ${provider.name}` : getLinkHost(link.url)
}

/**
 * A site's favicon, fetched through cardyb and uploaded to the account's
 * PDS (so it's scanned like any profile image), with a data URI to show
 * until it's saved. Never for a payment link: Horizon sends those nowhere
 * (a payment page can show the account's legal name). Undefined when the
 * site has no usable icon; the link shows a globe.
 */
export async function uploadLinkIcon(pds: Client, url: string): Promise<{icon: BlobRef; previewUrl: string} | undefined> {
  if (isPaymentUrl(url)) return undefined
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8_000)
  let icon: Blob
  try {
    const res = await fetch(`${FAVICON_PROXY}${encodeURIComponent(url)}&fresh=true`, {signal: controller.signal, cache: 'no-store'})
    if (!res.ok || res.headers.get('content-type') !== 'image/png') return undefined
    icon = await res.blob()
  } catch {
    return undefined
  } finally {
    clearTimeout(timeout)
  }
  try {
    const [{blob}, previewUrl] = await Promise.all([
      uploadBlob(pds, icon, 'image/png'),
      new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(r.error)
        r.readAsDataURL(icon)
      }),
    ])
    return {icon: blob as BlobRef, previewUrl}
  } catch {
    return undefined
  }
}

/* the shared bundled support-site logos, by name. */
const LOGOS = import.meta.glob('../../assets/icons/community/*.svg', {query: '?url', import: 'default', eager: true}) as Record<string, string>
export const logoUrl = (name: string) => Object.entries(LOGOS).find(([path]) => path.endsWith(`/${name}.svg`))?.[1]

/**
 * What a link shows beside its name: a support site's logo (drawn as a
 * mask, so it takes the pill's colour), its stored favicon, or nothing
 * (the globe). Payment links never show a favicon, only a bundled logo,
 *.
 */
export function linkIconSrc(link: ProfileLink, did: string | undefined): {src: string; logo: boolean} | undefined {
  const provider = paymentLogoProvider(link.url) ?? getSupportProvider(link.url)
  const logo = provider && logoUrl(provider.logo)
  if (logo) return {src: logo, logo: true}
  if (isPaymentUrl(link.url)) return undefined
  if (link.iconUrl) return {src: link.iconUrl, logo: false}
  if (link.icon && did) return {src: `https://cdn.bsky.app/img/avatar_thumbnail/plain/${did}/${getBlobCidString(link.icon)}@png`, logo: false}
  return undefined
}
