import {createResource, createSignal, onCleanup, Show} from 'solid-js'

import {createLexClient} from '#/lib/lexClient'
import {resolvePdsForIdentifier} from '#/state/queries/pds-detection'
import {
  type AudienceEntry,
  labelsFromServedAudience,
  postAudienceLabel,
  readAudienceRecordAt,
} from '#/horizon/private/api/audiences'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'
import {getPrivatePostFacts, subscribePrivateStores} from '#/horizon/private/store'

import {listAudiences} from '../horizon/compose'
import {useApp} from '../state/api-context'

/*
 * "Shared with <audience>" on the focused kryphocron post
 * PrivatePostDetails: the audience prism serves first, then the one the
 * post names. Your own audiences come from your list; another account's
 * from what prism serves when that names it, else from the record on its
 * PDS (only while audiences are repo records). Nothing while it loads.
 */
function useTick(subscribe: (l: () => void) => () => void) {
  const [tick, setTick] = createSignal(0)
  onCleanup(subscribe(() => setTick((t) => t + 1)))
  return tick
}

function ownerOf(uri: string | undefined): string | undefined {
  const m = uri ? /^at:\/\/([^/]+)\//.exec(uri) : null
  return m?.[1]
}

async function readOtherRecord(uri: string): Promise<AudienceEntry | null> {
  const owner = ownerOf(uri)
  if (!owner) return null
  const identity = await resolvePdsForIdentifier(owner)
  if (!identity?.pdsUrl) return null
  const client = createLexClient({service: identity.pdsUrl}, {appLabelers: null})
  return (await readAudienceRecordAt(client, uri)) ?? null
}

export function AudienceLabel(props: {uri: string; ownerHandle: string}) {
  const {bridge} = useApp()
  const me = bridge.clients.did
  const stores = useTick(subscribePrivateStores)
  const features = useTick(subscribePrismFeatures)
  const facts = () => (stores(), getPrivatePostFacts(props.uri))
  const served = () => facts()?.servedAudience
  const audienceUri = () => served()?.uri ?? facts()?.audienceUri
  const owner = () => ownerOf(audienceUri())
  const onPrism = () => (features(), servesFeature('private.audiences', me))
  const [own] = createResource(
    () => (facts() && owner() === me ? me : undefined),
    () => listAudiences(bridge),
  )
  const [record] = createResource(
    () => {
      const uri = audienceUri()
      const o = owner()
      if (!facts() || !uri || !o || o === me || onPrism() || labelsFromServedAudience(served())) return undefined
      return uri
    },
    readOtherRecord,
  )
  const label = () => {
    if (!facts()) return undefined
    return postAudienceLabel({
      audienceUri: audienceUri(),
      currentDid: me,
      ownAudiences: own.error ? undefined : own(),
      record: (record.error ? undefined : record()) ?? undefined,
      ownerHandle: props.ownerHandle,
      served: served(),
      recordsHeld: onPrism() ? 'prism' : 'repo',
    })
  }
  return (
    <Show when={label()}>
      {(l) => (
        <span class="post-audience" title="The audience who can see this post">
          <span aria-hidden="true"> · </span>
          <span class="sr">Shared with </span>
          {l()}
        </span>
      )}
    </Show>
  )
}
