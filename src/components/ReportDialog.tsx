import {Client as LexClient} from '@atproto/lex'
import {api} from '@bsky/sdk'
import {createEffect, createMemo, createResource, createSignal, For, type JSX, Show, untrack} from 'solid-js'

import {isMemberLabelerId} from '#/horizon/member-labelers/ids'
import {createDirectReport, DirectReportError} from '#/horizon/member-labelers/reports'
import {getMemberLabelers} from '#/horizon/member-labelers/store'
import {canReceiveKryphocronReport, isKryphocronReportSubject} from '#/horizon/report/kryphocron-report'
import {isNonConfigurableModerationAuthority} from '#/state/session/additional-moderation-authorities'
import {cairnPrimaryLabeler} from '#/horizon/cairn/primary-labeler'
import {canReceiveHiddenReport, hiddenReportRef, isHiddenReportSubject, namesHiddenPost} from '#/horizon/umbrae/report'

import {app, com} from '../lexicons'
import {buildReport, type Labeler, REPORT_CATEGORIES, type ReportCategory, type ReportOption, type ReportSubject, supportedLabelers} from '../lib/report'
import {accountPrefs} from '../state/account-prefs'
import {runsOnCairn} from '../horizon/cairn-direct'
import {useApp} from '../state/api-context'
import {Avatar} from './Avatar'
import {Dialog} from './Dialog'
import {CheckIcon, CloseIcon, SendIcon} from './Icons'
import type {ProfileBasic} from '../types'
import {focusAfter} from '../lib/focus'

/*
 * Report: a category, a reason, the moderation
 * service to send it to (only those that take this subject and reason;
 * kryphocron records only to services that can read them; some reasons
 * only to Bluesky), and optional details. Members' own labelers take
 * reports straight to them. In development builds the
 * report is logged, not sent.
 */
/* The standard report call's limit (com.atproto.moderation.createReport: 2,000 graphemes). */
const MAX_DETAILS = 2000
/* Reports sent straight to cairn (Umbrae and kryphocron posts, members’ own labelers): it takes 20,000 bytes. */
const MAX_DIRECT_DETAILS = 20000
const utf8Bytes = (s: string) => new TextEncoder().encode(s).length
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
    /* Read only once in: reading it while it loads would blank the column behind the dialog. */
    const subs = subscribed.state === 'ready' ? (subscribed() ?? []) : []
    const isKryph = 'nsid' in props.subject && isKryphocronReportSubject(props.subject.nsid)
    if (isKryph) return subs
    const members = (getMemberLabelers() as unknown as Array<{id: string; kind: string; retired?: boolean; view: Labeler}>)
      .filter((l) => l.kind === 'moderation' && !l.retired && !subs.some((v) => v.creator.did === l.id))
      .map((l) => l.view)
    return [...subs, ...members]
  })
  const supported = createMemo(() => supportedLabelers(props.subject, labelers(), option(), RULES))
  const chosen = () => supported().find((l) => l.creator.did === labelerDid()) ?? (supported().length === 1 ? supported()[0] : undefined)

  /*
   * Labelers cairn runs (by cairn's own list): reports to them go straight to
   * cairn, so they take 20,000 for details and the reporter's PDS never
   * carries them. Asked when a service is chosen; plain signals, so nothing
   * here suspends the column.
   */
  const [onCairn, setOnCairn] = createSignal(new Map<string, boolean>(), {equals: false})
  createEffect(() => {
    const did = chosen()?.creator.did
    if (!did || did === api.moderation.did || isMemberLabelerId(did) || untrack(onCairn).has(did)) return
    void runsOnCairn(did).then((yes) => setOnCairn((m) => (m.set(did, yes), m)))
  })
  const cairnRuns = (l: Labeler | undefined) => !!l && onCairn().get(l.creator.did) === true
  /* Whether the report goes straight to cairn (the same tests as in submit), and so how long its details may be. */
  const direct = () => {
    const l = chosen()
    return (props.subject.type === 'post' && hiddenSubject()) || (!!l && isMemberLabelerId(l.creator.did)) || cairnRuns(l)
  }
  const maxDetails = () => (direct() ? MAX_DIRECT_DETAILS : MAX_DETAILS)
  /* cairn counts bytes: some characters (emoji, many scripts) take more than one. */
  const tooLong = () => direct() && utf8Bytes(details().trim()) > MAX_DIRECT_DETAILS
  /* The standard report: through the reporter's PDS to the labeler. */
  const sendThroughPds = (l: Labeler, report: ReturnType<typeof buildReport>) =>
    c.appviewClient.call(com.atproto.moderation.createReport, report as never, {
      service: `${l.creator.did}#atproto_labeler`,
      validateResponse: false,
      strictResponseProcessing: false,
    } as never)
  const sentText = () => `Thank you. Your report has been sent${import.meta.env.DEV ? ' (dry run in this development build)' : ''}.`
  const submit = async (e: Event) => {
    e.preventDefault()
    if (state() === 'sending') return
    const o = option()
    const l = chosen()
    if (!o) return setError('Please select a reason for this report')
    if (!l) return setError('Please select a moderation service')
    if (tooLong()) return setError('Your details are a little too long for this service. Please shorten them.')
    /* Chosen a standard service after writing for a direct one: the details must fit its limit. */
    if (details().length > maxDetails()) return setError(`Please shorten your details to ${maxDetails().toLocaleString()} characters for this service.`)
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
        console.info('Submitting report (dry run)', {labeler: l.creator.handle, direct: direct(), report})
      } else if (cairnRuns(l) || (await runsOnCairn(l.creator.did))) {
        try {
          await createDirectReport(c.pdsClient, {labeler: l.creator.did, subject: report.subject as never, reasonType: report.reasonType, ...(report.reason ? {reason: report.reason} : {})})
        } catch (err) {
          /*
           * A cairn that doesn't take this subject directly yet, or a labeler
           * taking reports only from its community: the standard route, at
           * its limit, where the labeler's own rules decide.
           */
          if (!(err instanceof DirectReportError) || !(err.notTakenDirectly || err.labelerNotAvailable)) throw err
          if (details().length > MAX_DETAILS) {
            throw new Error(`This service can only take ${MAX_DETAILS.toLocaleString()} characters of details for now. Please shorten them.`)
          }
          await sendThroughPds(l, report)
        }
      } else {
        await sendThroughPds(l, report)
      }
      setState('sent')
      setTimeout(() => props.onClose(), 1000)
    } catch (err) {
      setState('idle')
      /* cairn's own refusals in plain words; anything else as it came. */
      if (err instanceof DirectReportError) setError(err.retryable ? 'The moderation service couldn’t check your account just now. Please try again in a moment.' : 'The moderation service couldn’t take this report. The post or account may no longer exist.')
      else setError(err instanceof Error ? err.message : String(err))
    }
  }

  const name = (l: Labeler) => l.creator.displayName || (l.creator.handle ? `@${l.creator.handle}` : 'Moderation service')
  const [detailsOpen, setDetailsOpen] = createSignal(false)
  /* The open step: 1 category, 2 reason, 3 moderation service, 4 send. */
  const step = () => (!category() ? 1 : !option() ? 2 : !chosen() ? 3 : 4)
  const servicesLoading = () => subscribed.loading

  /* Each choice hands focus on: to the next step's first card, or back to this step's after a change. */
  const pickCategory = (cat: ReportCategory) => {
    setCategory(cat)
    setOption(cat.options.length === 1 ? cat.options[0] : undefined)
    setLabelerDid(undefined)
    focusAfter(['#report-step-2 .report-card', '#report-step-3 .report-card', '#report-submit'])
  }
  const pickOption = (o: ReportOption) => {
    setOption(o)
    setLabelerDid(undefined)
    focusAfter(['#report-step-3 button.report-card', '#report-submit', '#report-step-3 .report-card'])
  }
  const pickLabeler = (did: string) => {
    setLabelerDid(did)
    focusAfter('#report-submit')
  }
  const clearCategory = () => {
    setCategory(undefined)
    setOption(undefined)
    setLabelerDid(undefined)
    focusAfter('#report-step-1 .report-card')
  }
  const clearOption = () => {
    setOption(undefined)
    setLabelerDid(undefined)
    focusAfter('#report-step-2 .report-card')
  }
  const clearLabeler = () => {
    setLabelerDid(undefined)
    focusAfter('#report-step-3 .report-card')
  }

  return (
    <Dialog open={props.open} onClose={props.onClose} title={props.label} closeX>
      <Show
        when={state() !== 'sent'}
        fallback={
          /* The form it replaced had focus: it moves here (said through the status below). */
          <p ref={(el) => focusAfter(el)}>{sentText()}</p>
        }
      >
        <form class="report-steps" onSubmit={submit}>
          <section id="report-step-1" class="report-step" aria-labelledby="report-step-1-title">
            <StepTitle id="report-step-1-title" index={1} step={step()} title="Why should this be reviewed?" />
            <Show
              when={category()}
              fallback={
                <div class="report-cards">
                  <For each={REPORT_CATEGORIES}>{(cat) => <ReportCard title={cat.title} description={cat.description} onSelect={() => pickCategory(cat)} />}</For>
                </div>
              }
            >
              {(cat) => (
                <Chosen onClear={clearCategory} clearLabel="Change the category">
                  <ReportCard title={cat().title} description={cat().description} />
                </Chosen>
              )}
            </Show>
          </section>

          <section id="report-step-2" class="report-step" aria-labelledby="report-step-2-title">
            <StepTitle id="report-step-2-title" index={2} step={step()} title="Select a reason" />
            <Show when={option()} fallback={
              <Show when={category()}>
                {(cat) => (
                  <div class="report-cards">
                    <For each={cat().options}>{(o) => <ReportCard title={o.title} onSelect={() => pickOption(o)} />}</For>
                  </div>
                )}
              </Show>
            }>
              {(o) => (
                <Chosen onClear={clearOption} clearLabel="Change the reason">
                  <ReportCard title={o().title} />
                </Chosen>
              )}
            </Show>
          </section>

          <section id="report-step-3" class="report-step" aria-labelledby="report-step-3-title">
            <StepTitle id="report-step-3-title" index={3} step={step()} title="Select a moderation service" />
            <Show when={option()}>
              <Show when={!servicesLoading()} fallback={<p class="muted">Loading moderation services…</p>}>
                <Show when={supported().length} fallback={<p class="setting-error-inline">None of your moderation services can take this report.</p>}>
                  <Show
                    when={chosen()}
                    fallback={
                      <div class="report-cards">
                        <For each={supported()}>{(l) => <LabelerCard labeler={l} name={name(l)} onSelect={() => pickLabeler(l.creator.did)} />}</For>
                      </div>
                    }
                  >
                    {(l) => (
                      <Show when={supported().length > 1} fallback={<LabelerCard labeler={l()} name={name(l())} />}>
                        <Chosen onClear={clearLabeler} clearLabel="Change the moderation service">
                          <LabelerCard labeler={l()} name={name(l())} />
                        </Chosen>
                      </Show>
                    )}
                  </Show>
                </Show>
              </Show>
            </Show>
          </section>

          <section id="report-step-4" class="report-step" aria-labelledby="report-step-4-title">
            <StepTitle id="report-step-4-title" index={4} step={step()} title="Submit report" />
            <Show when={step() === 4}>
              <p>
                Your report will be sent to <strong>{name(chosen()!)}</strong>.{' '}
                <Show when={!detailsOpen()}>
                  <button
                    type="button"
                    class="report-details-link"
                    onClick={() => {
                      setDetailsOpen(true)
                      focusAfter('#report-details')
                    }}
                  >
                    Add more details (optional)
                  </button>
                </Show>
              </p>
              <Show when={detailsOpen()}>
                <div>
                  <label for="report-details" class="field-label">
                    Details (optional)
                  </label>
                  <textarea
                    id="report-details"
                    class="input"
                    value={details()}
                    rows={direct() ? 8 : 4}
                    maxLength={maxDetails()}
                    aria-describedby="report-details-count"
                    aria-invalid={tooLong() || details().length > maxDetails()}
                    onInput={(e) => setDetails(e.currentTarget.value)}
                  />
                  <p id="report-details-count" class="report-count" classList={{over: tooLong() || details().length > maxDetails()}}>
                    {details().length.toLocaleString()} / {maxDetails().toLocaleString()}
                  </p>
                </div>
              </Show>
              <button id="report-submit" type="submit" class="btn primary report-submit" aria-disabled={state() === 'sending'} aria-busy={state() === 'sending'}>
                {state() === 'sending' ? 'Sending…' : 'Submit report'}
                <SendIcon />
              </button>
            </Show>
            <Show when={error()}>
              <p class="setting-error-inline" role="alert">
                {error()}
              </p>
            </Show>
          </section>
        </form>
      </Show>
      {/* Always here, so what's set in it is read (one made along with its words isn't). */}
      <p class="sr" role="status">
        {state() === 'sent' ? sentText() : ''}
      </p>
    </Dialog>
  )
}

/** A step's heading: its number in a circle (a tick once done), bright while it's the open step. */
function StepTitle(props: {id: string; index: number; step: number; title: string}) {
  const done = () => props.step > props.index
  const active = () => props.step === props.index
  return (
    <h3 id={props.id} class="report-step-title" classList={{active: active(), done: done()}} aria-current={active() ? 'step' : undefined}>
      <span class="report-step-num" aria-hidden="true">
        {done() ? <CheckIcon /> : props.index}
      </span>
      <span>
        <span class="sr">Step {props.index} of 4: </span>
        {props.title}
        <Show when={done()}>
          <span class="sr"> (done)</span>
        </Show>
      </span>
    </h3>
  )
}

/** A choice: a button while choosing, plain once chosen. */
function ReportCard(props: {title: string; description?: string; onSelect?: () => void}) {
  const body = (
    <>
      <span class="report-card-title">{props.title}</span>
      <Show when={props.description}>
        <span class="report-card-desc">{props.description}</span>
      </Show>
    </>
  )
  return (
    <Show when={props.onSelect} fallback={<div class="report-card">{body}</div>}>
      <button type="button" class="report-card" onClick={() => props.onSelect?.()}>
        {body}
      </button>
    </Show>
  )
}

function LabelerCard(props: {labeler: Labeler; name: string; onSelect?: () => void}) {
  const body = (
    <span class="report-labeler">
      <Avatar profile={props.labeler.creator as unknown as ProfileBasic} size={36} noCard />
      <span>
        <span class="report-card-title">{props.name}</span>
        <Show when={props.labeler.creator.handle && props.labeler.creator.handle !== 'handle.invalid'}>
          <span class="report-card-desc">By @{props.labeler.creator.handle}</span>
        </Show>
      </span>
    </span>
  )
  return (
    <Show when={props.onSelect} fallback={<div class="report-card">{body}</div>}>
      <button type="button" class="report-card" aria-label={`Send the report to ${props.name}`} onClick={() => props.onSelect?.()}>
        {body}
      </button>
    </Show>
  )
}

/** What was chosen in a finished step, with a round × to choose again. */
function Chosen(props: {onClear: () => void; clearLabel: string; children: JSX.Element}) {
  return (
    <div class="report-chosen">
      {props.children}
      <button type="button" class="btn icon-btn report-clear" aria-label={props.clearLabel} onClick={() => props.onClear()}>
        <CloseIcon />
      </button>
    </div>
  )
}
