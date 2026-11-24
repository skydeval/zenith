import {type Client} from '@atproto/lex'
import {upsertProfile} from '@bsky/sdk'

import {uploadBlob} from '#/lib/api/upload-blob'
import {type IdentityAnswer, identityQueryOptions} from '#/horizon/identity/queries'
import {type DisplayMode, type Pronouns} from '#/horizon/identity/parse'
import {savePronouns} from '#/horizon/identity/writes'
import {fetchProfileAlt, type ProfileAltAnswer} from '#/horizon/profile-alt/query'
import {readOwnProfileImageCids, saveProfileAlt} from '#/horizon/profile-alt/write'

import {type ProfileLink} from '#/features/profileLinks/types'

import {app} from '../lexicons'
import {writeLinks} from './profile-links'
import {withSelfLabel} from '../lib/settings-edits'

/*
 * Edit profile's reads and writes, in the order the shared dialog runs them
 * (screens/Profile/Header/EditProfileDialog.tsx):
 * 1. the pronouns record, when the pronouns changed;
 * 2. the profile record, with any new avatar or banner uploaded first and,
 *    for changed pronouns, Bluesky's own short field in its form;
 * 3. the image descriptions, which need the new images' CIDs.
 * Changed links are written just before the profile record (which lists them).
 * Then it waits, until the AppView shows the change.
 */
export type EditClients = {did: string; pdsClient: Client; appviewClient: Client; queryClient: unknown}

export type EditStart = {
  pronouns: IdentityAnswer<Pronouns> | 'error'
  alt: ProfileAltAnswer | 'error'
}

export async function loadEditStart(c: EditClients): Promise<EditStart> {
  const qc = c.queryClient as {fetchQuery: (o: unknown) => Promise<unknown>}
  const [pronouns, alt] = await Promise.all([
    qc.fetchQuery({...identityQueryOptions('pronouns', {did: c.did}), staleTime: 0}).then(
      (a) => a as IdentityAnswer<Pronouns>,
      () => 'error' as const,
    ),
    /* Read from the repo in the page's shared identity queue, which can time out on a busy page: tried again. */
    fetchProfileAlt(c.did, c.queryClient as never)
      .catch(() => new Promise((r) => setTimeout(r, 1200)).then(() => fetchProfileAlt(c.did, c.queryClient as never)))
      .catch(() => 'error' as const),
  ])
  return {pronouns, alt}
}

/** A new image: a data or blob URL and its type; `null` removes it; `undefined` keeps it. */
export type NewImage = {path: string; mime: string} | null | undefined

export type ProfileEdit = {
  displayName: string
  description: string
  avatar: NewImage
  banner: NewImage
  /** Set when the pronouns changed. */
  pronouns?: {previous: IdentityAnswer<Pronouns>; sets: Array<{forms: string[]; from?: number}>; displayMode: DisplayMode; blueskyField: string}
  /** Set when a description changed. */
  alt?: {previous: ProfileAltAnswer; avatar: string; banner: string}
  /** Set when the links changed: the new list and the one read at the start. */
  links?: {next: ProfileLink[]; previous: ProfileLink[]}
}

export async function saveProfileEdit(c: EditClients, before: {avatar?: string; banner?: string}, edit: ProfileEdit, waitMs = 5_000) {
  const writer = {did: c.did, pdsClient: c.pdsClient, queryClient: c.queryClient as never}
  if (edit.pronouns) {
    await savePronouns(writer, edit.pronouns.previous, {sets: edit.pronouns.sets, displayMode: edit.pronouns.displayMode})
  }
  const avatarUpload = edit.avatar ? uploadBlob(c.pdsClient, edit.avatar.path, edit.avatar.mime) : undefined
  const bannerUpload = edit.banner ? uploadBlob(c.pdsClient, edit.banner.path, edit.banner.mime) : undefined
  /* Link records first, so the profile can point at them; removed ones go once it no longer does. */
  const linkWrite = edit.links ? await writeLinks(c.pdsClient, c.did, edit.links.next, edit.links.previous) : undefined
  await c.pdsClient.call(upsertProfile, async (existing) => {
    const next = {...(existing ?? {})} as Record<string, unknown>
    next.displayName = edit.displayName.trimEnd() || undefined
    next.description = edit.description.trimEnd() || undefined
    if (edit.pronouns) next.pronouns = edit.pronouns.blueskyField || undefined
    if (avatarUpload) next.avatar = (await avatarUpload).blob
    else if (edit.avatar === null) next.avatar = undefined
    if (bannerUpload) next.banner = (await bannerUpload).blob
    else if (edit.banner === null) next.banner = undefined
    if (linkWrite) next.links = linkWrite.refs.length ? linkWrite.refs : undefined
    return next as never
  })
  if (linkWrite) await linkWrite.deleteRemoved()
  if (edit.alt) {
    const cids = await readOwnProfileImageCids(writer)
    await saveProfileAlt(writer, edit.alt.previous, {avatar: edit.alt.avatar, banner: edit.alt.banner}, cids)
  }
  /* a few tries until the AppView shows the new name, text and images. */
  const deadline = Date.now() + waitMs
  while (Date.now() < deadline) {
    try {
      const fresh = (await c.appviewClient.call(app.bsky.actor.getProfile, {actor: c.did as never})) as unknown as {
        displayName?: string
        description?: string
        avatar?: string
        banner?: string
      }
      const nameOk = (fresh.displayName ?? '') === edit.displayName.trimEnd() && (fresh.description ?? '') === edit.description.trimEnd()
      const avatarOk = edit.avatar === undefined || (edit.avatar === null ? !fresh.avatar : fresh.avatar !== before.avatar)
      const bannerOk = edit.banner === undefined || (edit.banner === null ? !fresh.banner : fresh.banner !== before.banner)
      if (nameOk && avatarOk && bannerOk) return
    } catch {
      /* Keep trying until the deadline. */
    }
    await new Promise((r) => setTimeout(r, 1_000))
  }
}

export function setSelfLabel(pdsClient: Client, val: string, on: boolean) {
  return pdsClient.call(upsertProfile, (existing) => withSelfLabel(existing as never, val, on) as never)
}
