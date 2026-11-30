import {type Client, Client as LexClient} from '@atproto/lex'
import type {BskyPreferences} from '@bsky/sdk'
import {interpretLabelValueDefinitions, type ModerationOpts} from '@bsky/sdk/moderation'
import {createEffect, createRoot, createSignal, on} from 'solid-js'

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
import {accountPrefs, loadAccountPrefs, setGuestAccountPrefs} from '../state/account-prefs'
import {reloadAllFeeds} from '../state/home'
import {rereadThreads} from '../state/threads'
import {settings} from '../state/settings'
import {syncBskyModeration} from './bsky-moderation'
import {startPrimaryLabelerSync} from './primary-labeler'

/*
 * Moderation setup:
 * - Global moderation authorities and the account's subscribed labelers go
 *   on the AppView client's headers, so the AppView
 *   attaches their labels.
 * - Member labelers are kept current, and their labels are merged into AppView answers.
 * - ModerationOpts come from the account's real preferences, every
 *   subscribed labeler's definitions, and the member labelers, so the SDK's
 *   moderatePost and moderateProfile decide with the full picture.
 * The community labeler for restored views isn't part of this client.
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

/*
 * Labelers' handles, by DID: the subscribed ones from reading their label
 * definitions, others once looked up. So a label's box can name its source
 * at once instead of flashing the DID first.
 */
const labelerHandles = new Map<string, string>()
export const knownLabelerHandle = (did: string) => labelerHandles.get(did)
export const rememberLabelerHandle = (did: string, handle: string) => void labelerHandles.set(did, handle)

async function readLabelDefs(c: Clients, dids: string[]): Promise<ModerationOpts['labelDefs']> {
  const labelDefs: ModerationOpts['labelDefs'] = {}
  if (!dids.length) return labelDefs
  try {
    const res = await c.appviewClient.call(app.bsky.labeler.getServices, {dids: dids as `did:${string}:${string}`[], detailed: true})
    for (const view of res.views as Parameters<typeof interpretLabelValueDefinitions>[0][]) {
      labelDefs[view.creator.did] = interpretLabelValueDefinitions(view)
      rememberLabelerHandle(view.creator.did, view.creator.handle)
    }
  } catch {
    /* Labels still apply with each value's defaults. */
  }
  return labelDefs
}

/** ModerationOpts from the account's preferences and its labelers' definitions. */
export function stockOpts(did: string, prefs: BskyPreferences, labelDefs: ModerationOpts['labelDefs']): ModerationOpts {
  const moderationPrefs = prefs.moderationPrefs
  return {
    userDid: did as ModerationOpts['userDid'],
    prefs: {
      ...moderationPrefs,
      labelers: moderationPrefs.labelers.length
        ? moderationPrefs.labelers
        : LexClient.appLabelers.map((d) => ({did: d, labels: DEFAULT_LOGGED_OUT_LABEL_PREFERENCES})),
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

  /* Member labelers. */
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

  /*
   * Rebuild the options whenever the account's preferences change (content
   * filters, muted words, labelers). Labeler definitions are read again only
   * when the set of labelers changes; until they arrive, the previous ones
   * stay in use.
   */
  let defs: ModerationOpts['labelDefs'] = {}
  let defsKey: string | undefined
  let disposed = false
  const disposeEffect = createRoot((dispose) => {
    createEffect(
      on(accountPrefs, (prefs) => {
        if (!prefs) return
        const dids = prefs.moderationPrefs.labelers.map((l) => l.did)
        const key = dids.join(' ')
        /* The first options wait for the definitions, so nothing shows that a labeler would hide. */
        if (defsKey !== undefined) {
          stock = stockOpts(c.did, prefs, defs)
          publish()
        }
        if (key === defsKey) return
        /* A labeler added or dropped (not the first read): what's shown is read again once its definitions are here. */
        const changed = defsKey !== undefined
        defsKey = key
        saveLabelers(c.did, dids)
        applyLabelersToClient(c.appviewClient, dids)
        void readLabelDefs(c, dids).then((d) => {
          if (disposed || key !== defsKey) return
          defs = d
          const now = accountPrefs()
          if (now) stock = stockOpts(c.did, now, defs)
          publish()
          /* The labels come with the posts, from the header just changed: read them again. */
          if (changed) {
            reloadAllFeeds()
            rereadThreads()
          }
        })
      }),
    )
    /*
     * "Use Bluesky's moderation": keep requests in step with the choice and
     * the account's age. When that changes them, read the preferences (the
     * SDK lists the app labelers in them) and every shown feed again.
     */
    createEffect(() => {
      const prefs = accountPrefs()
      void settings.bskyModerationOff
      if (!syncBskyModeration(prefs)) return
      void loadAccountPrefs(c.pdsClient).catch(() => {})
      reloadAllFeeds()
    })
    return dispose
  })

  /* The operator's primary labeler: when it changes, the preferences (which list the app's labelers) and every shown feed are read again. */
  const stopPrimary = startPrimaryLabelerSync(() => {
    void loadAccountPrefs(c.pdsClient).catch(() => {})
    reloadAllFeeds()
  })

  const loading = loadAccountPrefs(c.pdsClient)
  await Promise.race([loading.catch(() => {}), new Promise((r) => setTimeout(r, waitMs))])

  return () => {
    disposed = true
    stopPrimary()
    disposeEffect()
    unsubs.forEach((u) => u())
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

/**
 * Signed out: the core signed-out preferences (every label hidden that can
 * be) and the app's own labelers.
 */
export async function startGuestModeration(appviewClient: Client): Promise<() => void> {
  let stopped = false
  const apply = async () => {
    const prefs = setGuestAccountPrefs()
    const dids = LexClient.appLabelers.map((d) => String(d))
    const defs = await Promise.race([readLabelDefs({did: '', handle: '', pdsClient: appviewClient, appviewClient}, dids), new Promise<ModerationOpts['labelDefs']>((r) => setTimeout(() => r({}), 4_000))])
    if (!stopped) state.setOpts(stockOpts('', prefs, defs))
  }
  await apply()
  /* The operator's primary labeler applies signed out too. */
  const stopPrimary = startPrimaryLabelerSync(() => {
    void apply().then(() => reloadAllFeeds())
  })
  return () => {
    stopped = true
    stopPrimary()
    state.setOpts(undefined)
  }
}
