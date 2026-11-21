import {type Client, Client as LexClient} from '@atproto/lex'
import {getPreferences} from '@bsky/sdk'
import {interpretLabelValueDefinitions, type ModerationOpts} from '@bsky/sdk/moderation'
import {createRoot, createSignal} from 'solid-js'

import {fetchMemberLabelerImage, fetchMemberLabelers, fetchMemberLabels} from '#/horizon/member-labelers/api'
import {connectMemberLabels, dropMemberLabels} from '#/horizon/member-labelers/labels'
import {withMemberLabelers} from '#/horizon/member-labelers/moderation'
import {
  clearMemberLabelers,
  getMemberLabelers,
  getMemberLabelersSnapshot,
  hasMemberLabelers,
  loadMemberLabelers,
  refreshMemberLabelers,
  subscribeMemberLabelers,
} from '#/horizon/member-labelers/store'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'
import {isPrivateMember, subscribeMembership} from '#/horizon/routing/membership'
import {DEFAULT_LOGGED_OUT_LABEL_PREFERENCES} from '#/state/queries/preferences/const'
import {applyLabelersToClient, configureModerationForAccount, saveLabelers} from '#/state/session/moderation'

import {app} from '../lexicons'

/*
 * Moderation as the shared code sets it up:
 * - Global moderation authorities and the account's subscribed labelers go
 *   on the AppView client's headers, so the AppView
 *   attaches their labels.
 * - Member labelers are kept current the way the shared MemberLabelersSync
 *   does it, and their labels are merged into AppView answers.
 * - ModerationOpts come from the account's real preferences, every
 *   subscribed labeler's definitions, and the member labelers, so the SDK's
 *   moderatePost and moderateProfile decide
 * the shared community labeler for restored views isn't part of this client.
 */
connectMemberLabels({
  hasLabelers: hasMemberLabelers,
  fetchLabels: (pdsClient, subjects) => fetchMemberLabels(pdsClient, subjects),
})

const MEMBER_RECHECK_MS = 10 * 60_000
const MEMBER_MIN_GAP_MS = 60_000

const state = createRoot(() => {
  const [opts, setOpts] = createSignal<ModerationOpts>()
  return {opts, setOpts}
})

/** The viewer's moderation options; undefined until preferences load. Reactive. */
export const moderationOpts = state.opts

/** Tests only: set the options directly. */
export const setModerationOptsForTests = (o: ModerationOpts | undefined) => state.setOpts(o)

type Clients = {did: string; handle: string; pdsClient: Client; appviewClient: Client}

async function readStockOpts(c: Clients): Promise<ModerationOpts> {
  const prefs = await c.pdsClient.call(getPreferences)
  const dids = prefs.moderationPrefs.labelers.map((l) => l.did)
  saveLabelers(c.did, dids)
  applyLabelersToClient(c.appviewClient, dids)
  const labelDefs: ModerationOpts['labelDefs'] = {}
  if (dids.length) {
    try {
      const res = await c.appviewClient.call(app.bsky.labeler.getServices, {dids, detailed: true})
      for (const view of res.views as Parameters<typeof interpretLabelValueDefinitions>[0][]) {
        labelDefs[view.creator.did] = interpretLabelValueDefinitions(view)
      }
    } catch {
      /* Labels still apply with each value's defaults. */
    }
  }
  const moderationPrefs = prefs.moderationPrefs
  return {
    userDid: c.did as ModerationOpts['userDid'],
    prefs: {
      ...moderationPrefs,
      labelers: moderationPrefs.labelers.length
        ? moderationPrefs.labelers
        : LexClient.appLabelers.map((did) => ({did, labels: DEFAULT_LOGGED_OUT_LABEL_PREFERENCES})),
      hiddenPosts: [],
    },
    labelDefs,
  }
}

/**
 * Configure the account's moderation and load its options. Resolves once the
 * labeler headers are on the client (so the first reads carry them), or
 * after `waitMs` if preferences are slow; options fill in when they arrive.
 */
export async function startModeration(c: Clients, waitMs = 4_000): Promise<() => void> {
  configureModerationForAccount({appviewClient: c.appviewClient, chatClient: c.appviewClient}, {
    did: c.did,
    handle: c.handle,
  } as never)

  let stock: ModerationOpts | undefined
  const publish = () => {
    if (stock) state.setOpts(withMemberLabelers(stock, c.did, getMemberLabelersSnapshot()))
  }

  /* Member labelers */
  const eligible = () => isPrivateMember(c.did) && servesFeature('umbrae.read', c.did)
  let askedAt = 0
  let ids = ''
  const idsOf = () =>
    getMemberLabelers()
      .map((l) => `${l.id}:${l.defs.length}`)
      .sort()
      .join(' ')
  const check = () => {
    if (!eligible() || Date.now() - askedAt < MEMBER_MIN_GAP_MS) return
    askedAt = Date.now()
    void refreshMemberLabelers(c.did, c.pdsClient, {
      fetchLabelers: (client) => fetchMemberLabelers(client),
      fetchImage: (client, labeler, cid) => fetchMemberLabelerImage(client, labeler, cid),
    })
  }
  dropMemberLabels()
  loadMemberLabelers(c.did)
  ids = idsOf()
  const onEligibility = () => {
    if (eligible()) check()
    else if (getMemberLabelers().length > 0) clearMemberLabelers(c.did)
  }
  const onList = () => {
    const next = idsOf()
    if (next === ids) return
    ids = next
    dropMemberLabels()
    publish()
  }
  const unsubs = [subscribeMembership(onEligibility), subscribePrismFeatures(onEligibility), subscribeMemberLabelers(onList)]
  const timer = setInterval(check, MEMBER_RECHECK_MS)
  const onVisible = () => document.visibilityState === 'visible' && check()
  document.addEventListener('visibilitychange', onVisible)
  check()

  const loading = readStockOpts(c).then((o) => {
    stock = o
    publish()
  })
  await Promise.race([loading.catch(() => {}), new Promise((r) => setTimeout(r, waitMs))])

  return () => {
    unsubs.forEach((u) => u())
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
