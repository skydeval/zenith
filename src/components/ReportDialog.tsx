import {Client as LexClient} from '@atproto/lex'
import {api} from '@bsky/sdk'
import {createMemo, createResource, createSignal, For, Show} from 'solid-js'

import {isMemberLabelerId} from '#/horizon/member-labelers/ids'
import {createDirectReport} from '#/horizon/member-labelers/reports'
import {getMemberLabelers} from '#/horizon/member-labelers/store'
import {canReceiveKryphocronReport, isKryphocronReportSubject} from '#/horizon/report/kryphocron-report'
import {isNonConfigurableModerationAuthority} from '#/state/session/additional-moderation-authorities'
import {cairnPrimaryLabeler} from '#/horizon/cairn/primary-labeler'
import {canReceiveHiddenReport, hiddenReportRef, isHiddenReportSubject, namesHiddenPost} from '#/horizon/umbrae/report'

import {app, com} from '../lexicons'
import {buildReport, type Labeler, REPORT_CATEGORIES, type ReportCategory, type ReportOption, type ReportSubject, supportedLabelers} from '../lib/report'
import {accountPrefs} from '../state/account-prefs'
import {useApp} from '../state/api-context'
import {Dialog} from './Dialog'
import {focusAfter} from '../lib/focus'

/*
 * Report: a category, a reason, the moderation
 * service to send it to (only those that take this subject and reason;
 * kryphocron records only to services that can read them; some reasons
 * only to Bluesky), and optional details. Members' own labelers take
 * reports straight to them. In development builds the
 * report is logged, not sent.
 */
const MAX_DETAILS = 2000
const RULES = {
  bskyDid: api.moderation.did,
  isKryphocronNsid: isKryphocronReportSubject,
  canReceiveKryphocron: canReceiveKryphocronReport,
  isHiddenNsid: isHiddenReportSubject,
  canReceiveHidden: (did: string) => canReceiveHiddenReport({did, isMemberLabeler: isMemberLabelerId(did), primaryLabeler: cairnPrimaryLabeler()}),
}

export function ReportDialog(props: {subject: ReportSubject; label: string; open: boolean; onClose: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const [category, setCategory] = createSignal<ReportCategory>()
  const [option, setOption] = createSignal<ReportOption>()
  const [labelerDid, setLabelerDid] = createSignal<string>()
  const [details, setDetails] = createSignal('')
  const [state, setState] = createSignal<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = createSignal<string>()

  /* An Umbrae post or repost (never sent through the PDS, whose route would carry its address to a public service). */
  const hiddenSubject = () => 'nsid' in props.subject && isHiddenReportSubject(props.subject.nsid)
  const [subscribed] = createResource(
    () => {
      if (!props.open) return undefined
      const dids: string[] = accountPrefs()?.moderationPrefs.labelers.map((l) => l.did) ?? [...LexClient.appLabelers]
      /* An Umbrae post can go to cairn's primary labeler, subscribed or not. */
      const primary = hiddenSubject() ? cairnPrimaryLabeler() : undefined
      return (primary && !dids.includes(primary) ? [...dids, primary] : dids).join(' ')
    },
    async (key) => {
      const dids = key.split(' ').filter((d) => d && !isNonConfigurableModerationAuthority(d))
      if (!dids.length) return [] as Labeler[]
      const res = (await c.appviewClient.call(app.bsky.labeler.getServices, {dids: dids as never, detailed: true})) as unknown as {views: Labeler[]}
      return res.views
    },
  )
  const labelers = createMemo(() => {
    const subs = subscribed.error ? [] : (subscribed() ?? [])
    const isKryph = 'nsid' in props.subject && isKryphocronReportSubject(props.subject.nsid)
    if (isKryph) return subs
    const members = (getMemberLabelers() as unknown as Array<{id: string; kind: string; retired?: boolean; view: Labeler}>)
      .filter((l) => l.kind === 'moderation' && !l.retired && !subs.some((v) => v.creator.did === l.id))
      .map((l) => l.view)
    return [...subs, ...members]
  })
  const supported = createMemo(() => supportedLabelers(props.subject, labelers(), option(), RULES))
  const chosen = () => supported().find((l) => l.creator.did === labelerDid()) ?? (supported().length === 1 ? supported()[0] : undefined)

  const sentText = () => `Thank you. Your report has been sent${import.meta.env.DEV ? ' (dry run in this development build)' : ''}.`
  const submit = async (e: Event) => {
    e.preventDefault()
    if (state() === 'sending') return
    const o = option()
    const l = chosen()
    if (!o) return setError('Please select a reason for this report')
    if (!l) return setError('Please select a moderation service')
    setError(undefined)
    setState('sending')
    try {
      const report = buildReport(props.subject, l, o, details())
      const hiddenRef = props.subject.type === 'post' && hiddenSubject() ? hiddenReportRef(props.subject.uri, props.subject.cid) : undefined
      if (hiddenRef) {
        /* To a public labeler, the details must not name an Umbrae post (cairn refuses it). */
        if (!isMemberLabelerId(l.creator.did) && namesHiddenPost(report.reason)) {
          throw new Error('Please take the link to an Umbrae post out of your details: this service can’t be sent one.')
        }
        await createDirectReport(c.pdsClient, {labeler: l.creator.did, subject: hiddenRef as never, reasonType: report.reasonType, ...(report.reason ? {reason: report.reason} : {})})
      } else if (isMemberLabelerId(l.creator.did)) {
        await createDirectReport(c.pdsClient, {labeler: l.creator.did, subject: report.subject as never, reasonType: report.reasonType, ...(report.reason ? {reason: report.reason} : {})})
      } else if (import.meta.env.DEV) {
        console.info('Submitting report (dry run)', {labeler: l.creator.handle, report})
      } else {
        await c.appviewClient.call(com.atproto.moderation.createReport, report as never, {
          service: `${l.creator.did}#atproto_labeler`,
          validateResponse: false,
          strictResponseProcessing: false,
        } as never)
      }
      setState('sent')
      setTimeout(() => props.onClose(), 1000)
    } catch (err) {
      setState('idle')
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const name = (l: Labeler) => l.creator.displayName || (l.creator.handle ? `@${l.creator.handle}` : 'Moderation service')

  return (
    <Dialog open={props.open} onClose={props.onClose} title={props.label}>
      <Show
        when={state() !== 'sent'}
        fallback={
          /* The form it replaced had focus: it moves here (said through the status below). */
          <p ref={(el) => focusAfter(el)}>{sentText()}</p>
        }
      >
        <form class="dialog-form report-form" onSubmit={submit}>
          <fieldset class="setting-choice">
            <legend>Why should this be reviewed?</legend>
            <div class="seg seg-stacked">
              <For each={REPORT_CATEGORIES}>
                {(cat) => (
                  <label class="seg-opt">
                    <input
                      type="radio"
                      name="report-category"
                      checked={category()?.key === cat.key}
                      onChange={() => {
                        setCategory(cat)
                        setOption(cat.options.length === 1 ? cat.options[0] : undefined)
                        setLabelerDid(undefined)
                      }}
                    />
                    <span>
                      {cat.title}
                      <span class="muted report-desc"> – {cat.description}</span>
                    </span>
                  </label>
                )}
              </For>
            </div>
          </fieldset>
          <Show when={category() && category()!.options.length > 1}>
            <fieldset class="setting-choice">
              <legend>Select a reason</legend>
              <div class="seg seg-stacked">
                <For each={category()!.options}>
                  {(o) => (
                    <label class="seg-opt">
                      <input
                        type="radio"
                        name="report-reason"
                        checked={option()?.reason === o.reason}
                        onChange={() => {
                          setOption(o)
                          setLabelerDid(undefined)
                        }}
                      />
                      <span>{o.title}</span>
                    </label>
                  )}
                </For>
              </div>
            </fieldset>
          </Show>
          <Show when={option()}>
            <Show when={!subscribed.loading} fallback={<p class="muted">Loading moderation services…</p>}>
              <Show when={supported().length} fallback={<p class="setting-error-inline">None of your moderation services can take this report.</p>}>
                <Show when={supported().length > 1}>
                  <fieldset class="setting-choice">
                    <legend>Send the report to</legend>
                    <div class="seg seg-stacked">
                      <For each={supported()}>
                        {(l) => (
                          <label class="seg-opt">
                            <input type="radio" name="report-labeler" checked={chosen()?.creator.did === l.creator.did} onChange={() => setLabelerDid(l.creator.did)} />
                            <span>{name(l)}</span>
                          </label>
                        )}
                      </For>
                    </div>
                  </fieldset>
                </Show>
                <Show when={supported().length === 1}>
                  <p class="muted">This report goes to {name(supported()[0]!)}.</p>
                </Show>
              </Show>
            </Show>
            <label for="report-details" class="field-label">
              Details (optional)
            </label>
            <textarea
              id="report-details"
              class="input"
              rows={3}
              value={details()}
              maxLength={MAX_DETAILS}
              onInput={(e) => setDetails(e.currentTarget.value)}
            />
          </Show>
          <Show when={error()}>
            <p class="setting-error-inline" role="alert">
              {error()}
            </p>
          </Show>
          <div class="dialog-actions">
            <button type="button" class="btn" onClick={props.onClose}>
              Cancel
            </button>
            <button type="submit" class="btn primary" aria-disabled={!option() || !chosen() || state() === 'sending'} aria-busy={state() === 'sending'}>
              {state() === 'sending' ? 'Sending…' : 'Submit report'}
            </button>
          </div>
        </form>
      </Show>
      {/* Always here, so what's set in it is read (one made along with its words isn't). */}
      <p class="sr" role="status">
        {state() === 'sent' ? sentText() : ''}
      </p>
    </Dialog>
  )
}
