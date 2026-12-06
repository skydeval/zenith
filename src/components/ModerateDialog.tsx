import {createEffect, createMemo, createResource, createSignal, createUniqueId, For, on, Show} from 'solid-js'

import {useApp} from '../state/api-context'
import {
  type Audience,
  type DirectAction,
  emitModEvent,
  type EmitInput,
  EVENT_TYPE,
  FLAG_EVENT,
  getLabelerDetails,
  getSubjectDetails,
  type LabelerDetails,
  ModerateError,
  type ModEvent,
  reasonName,
  SCHEDULED_TAKEDOWN,
  subjectOf,
  type SubjectDetails,
} from '../horizon/moderate'
import {teamLabelers} from '../state/moderate'
import {Dialog} from './Dialog'

/*
 * Moderate, from a post's or an account's menu, for members of a labeler's
 * team: what that labeler holds on it (labels in force, status, reports not
 * yet closed, its last events) and the actions the moderation service's own
 * panel offers this member on it, sent straight to the service. Only the
 * actions it returns are offered. Email, divert, credential revocation, age
 * assurance and purge stay in the service's own screens.
 */

type Target = {did: string} | {uri: string; cid: string}

const ACTION_NAMES: Record<DirectAction, string> = {
  label: 'Label',
  comment: 'Comment',
  escalate: 'Escalate',
  acknowledge: 'Acknowledge',
  tag: 'Tag',
  resolve: 'Close reports',
  resolveAppeal: 'Resolve the appeal',
  takedown: 'Take down',
  reverseTakedown: 'Reverse the takedown',
  mute: 'Mute',
  unmute: 'Unmute',
  muteReporter: 'Mute the reporter',
  unmuteReporter: 'Unmute the reporter',
  schedule: 'Schedule a takedown',
  flag: 'Flag to a public labeler',
}
/* 'resolve' isn't an event of its own: any event can close the reports ticked below. */
const EVENT_ACTIONS: DirectAction[] = ['label', 'comment', 'escalate', 'acknowledge', 'tag', 'resolveAppeal', 'takedown', 'reverseTakedown', 'mute', 'unmute', 'muteReporter', 'unmuteReporter', 'schedule', 'flag']


const REVIEW: Record<string, string> = {
  'tools.ozone.moderation.defs#reviewOpen': 'Open',
  'tools.ozone.moderation.defs#reviewEscalated': 'Escalated',
  'tools.ozone.moderation.defs#reviewClosed': 'Closed',
  'tools.ozone.moderation.defs#reviewNone': 'No review',
}

const list = (text: string) =>
  text
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)

const when = (iso: string) => new Date(iso).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})

export function ModerateDialog(props: {target: Target; label: string; onClose: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const id = createUniqueId()
  const subject = subjectOf(props.target)
  const isAccount = 'did' in props.target

  const team = () => teamLabelers()
  const [labeler, setLabeler] = createSignal(team()[0]?.labeler ?? '')
  const [details] = createResource(labeler, (l) => getLabelerDetails(c.pdsClient, l))
  const [state, {refetch}] = createResource(labeler, (l) => getSubjectDetails(c.pdsClient, l, subject))
  const d = (): LabelerDetails | undefined => (details.state === 'ready' || details.state === 'refreshing' ? details.latest : undefined)
  const s = (): SubjectDetails | undefined => (state.state === 'ready' || state.state === 'refreshing' ? state.latest : undefined)

  /* What may be done here: the subject's own list, narrowed to what this dialog sends. */
  const offered = createMemo(() => (s()?.actions ?? []).filter((a) => EVENT_ACTIONS.includes(a) && (a !== 'schedule' || isAccount)))
  const canClose = () => (s()?.actions ?? []).includes('resolve')
  const [action, setAction] = createSignal<DirectAction | ''>('')
  createEffect(on(offered, (o) => !o.includes(action() as DirectAction) && setAction(o[0] ?? '')))

  /* The form. */
  const [comment, setComment] = createSignal('')
  const [addVals, setAddVals] = createSignal<string[]>([])
  const [removeVals, setRemoveVals] = createSignal<string[]>([])
  const [audience, setAudience] = createSignal('')
  const [hours, setHours] = createSignal('')
  const [policy, setPolicy] = createSignal('')
  const [severity, setSeverity] = createSignal('')
  const [tagsAdd, setTagsAdd] = createSignal('')
  const [tagsRemove, setTagsRemove] = createSignal('')
  const [at, setAt] = createSignal('')
  const [flagTarget, setFlagTarget] = createSignal('')
  const [flagReason, setFlagReason] = createSignal('')
  const [flagEscalate, setFlagEscalate] = createSignal(false)
  const [closing, setClosing] = createSignal<number[]>([])
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [said, setSaid] = createSignal<{text: string; steps?: string[]}>()
  const reset = () => {
    setComment('')
    setAddVals([])
    setRemoveVals([])
    setHours('')
    setTagsAdd('')
    setTagsRemove('')
    setAt('')
    setFlagEscalate(false)
    setClosing([])
  }
  createEffect(on(labeler, () => (reset(), setError(undefined), setSaid(undefined)), {defer: true}))

  /* Who a label may be limited to: a member labeler's audiences, or a public labeler's Umbrae layer's on an Umbrae post. */
  const audiences = (): Audience[] => (d()?.umbrae ? d()!.audiences : s()?.layer === 'umbrae' ? (d()?.umbraeAudiences ?? []) : [])
  const audienceName = (aid: string | undefined) => (aid ? (audiences().find((a) => a.id === aid)?.name ?? aid) : undefined)
  const valueName = (val: string) => {
    const def = d()?.labelValues.find((v) => v.identifier === val)
    const sys = d()?.systemLabelValues?.find((v) => v.identifier === val)
    return def?.locales.find((l) => l.lang.startsWith('en'))?.name || def?.locales[0]?.name || sys?.name || val
  }
  const removable = () => (s()?.labels ?? []).filter((l) => l.val !== '!takedown' && l.val !== '!suspend')
  const target = () => d()?.flagTargets?.find((t) => t.did === flagTarget())
  createEffect(on(() => d()?.flagTargets, (t) => t?.length && !flagTarget() && setFlagTarget(t[0]!.did)))
  createEffect(on(target, (t) => setFlagReason(t?.reasonTypes[0] ?? '')))

  const toggle = (set: (f: (v: string[]) => string[]) => void, val: string, on: boolean) => set((v) => (on ? [...v.filter((x) => x !== val), val] : v.filter((x) => x !== val)))

  /* The event to send, or why it can't be sent yet. */
  const build = (): {input?: EmitInput; problem?: string} => {
    const a = action()
    if (!a) return {problem: 'Choose what to do.'}
    const note = comment().trim() || undefined
    const h = hours().trim() ? Number(hours()) : undefined
    if (h !== undefined && (!Number.isInteger(h) || h < 1)) return {problem: 'Hours must be a whole number above 0.'}
    const pick = () => ({...(policy() ? {policies: [policy()]} : {}), ...(severity() ? {severityLevel: severity()} : {})})
    let event: ModEvent
    let scheduling: EmitInput['scheduling']
    switch (a) {
      case 'label': {
        if (!addVals().length && !removeVals().length) return {problem: 'Choose a label to add or remove.'}
        if (d()?.kind === 'labels_only' && addVals().length + removeVals().length !== 1) return {problem: 'This labeler takes one label at a time.'}
        event = {$type: EVENT_TYPE.label, createLabelVals: addVals(), negateLabelVals: removeVals(), ...(note ? {comment: note} : {}), ...(h ? {durationInHours: h} : {})}
        break
      }
      case 'comment':
        if (!note) return {problem: 'Write the comment.'}
        event = {$type: EVENT_TYPE.comment, comment: note}
        break
      case 'tag': {
        const add = list(tagsAdd())
        const remove = list(tagsRemove())
        if (!add.length && !remove.length) return {problem: 'Give a tag to add or remove.'}
        event = {$type: EVENT_TYPE.tag, add, remove, ...(note ? {comment: note} : {})}
        break
      }
      case 'takedown':
        if (d()?.policies.length && !policy()) return {problem: 'Choose the policy.'}
        if (d()?.severityLevels.length && !severity()) return {problem: 'Choose the severity.'}
        event = {$type: EVENT_TYPE.takedown, ...pick(), ...(note ? {comment: note} : {}), ...(h ? {durationInHours: h} : {})}
        break
      case 'reverseTakedown':
        event = {$type: EVENT_TYPE.reverseTakedown, ...pick(), ...(note ? {comment: note} : {})}
        break
      case 'mute':
        if (!h) return {problem: 'Say for how many hours.'}
        event = {$type: EVENT_TYPE.mute, durationInHours: h, ...(note ? {comment: note} : {})}
        break
      case 'muteReporter':
        event = {$type: EVENT_TYPE.muteReporter, ...(h ? {durationInHours: h} : {}), ...(note ? {comment: note} : {})}
        break
      case 'schedule': {
        if (!at()) return {problem: 'Choose when.'}
        const t = new Date(at())
        if (!(t.getTime() > Date.now())) return {problem: 'Choose a time still to come.'}
        if (d()?.policies.length && !policy()) return {problem: 'Choose the policy.'}
        event = {$type: SCHEDULED_TAKEDOWN, ...pick(), ...(note ? {comment: note} : {}), ...(h ? {durationInHours: h} : {})}
        scheduling = {executeAt: t.toISOString()}
        break
      }
      case 'flag':
        if (!flagTarget() || !flagReason()) return {problem: 'Choose where to flag it and why.'}
        event = {$type: FLAG_EVENT, target: flagTarget(), reasonType: flagReason(), ...(note ? {comment: note} : {}), ...(flagEscalate() && target()?.canEscalate ? {escalateTarget: true} : {})}
        break
      default:
        event = {$type: EVENT_TYPE[a as keyof typeof EVENT_TYPE], ...(note ? {comment: note} : {})}
    }
    return {
      input: {
        labeler: labeler(),
        subject,
        event,
        ...(a === 'label' && audience() ? {audience: audience()} : {}),
        ...(closing().length && canClose() ? {reportAction: {ids: closing()}} : {}),
        ...(scheduling ? {scheduling} : {}),
      },
    }
  }

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    const {input, problem} = build()
    setSaid(undefined)
    if (!input) return void setError(problem)
    setError(undefined)
    setBusy(true)
    try {
      const done = await emitModEvent(c.pdsClient, input)
      const name = ACTION_NAMES[action() as DirectAction]
      setSaid({text: `${name}: done${input.reportAction ? `, and ${input.reportAction.ids.length === 1 ? '1 report' : `${input.reportAction.ids.length} reports`} closed` : ''}.`, steps: done.steps})
      reset()
      void refetch()
    } catch (err) {
      setError(
        err instanceof ModerateError
          ? err.notAllowed
            ? `Your role here doesn't allow that.${err.detail ? ` (${err.detail})` : ''}`
            : err.busy
              ? 'Someone else is acting on this right now. Try again in a moment.'
              : err.detail || err.error || err.message
          : String(err),
      )
    } finally {
      setBusy(false)
    }
  }

  const status = () => {
    const st = s()?.status
    if (!st) return []
    const out: string[] = []
    if (st.takendown) out.push('Taken down')
    if (st.suspendUntil) out.push(`Suspended until ${when(st.suspendUntil)}`)
    if (st.muteUntil && Date.parse(st.muteUntil) > Date.now()) out.push(`Muted until ${when(st.muteUntil)}`)
    if (st.muteReportingUntil && Date.parse(st.muteReportingUntil) > Date.now()) out.push(`Reports from this account muted until ${when(st.muteReportingUntil)}`)
    if (st.appealed) out.push('Appealed')
    if (st.reviewState && REVIEW[st.reviewState]) out.push(`Review: ${REVIEW[st.reviewState]}`)
    return out
  }

  return (
    <Dialog open onClose={props.onClose} title={props.label} wide>
      <form class="dialog-form list-editor moderate-form" onSubmit={submit} aria-busy={busy()}>
        <Show
          when={team().length > 1}
          fallback={
            <p class="muted">
              As <b>{team()[0]?.name}</b>
            </p>
          }
        >
          <div class="form-field">
            <label for={`${id}-labeler`} class="form-label">
              Moderate as
            </label>
            <span class="form-select-wrap">
              <select id={`${id}-labeler`} class="form-select" value={labeler()} onChange={(e) => setLabeler(e.currentTarget.value)}>
                <For each={team()}>{(l) => <option value={l.labeler}>{l.name}</option>}</For>
              </select>
            </span>
          </div>
        </Show>

        <Show when={state.error || details.error}>
          <p class="notice" role="alert">
            {(() => {
              const err = (state.error ?? details.error) as unknown
              return err instanceof ModerateError && err.notAvailable ? 'This labeler isn’t available to you right now.' : err instanceof ModerateError && err.detail ? err.detail : 'Couldn’t load this from the moderation service.'
            })()}
          </p>
        </Show>
        <Show when={!s() && !state.error}>
          <p class="muted" role="status">
            Loading…
          </p>
        </Show>

        <Show when={s()}>
          {(sub) => (
            <>
              <section class="moderate-now" aria-labelledby={`${id}-now`}>
                <h3 id={`${id}-now`} class="form-label">
                  Now
                </h3>
                <Show when={status().length} fallback={<p class="muted">No action on it here.</p>}>
                  <p>{status().join(' · ')}</p>
                </Show>
                <Show when={sub().labels.length}>
                  <ul class="moderate-labels" aria-label="Labels in force">
                    <For each={sub().labels}>
                      {(l) => (
                        <li class="moderate-label">
                          {valueName(l.val)}
                          <Show when={l.audience}>{(a) => <span class="muted"> · for {audienceName(a())}</span>}</Show>
                          <Show when={l.exp}>{(x) => <span class="muted"> · until {when(x())}</span>}</Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </section>

              <Show when={sub().reports.length}>
                <fieldset class="moderate-reports">
                  <legend class="form-label">
                    {sub().openReportCount === 1 ? '1 report not closed' : `${sub().openReportCount} reports not closed`}
                  </legend>
                  <Show when={canClose()}>
                    <p class="muted setting-desc">Tick the ones this action closes.</p>
                  </Show>
                  <ul class="moderate-report-list">
                    <For each={sub().reports}>
                      {(r) => {
                        const head = `${reasonName(r.reasonType)} · ${r.reporterHandle ? `@${r.reporterHandle}` : 'a reporter'} · ${when(r.createdAt)}`
                        return (
                          <li class="moderate-report">
                            <Show when={canClose()} fallback={<b>{head}</b>}>
                              <label class="check-row">
                                <input type="checkbox" checked={closing().includes(r.id)} onChange={(e) => setClosing((v) => (e.currentTarget.checked ? [...v, r.id] : v.filter((x) => x !== r.id)))} />
                                <b>{head}</b>
                              </label>
                            </Show>
                            <Show when={r.reason || r.comment}>{(t) => <p class="moderate-report-text">{t()}</p>}</Show>
                          </li>
                        )
                      }}
                    </For>
                  </ul>
                </fieldset>
              </Show>

              <Show when={offered().length} fallback={<p class="muted">Your role here doesn’t offer any action on this.</p>}>
                <div class="form-field">
                  <label for={`${id}-action`} class="form-label">
                    What to do
                  </label>
                  <span class="form-select-wrap">
                    <select id={`${id}-action`} class="form-select" value={action()} onChange={(e) => (setAction(e.currentTarget.value as DirectAction), setError(undefined))}>
                      <For each={offered()}>{(a) => <option value={a}>{ACTION_NAMES[a]}</option>}</For>
                    </select>
                  </span>
                </div>

                <Show when={action() === 'label'}>
                  <fieldset class="moderate-values">
                    <legend class="form-label">Add</legend>
                    <For each={[...(d()?.labelValues ?? []).map((v) => v.identifier), ...(d()?.systemLabelValues ?? []).map((v) => v.identifier)].filter((v) => !sub().labels.some((l) => l.val === v))}>
                      {(v) => (
                        <label class="check-row">
                          <input type="checkbox" checked={addVals().includes(v)} onChange={(e) => toggle(setAddVals, v, e.currentTarget.checked)} />
                          {valueName(v)}
                          <Show when={valueName(v) !== v}>
                            <span class="muted"> ({v})</span>
                          </Show>
                        </label>
                      )}
                    </For>
                  </fieldset>
                  <Show when={removable().length}>
                    <fieldset class="moderate-values">
                      <legend class="form-label">Remove</legend>
                      <For each={removable()}>
                        {(l) => (
                          <label class="check-row">
                            <input type="checkbox" checked={removeVals().includes(l.val)} onChange={(e) => toggle(setRemoveVals, l.val, e.currentTarget.checked)} />
                            {valueName(l.val)}
                          </label>
                        )}
                      </For>
                    </fieldset>
                  </Show>
                  <Show when={audiences().length}>
                    <div class="form-field">
                      <label for={`${id}-aud`} class="form-label">
                        Who sees the new labels
                      </label>
                      <span class="form-select-wrap">
                        <select id={`${id}-aud`} class="form-select" value={audience()} onChange={(e) => setAudience(e.currentTarget.value)}>
                          <option value="">Everyone the labeler is shown to</option>
                          <For each={audiences()}>{(a) => <option value={a.id}>{a.name}</option>}</For>
                        </select>
                      </span>
                    </div>
                  </Show>
                </Show>

                <Show when={action() === 'tag'}>
                  <div class="form-field">
                    <label for={`${id}-tadd`} class="form-label">
                      Tags to add (commas between)
                    </label>
                    <input id={`${id}-tadd`} class="input" value={tagsAdd()} onInput={(e) => setTagsAdd(e.currentTarget.value)} />
                  </div>
                  <div class="form-field">
                    <label for={`${id}-trem`} class="form-label">
                      Tags to remove
                    </label>
                    <input id={`${id}-trem`} class="input" value={tagsRemove()} onInput={(e) => setTagsRemove(e.currentTarget.value)} />
                  </div>
                </Show>

                <Show when={(action() === 'takedown' || action() === 'reverseTakedown' || action() === 'schedule') && d()}>
                  {(info) => (
                    <>
                      <Show when={info().policies.length}>
                        <div class="form-field">
                          <label for={`${id}-pol`} class="form-label">
                            Policy
                          </label>
                          <span class="form-select-wrap">
                            <select id={`${id}-pol`} class="form-select" value={policy()} onChange={(e) => setPolicy(e.currentTarget.value)}>
                              <option value="">{action() === 'reverseTakedown' ? 'None' : 'Choose…'}</option>
                              <For each={info().policies}>{(p) => <option value={p}>{p}</option>}</For>
                            </select>
                          </span>
                        </div>
                      </Show>
                      <Show when={info().severityLevels.length}>
                        <div class="form-field">
                          <label for={`${id}-sev`} class="form-label">
                            Severity
                          </label>
                          <span class="form-select-wrap">
                            <select id={`${id}-sev`} class="form-select" value={severity()} onChange={(e) => setSeverity(e.currentTarget.value)}>
                              <option value="">{action() === 'reverseTakedown' ? 'None' : 'Choose…'}</option>
                              <For each={info().severityLevels}>{(v) => <option value={v}>{v}</option>}</For>
                            </select>
                          </span>
                        </div>
                      </Show>
                    </>
                  )}
                </Show>

                <Show when={action() === 'schedule'}>
                  <div class="form-field">
                    <label for={`${id}-at`} class="form-label">
                      When
                    </label>
                    <input id={`${id}-at`} class="input" type="datetime-local" value={at()} onInput={(e) => setAt(e.currentTarget.value)} />
                  </div>
                </Show>

                <Show when={action() === 'flag' && d()?.flagTargets?.length}>
                  <div class="form-field">
                    <label for={`${id}-ft`} class="form-label">
                      Flag to
                    </label>
                    <span class="form-select-wrap">
                      <select id={`${id}-ft`} class="form-select" value={flagTarget()} onChange={(e) => setFlagTarget(e.currentTarget.value)}>
                        <For each={d()?.flagTargets ?? []}>{(t) => <option value={t.did}>{t.name}</option>}</For>
                      </select>
                    </span>
                  </div>
                  <div class="form-field">
                    <label for={`${id}-fr`} class="form-label">
                      Reason
                    </label>
                    <span class="form-select-wrap">
                      <select id={`${id}-fr`} class="form-select" value={flagReason()} onChange={(e) => setFlagReason(e.currentTarget.value)}>
                        <For each={target()?.reasonTypes ?? []}>{(r) => <option value={r}>{reasonName(r)}</option>}</For>
                      </select>
                    </span>
                  </div>
                  <Show when={target()?.canEscalate}>
                    <label class="check-row">
                      <input type="checkbox" checked={flagEscalate()} onChange={(e) => setFlagEscalate(e.currentTarget.checked)} />
                      Also escalate it there
                    </label>
                  </Show>
                </Show>

                <Show when={['label', 'takedown', 'mute', 'muteReporter', 'schedule'].includes(action())}>
                  <div class="form-field">
                    <label for={`${id}-hrs`} class="form-label">
                      {action() === 'mute' ? 'For how many hours' : 'For how many hours (empty: until undone)'}
                    </label>
                    <input id={`${id}-hrs`} class="input" type="number" inputMode="numeric" min="1" step="1" value={hours()} onInput={(e) => setHours(e.currentTarget.value)} />
                  </div>
                </Show>

                <div class="form-field">
                  <label for={`${id}-note`} class="form-label">
                    {action() === 'comment' ? 'Comment' : 'Note (for the team)'}
                  </label>
                  <textarea id={`${id}-note`} class="input" rows={3} value={comment()} onInput={(e) => setComment(e.currentTarget.value)} />
                </div>

                <div role="status" aria-live="polite" class="moderate-said">
                  <Show when={said()}>
                    {(r) => (
                      <>
                        <p>{r().text}</p>
                        <Show when={r().steps?.length}>
                          <ul>
                            <For each={r().steps}>{(step) => <li>{step}</li>}</For>
                          </ul>
                        </Show>
                      </>
                    )}
                  </Show>
                </div>
                <Show when={error()}>
                  <p class="setting-error-inline" role="alert">
                    {error()}
                  </p>
                </Show>
              </Show>

              <Show when={sub().events.length}>
                <details class="moderate-events">
                  <summary>Last {sub().events.length === 1 ? 'event' : `${sub().events.length} events`}</summary>
                  <ul>
                    <For each={sub().events}>
                      {(ev) => (
                        <li>
                          <b>{ev.action.replace(/^.*#?modEvent/, '').replace(/([a-z])([A-Z])/g, '$1 $2')}</b> · {when(ev.createdAt)}
                          <Show when={ev.createLabelVals?.length}> · +{ev.createLabelVals!.join(', +')}</Show>
                          <Show when={ev.negateLabelVals?.length}> · −{ev.negateLabelVals!.join(', −')}</Show>
                          <Show when={ev.addedTags?.length}> · tags +{ev.addedTags!.join(', +')}</Show>
                          <Show when={ev.removedTags?.length}> · tags −{ev.removedTags!.join(', −')}</Show>
                          <Show when={ev.durationInHours}> · {ev.durationInHours} h</Show>
                          <Show when={ev.comment}>{(t) => <p class="muted">{t()}</p>}</Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </details>
              </Show>
            </>
          )}
        </Show>

        <div class="dialog-actions">
          <button type="button" class="btn" onClick={props.onClose}>
            Close
          </button>
          <Show when={s() && offered().length}>
            <button type="submit" class="btn primary" disabled={busy()} aria-disabled={busy()}>
              {busy() ? 'Sending…' : action() ? ACTION_NAMES[action() as DirectAction] : 'Apply'}
            </button>
          </Show>
        </div>
      </form>
    </Dialog>
  )
}
