import {createMemo, createResource, createSignal, createUniqueId, For, onMount, Show} from 'solid-js'

import {choicesFrom, type FrontChoice, frontMembersFrom, isKnownStatus} from '#/horizon/identity/edit/front-model'
import {MEMBER_PRONOUN_LIMITS, type PronounRow, rowsFromSets, rowsValid, setsFromRows} from '#/horizon/identity/edit/pronoun-rows'
import {COLOR_PRESETS, MEMBER_TYPE_SUGGESTIONS, ROLE_SUGGESTIONS} from '#/horizon/identity/edit/suggestions'
import {formatMemberLabel, formatSets} from '#/horizon/identity/format'
import {type PluralFront, type PluralMember, type PluralSystem} from '#/horizon/identity/parse'
import {type IdentityAnswer, identityQueryOptions} from '#/horizon/identity/queries'
import {
  createMember,
  deleteMember,
  FRONT_MAX_MEMBERS,
  frontProblem,
  type MemberImages,
  type MemberInput,
  memberProblem,
  PluralRemovalIncompleteError,
  removePluralSystem,
  saveFront,
  saveSystem,
  setUpSystem,
  systemProblem,
  updateMember,
} from '#/horizon/identity/writes'

import {compressImage} from '../../shims/gallery'
import {AVATAR, BANNER, drawFrame, type Frame, loadImage} from '../lib/crop'
import {useApp} from '../state/api-context'
import {useScrollRoot} from '../state/scroll-root'
import {setScreenTitle} from '../state/titles'
import {focusAfter, neighbourOf} from '../lib/focus'
import {FrameControls} from './EditProfile'
import {EmojiButton} from './EmojiPicker'
import {BackIcon, CameraIcon, CloseIcon, TrashIcon} from './Icons'
import {MemberSwatch, memberImageUrl} from './PostIdentity'
import {PronounSets} from './PronounSets'
import {SystemAccountsSection} from './SystemAccounts'
import {announceDeck} from '../state/deck'

/*
 * Edit profile's Plurality tab, on the page:
 * - not set up: what a plural system is here, and "Set up a plural system";
 * - the system: name, description, collective noun, member count, saved on
 *   their own;
 * - the front: who's fronting (each with a status), the state and a
 *   comment, or nobody, saved on its own (the shared front switcher, in
 *   place);
 * - the members, each opening the member editor in place, and "Add member";
 * - removing the plural system, after a check.
 * Every save writes over the record as it was read (a change made elsewhere
 * in the meantime is refused, not overwritten).
 */
type QC = {fetchQuery: (o: unknown) => Promise<unknown>}
type Listed = {rkey: string; cid?: string; value: PluralMember}
type MemberList = {members: Listed[]; partial: boolean}

const STATUSES = [
  {value: 'engaging', label: 'Engaging'},
  {value: 'co-conscious', label: 'Co-conscious'},
  {value: 'observing', label: 'Observing'},
  {value: 'dormant', label: 'Dormant'},
  {value: 'nonverbal', label: 'Nonverbal'},
  {value: 'blurry', label: 'Blurry'},
]
const STATES = [
  {value: 'solo', label: 'Solo'},
  {value: 'co-fronting', label: 'Co-fronting'},
  {value: 'switching', label: 'Switching'},
  {value: 'blurry', label: 'Blurry'},
  {value: 'unknown', label: 'Unknown'},
]

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : undefined
const graphemes = (s: string) => (segmenter ? [...segmenter.segment(s)].length : [...s].length)

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const conflictText = (e: unknown) =>
  e instanceof Error && /conflict|swap|InvalidSwap/i.test(`${e.name} ${e.message}`) ? 'This changed somewhere else since it loaded. It has been loaded again; check it and save once more.' : message(e)

export function PluralityEditor(props: {startAt?: 'front'}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const writer = () => ({did: c.did, pdsClient: c.pdsClient, queryClient: c.queryClient as never})
  const qc = c.queryClient as QC
  const fresh = <T,>(kind: string, args: Record<string, string>) => qc.fetchQuery({...identityQueryOptions(kind, args), staleTime: 0}) as Promise<T>
  const [reads, {refetch}] = createResource(async () => {
    const did = c.did
    const [system, front, members] = await Promise.all([
      fresh<IdentityAnswer<PluralSystem>>('system', {did}),
      fresh<IdentityAnswer<PluralFront>>('front', {did}).catch(() => undefined),
      fresh<MemberList>('members', {did}).catch(() => undefined),
    ])
    return {system, front, members}
  })
  const r = () => (reads.error ? undefined : reads())
  const sys = () => (r()?.system.kind === 'record' ? (r()!.system as {value: PluralSystem}).value : undefined)
  const [editing, setEditingNow] = createSignal<string | 'new'>()
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const membersId = createUniqueId()
  let root: HTMLDivElement | undefined
  let addMemberBtn: HTMLButtonElement | undefined
  /*
   * The member editor takes the list's place: its heading takes focus as it
   * opens (MemberEditor), and on the way back focus returns to the member's
   * row, else Add member (WCAG 2.4.3).
   */
  const setEditing = (key: string | 'new' | undefined) => {
    const was = editing()
    setEditingNow(key)
    if (key === undefined && was !== undefined) {
      focusAfter([
        () => (was === 'new' ? null : root?.querySelector(`.pl-member[data-rkey="${CSS.escape(was)}"]`)),
        () => addMemberBtn,
        () => document.getElementById(membersId),
      ])
    }
  }

  /*
   * Every save says how it went (WCAG 4.1.3), through the always-there live
   * region: `done` once it's saved, the error if it isn't (also shown above).
   */
  const run = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setError(undefined)
    try {
      await what()
      await refetch()
      announceDeck(done)
      return true
    } catch (e) {
      const text = e instanceof PluralRemovalIncompleteError ? 'Some members couldn’t be removed. Try again to finish.' : conflictText(e)
      setError(text)
      announceDeck(`Not saved. ${text}`)
      void refetch()
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="plurality" ref={root}>
      <Show when={error()}>
        <p class="ep-error">
          {error()}
        </p>
      </Show>
      <Show when={!reads.loading || reads()} fallback={<p class="muted pad">Loading…</p>}>
        <Show
          when={r()}
          fallback={
            <div class="ep-inline-note">
              <span>Your plural system couldn’t be loaded.</span>
              <button type="button" class="btn" onClick={() => void refetch()}>
                Try again
              </button>
            </div>
          }
        >
          <Show
            when={sys()}
            fallback={
              <>
              <section class="ep-section ep-setup">
                <h2>Plural system</h2>
                <p>
                  If you're a plural system (several people sharing one body), you can list your members here, say who's fronting, and post as them. People will see your members' names
                  on your posts and profile.
                </p>
                <button
                  type="button"
                  class="btn primary"
                  aria-disabled={busy()}
                  onClick={() => {
                    if (busy()) return
                    void run(() => setUpSystem(writer()), 'Plural system set up').then((ok) => {
                      /* The set-up section is replaced by the system's own: focus its first heading. */
                      if (ok) focusAfter(() => root?.querySelector('h2'))
                    })
                  }}
                >
                  Set up a plural system
                </button>
              </section>
              {/* System accounts need no plural system (SA-1). */}
              <SystemAccountsSection />
              </>
            }
          >
            <Show
              when={editing()}
              fallback={
                <>
                  <SystemFields system={sys()!} busy={busy()} onSave={(input) => run(() => saveSystem(writer(), r()!.system, input), 'System saved')} />
                  <FrontEditor members={r()!.members} front={r()!.front} focus={props.startAt === 'front'} busy={busy()} onSave={(input) => run(() => saveFront(writer(), r()!.front, input), 'Front saved')} />
                  <section class="ep-section" aria-labelledby={membersId}>
                    <h2 id={membersId}>Members</h2>
                    <Show when={r()!.members} fallback={<p class="muted">Members couldn’t be loaded right now.</p>}>
                      {(list) => (
                        <>
                          <Show when={list().members.length} fallback={<p class="muted">No members yet.</p>}>
                            <ul class="pl-members">
                              <For each={list().members}>
                                {(m) => (
                                  <li>
                                    <button type="button" class="pl-member" data-rkey={m.rkey} onClick={() => setEditing(m.rkey)} aria-label={`Edit ${m.value.displayName}`}>
                                      <MemberPic did={c.did} member={m.value} size={36} />
                                      <span class="pl-member-names">
                                        <span>
                                          <MemberSwatch color={m.value.color} small />
                                          <b>
                                            <bdi>{formatMemberLabel(m.value)}</bdi>
                                          </b>
                                        </span>
                                        <Show when={formatSets(m.value.pronouns)}>{(p) => <span class="muted">{p()}</span>}</Show>
                                      </span>
                                      <span class="pl-member-edit" aria-hidden="true">
                                        Edit
                                      </span>
                                    </button>
                                  </li>
                                )}
                              </For>
                            </ul>
                          </Show>
                          <Show when={list().partial}>
                            <p class="muted">And more</p>
                          </Show>
                        </>
                      )}
                    </Show>
                    <button ref={addMemberBtn} type="button" class="btn" onClick={() => setEditing('new')}>
                      Add member
                    </button>
                  </section>
                  <RemoveSystem busy={busy()} onRemove={() => run(() => removePluralSystem(writer()), 'Plural system removed')} />
                  {/* Separate from the plural system above: Remove belongs to it, system accounts don't. */}
                  <SystemAccountsSection />
                </>
              }
            >
              {(key) => (
                <MemberEditor
                  did={c.did}
                  listed={key() === 'new' ? undefined : r()!.members?.members.find((m) => m.rkey === key())}
                  others={(r()!.members?.members ?? []).filter((m) => m.rkey !== key())}
                  busy={busy()}
                  onBack={() => setEditing(undefined)}
                  onSave={async (input, images) => {
                    const listed = key() === 'new' ? undefined : r()!.members?.members.find((m) => m.rkey === key())
                    const ok = await run(() => (listed ? updateMember(writer(), listed.rkey, listed, input, images) : createMember(writer(), input, images)), 'Member saved')
                    if (ok) setEditing(undefined)
                  }}
                  onDelete={async () => {
                    const ok = await run(() => deleteMember(writer(), key(), r()!.front), 'Member deleted')
                    if (ok) setEditing(undefined)
                  }}
                />
              )}
            </Show>
          </Show>
        </Show>
      </Show>
    </div>
  )
}

function MemberPic(props: {did: string; member: PluralMember; size: number}) {
  return (
    <span class="member-pic" style={{width: `${props.size}px`, height: `${props.size}px`}} aria-hidden="true">
      <Show when={props.member.avatar} fallback={<span class="member-pic-initial" style={{background: props.member.color ?? undefined}}>{(props.member.displayName.trim() || '?').slice(0, 1).toUpperCase()}</span>}>
        {(b) => <img src={memberImageUrl(props.did, b(), 'avatar_thumbnail')} alt="" loading="lazy" />}
      </Show>
    </span>
  )
}

function Field(props: {
  id: string
  label: string
  value: string
  max: number
  onInput: (v: string) => void
  multiline?: boolean
  placeholder?: string
  required?: boolean
  /** A problem with this field shown elsewhere (its id), and whether it applies now. */
  problemId?: string
  invalid?: boolean
}) {
  const n = () => graphemes(props.value.trim())
  const over = () => n() > props.max
  const describedBy = () => [`${props.id}-count`, props.invalid && props.problemId].filter(Boolean).join(' ')
  return (
    <div class="ep-field">
      <div class="ep-label-row">
        <label for={props.id}>
          {props.label}
          <Show when={props.required}>
            <span aria-hidden="true"> *</span>
          </Show>
        </label>
        {/* Drawn as "70/64"; said as "70 of 64 characters, 6 over" (WCAG 3.3.1). */}
        <span id={`${props.id}-count`} class="ep-count" classList={{over: over()}}>
          <span aria-hidden="true">
            {n()}/{props.max}
          </span>
          <span class="sr">
            {n()} of {props.max} characters{over() ? `, ${n() - props.max} over` : ''}
          </span>
        </span>
      </div>
      <Show
        when={props.multiline}
        fallback={
          <input
            id={props.id}
            class="input"
            value={props.value}
            placeholder={props.placeholder}
            required={props.required}
            aria-invalid={over() || !!props.invalid}
            aria-describedby={describedBy()}
            onInput={(e) => props.onInput(e.currentTarget.value)}
          />
        }
      >
        <textarea
          id={props.id}
          class="input"
          rows={3}
          value={props.value}
          placeholder={props.placeholder}
          aria-invalid={over() || !!props.invalid}
          aria-describedby={describedBy()}
          onInput={(e) => props.onInput(e.currentTarget.value)}
        />
      </Show>
    </div>
  )
}

function SystemFields(props: {system: PluralSystem; busy: boolean; onSave: (input: {name: string; description: string; collectiveNoun: string; memberCount: string}) => Promise<boolean>}) {
  const id = createUniqueId()
  const start = () => ({
    name: props.system.name ?? '',
    description: props.system.description ?? '',
    collectiveNoun: props.system.collectiveNoun ?? '',
    memberCount: props.system.memberCount ?? '',
  })
  const [v, setV] = createSignal(start())
  const dirty = () => JSON.stringify(v()) !== JSON.stringify(start())
  const problem = () => systemProblem(v())
  return (
    <section class="ep-section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Your system</h2>
      <Field id={`${id}-name`} label="Name" value={v().name} max={64} onInput={(x) => setV({...v(), name: x})} placeholder="e.g. The Flock" />
      <Field id={`${id}-desc`} label="Description" value={v().description} max={256} multiline onInput={(x) => setV({...v(), description: x})} />
      <div class="ep-two">
        <Field id={`${id}-noun`} label="Collective noun" value={v().collectiveNoun} max={32} onInput={(x) => setV({...v(), collectiveNoun: x})} placeholder="e.g. flock" />
        <Field id={`${id}-count`} label="Member count" value={v().memberCount} max={16} onInput={(x) => setV({...v(), memberCount: x})} placeholder="e.g. 20+" />
      </div>
      <p class="ep-help">Member count is what you'd like shown; leave it empty to count your listed members.</p>
      <div class="ep-actions">
        <button type="button" class="btn" disabled={!dirty() || props.busy} onClick={() => setV(start())}>
          Undo changes
        </button>
        <button
          type="button"
          class="btn primary"
          aria-disabled={!dirty() || !!problem() || props.busy}
          onClick={() => {
            if (!dirty() || problem() || props.busy) return
            void props.onSave(v())
          }}
        >
          Save system
        </button>
      </div>
    </section>
  )
}

/* the shared front switcher, in place. */
/*
 * Choosing who's fronting from the profile itself: the same switcher, opened
 * in place under the front indicator (not the edit page). Closes once saved.
 */
export function FrontSwitcher(props: {onDone: (saved: boolean) => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const qc = c.queryClient as QC
  const fresh = <T,>(kind: string) => qc.fetchQuery({...identityQueryOptions(kind, {did: c.did}), staleTime: 0}) as Promise<T>
  const [reads, {refetch}] = createResource(async () => {
    const [front, members] = await Promise.all([fresh<IdentityAnswer<PluralFront>>('front').catch(() => undefined), fresh<MemberList>('members').catch(() => undefined)])
    return {front, members}
  })
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  return (
    <div
      class="front-switcher"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          props.onDone(false)
        }
      }}
    >
      <Show when={error()}>
        <p class="ep-error">
          {error()}
        </p>
      </Show>
      <Show when={reads()} fallback={<p class="muted">Loading…</p>}>
        {(r) => (
          <FrontEditor
            members={r().members}
            front={r().front}
            focus
            busy={busy()}
            onCancel={() => props.onDone(false)}
            onSave={async (input) => {
              setBusy(true)
              setError(undefined)
              try {
                await saveFront({did: c.did, pdsClient: c.pdsClient, queryClient: c.queryClient as never}, r().front, input)
                announceDeck('Front saved')
                props.onDone(true)
                return true
              } catch (e) {
                setError(conflictText(e))
                announceDeck(`Front not saved. ${conflictText(e)}`)
                void refetch()
                return false
              } finally {
                setBusy(false)
              }
            }}
          />
        )}
      </Show>
    </div>
  )
}

/* The front switcher as a page in the profile's own place (its column, or the page), with a way back. */
export function FrontPage(props: {onDone: (saved: boolean) => void}) {
  const scroll = useScrollRoot()
  const titleId = createUniqueId()
  let heading: HTMLHeadingElement | undefined
  onMount(() => {
    scroll.scrollTo(0)
    setScreenTitle('Front')
    /* The page took the place of the button that opened it (WCAG 2.4.3); the switcher's first control takes focus once it loads. */
    focusAfter(() => heading)
  })
  return (
    <div class="edit-page" role="region" aria-labelledby={titleId}>
      <div class="ep-bar">
        <button type="button" class="ep-bar-btn" aria-label="Back to your profile" title="Back" onClick={() => props.onDone(false)}>
          <BackIcon />
        </button>
        <h1 id={titleId} ref={heading} tabIndex={-1}>
          Who’s fronting
        </h1>
      </div>
      <div class="plurality">
        <FrontSwitcher onDone={props.onDone} />
      </div>
    </div>
  )
}

function FrontEditor(props: {
  members: MemberList | undefined
  front: IdentityAnswer<PluralFront> | undefined
  focus: boolean
  busy: boolean
  onCancel?: () => void
  onSave: (input: {members: Array<{id: string; status?: string}>; state: string; comment: string}) => Promise<boolean>
}) {
  const id = createUniqueId()
  let section: HTMLElement | undefined
  const read = () => (props.front?.kind === 'record' ? (props.front as {value: PluralFront}).value : undefined)
  const [choices, setChoices] = createSignal<Map<string, FrontChoice>>(choicesFrom(read()))
  const stateRead = () => read()?.state ?? ''
  const [state, setState] = createSignal(stateRead())
  const [stateOther, setStateOther] = createSignal(!!stateRead() && !STATES.some((s) => s.value === stateRead()))
  const [comment, setComment] = createSignal(read()?.comment ?? '')
  onMount(() => {
    if (props.focus && section) {
      section.scrollIntoView({block: 'start'})
      section.querySelector<HTMLElement>('input, select, button')?.focus({preventScroll: true})
    }
  })
  const list = () => props.members
  const input = () => ({members: list() ? frontMembersFrom(choices(), list()!) : [], state: state().trim(), comment: comment().trim()})
  const full = () => choices().size >= FRONT_MAX_MEMBERS
  const problem = () => frontProblem(input())
  const toggle = (rkey: string, on: boolean) => {
    const next = new Map(choices())
    if (on) next.set(rkey, {status: 'engaging', other: false})
    else next.delete(rkey)
    setChoices(next)
  }
  const setStatus = (rkey: string, choice: FrontChoice) => setChoices(new Map(choices()).set(rkey, choice))
  const when = () => {
    const at = read()?.setAt
    return at ? new Date(at).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'}) : undefined
  }
  return (
    <section class="ep-section" aria-labelledby={`${id}-h`} ref={section}>
      <h2 id={`${id}-h`}>Front</h2>
      <Show when={when()}>
        <p class="ep-help">Last switched {when()}.</p>
      </Show>
      <Show when={list()?.members.length} fallback={<p class="muted">Add members below first, then choose who's fronting.</p>}>
        <fieldset class="pl-front">
          <legend class="sr">Who’s fronting</legend>
          <For each={list()!.members}>
            {(m) => {
              const on = () => choices().has(m.rkey)
              const choice = () => choices().get(m.rkey)
              return (
                <div class="pl-front-row" classList={{on: on()}}>
                  <label class="pl-front-who">
                    <input type="checkbox" checked={on()} disabled={!on() && full()} onChange={(e) => toggle(m.rkey, e.currentTarget.checked)} />
                    <MemberSwatch color={m.value.color} small />
                    <bdi>{formatMemberLabel(m.value)}</bdi>
                  </label>
                  <Show when={on()}>
                    <label class="sr" for={`${id}-st-${m.rkey}`}>
                      Status for {m.value.displayName}
                    </label>
                    <select
                      id={`${id}-st-${m.rkey}`}
                      class="input pl-select"
                      value={choice()!.other ? 'other' : choice()!.status}
                      onChange={(e) => {
                        const v = e.currentTarget.value
                        setStatus(m.rkey, v === 'other' ? {status: '', other: true} : {status: v, other: false})
                      }}
                    >
                      <For each={STATUSES}>{(s) => <option value={s.value}>{s.label}</option>}</For>
                      <option value="other">Other…</option>
                    </select>
                    <Show when={choice()!.other}>
                      <input
                        class="input pl-other"
                        aria-label={`Status for ${m.value.displayName}, in your words`}
                        value={choice()!.status}
                        placeholder="Status"
                        maxLength={64}
                        onInput={(e) => setStatus(m.rkey, {status: e.currentTarget.value, other: true})}
                      />
                    </Show>
                  </Show>
                </div>
              )
            }}
          </For>
          <Show when={full()}>
            <p class="ep-help">Up to {FRONT_MAX_MEMBERS} members.</p>
          </Show>
        </fieldset>
      </Show>
      <div class="ep-two">
        <div class="ep-field">
          <div class="ep-label-row">
            <label for={`${id}-state`}>State</label>
          </div>
          <select
            id={`${id}-state`}
            class="input"
            value={stateOther() ? 'other' : state()}
            onChange={(e) => {
              const v = e.currentTarget.value
              setStateOther(v === 'other')
              setState(v === 'other' ? '' : v)
            }}
          >
            <option value="">None</option>
            <For each={STATES}>{(s) => <option value={s.value}>{s.label}</option>}</For>
            <option value="other">Other…</option>
          </select>
          <Show when={stateOther()}>
            <input class="input" aria-label="State, in your words" value={state()} placeholder="State" onInput={(e) => setState(e.currentTarget.value)} />
          </Show>
        </div>
      </div>
      <Field
        id={`${id}-comment`}
        label="Comment"
        value={comment()}
        max={256}
        multiline
        onInput={setComment}
        placeholder="Anything to add"
        problemId={`${id}-problem`}
        invalid={!!problem() && problem() !== 'tooManyMembers'}
      />
      <Show when={problem()}>
        <p id={`${id}-problem`} class="ep-warn">
          {problem() === 'tooManyMembers' ? `Up to ${FRONT_MAX_MEMBERS} members.` : 'Something here is too long.'}
        </p>
      </Show>
      <div class="ep-actions">
        <Show when={props.onCancel}>
          <button type="button" class="btn" onClick={() => props.onCancel!()}>
            Cancel
          </button>
        </Show>
        <button
          type="button"
          class="btn"
          aria-disabled={props.busy || !list()}
          onClick={() => {
            if (props.busy || !list()) return
            setChoices(new Map())
            void props.onSave({members: [], state: state().trim(), comment: comment().trim()})
          }}
        >
          Nobody fronting
        </button>
        <button
          type="button"
          class="btn primary"
          aria-disabled={props.busy || !!problem() || !list()}
          aria-describedby={problem() ? `${id}-problem` : undefined}
          onClick={() => {
            if (props.busy || problem() || !list()) return
            void props.onSave(input())
          }}
        >
          Save front
        </button>
      </div>
    </section>
  )
}

function RemoveSystem(props: {busy: boolean; onRemove: () => Promise<boolean>}) {
  const [asking, setAsking] = createSignal(false)
  let askBtn: HTMLButtonElement | undefined
  const keep = () => {
    setAsking(false)
    focusAfter(() => askBtn)
  }
  return (
    <section class="ep-section ep-danger">
      <h2>Remove plural system</h2>
      <Show
        when={asking()}
        fallback={
          <>
            <p class="ep-help">Removes your system, its members and its front. Posts you made as members keep their names only while the members exist.</p>
            <button ref={askBtn} type="button" class="btn danger" onClick={() => setAsking(true)}>
              Remove plural system…
            </button>
          </>
        }
      >
        <div
          class="ep-confirm"
          role="alertdialog"
          aria-label="Remove your plural system?"
          onKeyDown={(e) => {
            /* Escape means Keep it (and the page under it doesn't close). */
            if (e.key !== 'Escape') return
            e.preventDefault()
            keep()
          }}
        >
          <span>Remove your system, every member and the front? This can’t be undone.</span>
          <button type="button" class="btn" ref={(el) => queueMicrotask(() => el.focus())} onClick={keep}>
            Keep it
          </button>
          <button
            type="button"
            class="btn danger"
            aria-disabled={props.busy}
            onClick={() => {
              if (props.busy) return
              void props.onRemove()
            }}
          >
            Remove
          </button>
        </div>
      </Show>
    </section>
  )
}

type Slot = 'avatar' | 'banner'
type Picked = {src: string; img: HTMLImageElement; frame: Frame}

/* A list of short values (roles, member types) as removable chips, with suggestions. */
function TagField(props: {id: string; label: string; values: string[]; max: number; suggestions: readonly string[]; onValues: (v: string[]) => void}) {
  const [draft, setDraft] = createSignal('')
  let input: HTMLInputElement | undefined
  let box: HTMLDivElement | undefined
  /* Added and removed values are said from a region that's always there (WCAG 4.1.3). */
  const [said, setSaid] = createSignal('')
  const full = () => props.values.length >= props.max
  const add = (v: string) => {
    const t = v.trim()
    if (!t || props.values.includes(t) || full()) return
    props.onValues([...props.values, t])
    setDraft('')
    setSaid(`Added ${t}, ${props.values.length} of ${props.max}.`)
  }
  const removeValue = (v: string) => {
    props.onValues(props.values.filter((x) => x !== v))
    setSaid(`Removed ${v}.`)
  }
  const unused = () => props.suggestions.filter((s) => !props.values.includes(s))
  return (
    <div class="ep-field">
      <div class="ep-label-row">
        <label for={props.id}>{props.label}</label>
        <span id={`${props.id}-count`} class="ep-count">
          <span aria-hidden="true">
            {props.values.length}/{props.max}
          </span>
          <span class="sr">
            {props.values.length} of {props.max}
          </span>
        </span>
        <span class="sr" role="status">
          {said()}
        </span>
      </div>
      <div class="tag-field" ref={box}>
        <For each={props.values}>
          {(v) => (
            <span class="tag">
              {v}
              <button
                type="button"
                class="tag-x"
                aria-label={`Remove ${v}`}
                onClick={(e) => {
                  /* Its tag goes: focus the next tag's ×, else the input. */
                  const next = neighbourOf(e.currentTarget.closest('.tag'), '.tag-x')
                  removeValue(v)
                  focusAfter([next, () => input])
                }}
              >
                <CloseIcon />
              </button>
            </span>
          )}
        </For>
        {/* Kept when full (read-only, saying why), so its label always has a field. */}
        <input
          ref={input}
          id={props.id}
          class="tag-input"
          value={draft()}
          placeholder={full() ? `Up to ${props.max}` : 'Type, then Enter'}
          maxLength={64}
          readOnly={full()}
          aria-describedby={full() ? `${props.id}-full` : `${props.id}-count`}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              add(draft())
            } else if (e.key === 'Backspace' && !draft() && props.values.length) removeValue(props.values[props.values.length - 1]!)
          }}
          onBlur={() => add(draft())}
        />
        <span id={`${props.id}-full`} class="sr">
          {props.max} of {props.max}. Remove one to add another.
        </span>
      </div>
      <Show when={unused().length && props.values.length < props.max}>
        <div class="ep-chips" role="group" aria-label={`Suggested ${props.label.toLowerCase()}`}>
          <For each={unused()}>
            {(s) => (
              <button
                type="button"
                class="ep-chip"
                onClick={(e) => {
                  /* The chip goes once used: focus the next one, else the input. */
                  const next = neighbourOf(e.currentTarget, '.ep-chip')
                  add(s)
                  focusAfter([next, () => input, () => [...(box?.querySelectorAll('.tag-x') ?? [])].pop()])
                }}
              >
                <span aria-hidden="true">+ </span>
                {s}
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}

function MemberEditor(props: {
  did: string
  listed: Listed | undefined
  others: Listed[]
  busy: boolean
  onBack: () => void
  onSave: (input: MemberInput, images: MemberImages) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const id = createUniqueId()
  const m = props.listed?.value
  const [name, setName] = createSignal(m?.displayName ?? '')
  const [desc, setDesc] = createSignal(m?.description ?? '')
  const [emoji, setEmoji] = createSignal(m?.emoji ?? '')
  const [color, setColor] = createSignal(m?.color ?? '')
  const [rows, setRows] = createSignal<PronounRow[]>(rowsFromSets(m?.pronouns ?? []))
  const [roles, setRoles] = createSignal<string[]>(m?.roles ?? [])
  const [types, setTypes] = createSignal<string[]>(m?.memberTypes ?? [])
  const [age, setAge] = createSignal(m?.agePresentation ?? '')
  const [proxyId, setProxyId] = createSignal(m?.proxy?.id ?? '')
  const [proxyNote, setProxyNote] = createSignal(m?.proxy?.note ?? '')
  const [picked, setPicked] = createSignal<Partial<Record<Slot, Picked | null>>>({})
  const [asking, setAsking] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const inputs: Partial<Record<Slot, HTMLInputElement>> = {}
  let heading: HTMLHeadingElement | undefined
  let deleteBtn: HTMLButtonElement | undefined
  const keepMember = () => {
    setAsking(false)
    focusAfter(() => deleteBtn)
  }
  const swatches: HTMLButtonElement[] = []
  /* The editor took the list's place: its heading takes focus (WCAG 2.4.3). */
  onMount(() => focusAfter(() => heading))

  const input = (): MemberInput => ({
    displayName: name(),
    description: desc(),
    emoji: emoji(),
    color: color(),
    pronouns: setsFromRows(rows()),
    roles: roles(),
    memberTypes: types(),
    agePresentation: age(),
    proxy: proxyId() ? {id: proxyId(), note: proxyNote()} : null,
  })
  const problem = () => memberProblem(input()) ?? (rowsValid(rows(), MEMBER_PRONOUN_LIMITS) ? null : 'pronouns')
  const problemText = () =>
    ({
      displayNameRequired: 'A member needs a name.',
      colorInvalid: 'The colour should look like #A1B2C3.',
      emojiTooLong: 'Up to 4 emoji.',
      pronouns: 'Check the pronoun sets.',
    })[problem() ?? ''] ?? (problem() ? 'Something here is too long.' : '')

  const previews = createMemo(() => {
    const out: Partial<Record<Slot, string>> = {}
    for (const slot of ['avatar', 'banner'] as Slot[]) {
      const p = picked()[slot]
      if (p === null) continue
      if (p) out[slot] = drawFrame(p.img, {aspect: slot === 'avatar' ? 1 : 3, width: slot === 'avatar' ? 200 : 600}, p.frame).path
      else if (m?.[slot]) out[slot] = memberImageUrl(props.did, m[slot]!, slot === 'avatar' ? 'avatar' : 'banner')
    }
    return out
  })
  const pick = async (slot: Slot, file: File | undefined) => {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setError('Please choose a PNG, JPEG or WebP image.')
      return
    }
    setError(undefined)
    const src = URL.createObjectURL(file)
    const img = await loadImage(src)
    setPicked((p) => ({...p, [slot]: {src, img, frame: {zoom: 1, x: 0.5, y: 0.5}}}))
  }
  const prepare = async (slot: Slot) => {
    const p = picked()[slot]
    if (p === undefined) return undefined
    if (p === null) return null
    const shape = slot === 'avatar' ? AVATAR : BANNER
    const framed = drawFrame(p.img, slot === 'avatar' ? {aspect: 1, width: 800} : {aspect: 3, width: 1500}, p.frame)
    const out = await compressImage({alt: '', source: {id: slot, path: framed.path, width: framed.width, height: framed.height, mime: 'image/png'}}, {maxDimension: Math.min(shape.width, slot === 'avatar' ? 800 : 1500), maxSize: 950_000})
    return {path: out.path, mime: out.mime, size: out.size}
  }
  const save = async () => {
    if (problem() || props.busy) return
    try {
      await props.onSave(input(), {avatar: await prepare('avatar'), banner: await prepare('banner')})
    } catch (e) {
      setError(message(e))
    }
  }

  const imageButtons = (slot: Slot) => (
    <span class={`ep-img-btns ep-${slot}-btns`}>
      <input
        ref={(el) => (inputs[slot] = el)}
        class="sr"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void pick(slot, e.currentTarget.files?.[0] ?? undefined)
          e.currentTarget.value = ''
        }}
      />
      <button type="button" class="ep-img-btn" aria-label={`${previews()[slot] ? 'Change' : 'Add'} the member's ${slot === 'avatar' ? 'picture' : 'banner'}`} onClick={() => inputs[slot]?.click()}>
        <CameraIcon />
      </button>
      <Show when={previews()[slot]}>
        <button type="button" class="ep-img-btn" aria-label={`Remove the member's ${slot === 'avatar' ? 'picture' : 'banner'}`} onClick={() => setPicked((p) => ({...p, [slot]: null}))}>
          <TrashIcon />
        </button>
      </Show>
    </span>
  )

  return (
    <section class="member-editor" aria-labelledby={`${id}-h`}>
      <div class="me-head">
        <button type="button" class="ep-bar-btn" aria-label="Back to your system" title="Back" onClick={props.onBack}>
          <BackIcon />
        </button>
        <h2 id={`${id}-h`} ref={heading} tabIndex={-1}>
          {props.listed ? `Edit ${m!.displayName}` : 'New member'}
        </h2>
        <button
          type="button"
          class="btn primary"
          aria-disabled={!!problem() || props.busy}
          aria-busy={props.busy}
          aria-describedby={problemText() ? `${id}-problem` : undefined}
          onClick={() => void save()}
        >
          {props.busy ? 'Saving…' : 'Save member'}
        </button>
      </div>
      <Show when={error()}>
        <p class="ep-error" role="alert">
          {error()}
        </p>
      </Show>
      <div class="ep-preview me-preview">
        <div class="ep-banner">
          <Show when={previews().banner}>{(src) => <img src={src()} alt="" />}</Show>
          {imageButtons('banner')}
        </div>
        <div class="ep-avatar">
          <Show when={previews().avatar} fallback={<span class="member-pic-initial big" style={{background: color() || undefined}}>{(name().trim() || '?').slice(0, 1).toUpperCase()}</span>}>
            {(src) => <img src={src()} alt="" />}
          </Show>
          {imageButtons('avatar')}
        </div>
      </div>
      <Show when={picked().banner}>{(p) => <FrameControls slot="banner" frame={p().frame} onFrame={(frame) => setPicked((all) => ({...all, banner: {...p(), frame}}))} />}</Show>
      <Show when={picked().avatar}>{(p) => <FrameControls slot="avatar" frame={p().frame} onFrame={(frame) => setPicked((all) => ({...all, avatar: {...p(), frame}}))} />}</Show>

      <div class="ep-fields">
        <p class="ep-help">Fields marked * are required.</p>
        <Field id={`${id}-name`} label="Name" value={name()} max={64} onInput={setName} required problemId={`${id}-problem`} invalid={problem() === 'displayNameRequired'} />
        <div class="ep-two">
          <div class="ep-field">
            <div class="ep-label-row">
              <label for={`${id}-emoji`}>Emoji</label>
              <span id={`${id}-emoji-count`} class="ep-count" classList={{over: graphemes(emoji().trim()) > 4}}>
                <span aria-hidden="true">{graphemes(emoji().trim())}/4</span>
                <span class="sr">{graphemes(emoji().trim())} of 4 emoji</span>
              </span>
            </div>
            <span class="me-emoji">
              <input
                id={`${id}-emoji`}
                class="input"
                value={emoji()}
                aria-invalid={problem() === 'emojiTooLong'}
                aria-describedby={[`${id}-emoji-count`, problem() === 'emojiTooLong' && `${id}-problem`].filter(Boolean).join(' ')}
                onInput={(e) => setEmoji(e.currentTarget.value)}
              />
              <EmojiButton class="ep-icon-btn" onPick={(e) => setEmoji((v) => v + e)} />
            </span>
          </div>
          <div class="ep-field">
            <div class="ep-label-row">
              <label for={`${id}-color`}>Colour</label>
            </div>
            <span class="me-color">
              <input type="color" class="me-color-pick" aria-label="Pick a colour" value={/^#[0-9a-f]{6}$/i.test(color()) ? color() : '#888888'} onInput={(e) => setColor(e.currentTarget.value.toUpperCase())} />
              <input
                id={`${id}-color`}
                class="input"
                value={color()}
                placeholder="#A1B2C3"
                maxLength={7}
                aria-invalid={problem() === 'colorInvalid'}
                aria-describedby={problem() === 'colorInvalid' ? `${id}-problem` : undefined}
                onInput={(e) => setColor(e.currentTarget.value)}
              />
            </span>
          </div>
        </div>
        {/*
          * The presets are a radio group: one tab stop (the chosen one, else the
          * first), arrow keys move and choose. "No colour" sits outside it.
          */}
        <div class="me-swatches">
          <div class="me-swatches" role="radiogroup" aria-label="Colour presets">
            <For each={COLOR_PRESETS}>
              {(c, i) => {
                const checked = () => color().toUpperCase() === c.value.toUpperCase()
                const anyChecked = () => COLOR_PRESETS.some((x) => x.value.toUpperCase() === color().toUpperCase())
                return (
                  <button
                    ref={(el) => (swatches[i()] = el)}
                    type="button"
                    role="radio"
                    class="me-swatch"
                    aria-checked={checked()}
                    tabIndex={checked() || (!anyChecked() && i() === 0) ? 0 : -1}
                    aria-label={c.label.message ?? c.value}
                    title={c.label.message ?? c.value}
                    style={{background: c.value}}
                    onClick={() => setColor(c.value)}
                    onKeyDown={(e) => {
                      const n = COLOR_PRESETS.length
                      const k = e.key
                      const to =
                        k === 'ArrowRight' || k === 'ArrowDown' ? (i() + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (i() - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1
                      if (to < 0) return
                      e.preventDefault()
                      setColor(COLOR_PRESETS[to]!.value)
                      swatches[to]?.focus()
                    }}
                  />
                )
              }}
            </For>
          </div>
          <Show when={color()}>
            <button
              type="button"
              class="ep-chip"
              onClick={() => {
                setColor('')
                /* This button goes with the colour: focus the presets. */
                focusAfter(() => swatches[0])
              }}
            >
              No colour
            </button>
          </Show>
        </div>
        <fieldset class="ep-section">
          <legend>Pronouns</legend>
          <PronounSets rows={rows()} onRows={setRows} limits={MEMBER_PRONOUN_LIMITS} label={`${name() || 'This member'}’s pronoun sets`} />
        </fieldset>
        <Field id={`${id}-desc`} label="Description" value={desc()} max={256} multiline onInput={setDesc} />
        <TagField id={`${id}-roles`} label="Roles" values={roles()} max={10} suggestions={ROLE_SUGGESTIONS} onValues={setRoles} />
        <TagField id={`${id}-types`} label="Member types" values={types()} max={5} suggestions={MEMBER_TYPE_SUGGESTIONS} onValues={setTypes} />
        <Field id={`${id}-age`} label="Age presentation" value={age()} max={32} onInput={setAge} />
        <Show when={props.others.length}>
          <div class="ep-field">
            <div class="ep-label-row">
              <label for={`${id}-proxy`}>Speaks through</label>
            </div>
            <select id={`${id}-proxy`} class="input" value={proxyId()} onChange={(e) => setProxyId(e.currentTarget.value)}>
              <option value="">Nobody (speaks for themself)</option>
              <For each={props.others}>{(o) => <option value={o.rkey}>{o.value.displayName}</option>}</For>
            </select>
            <Show when={proxyId()}>
              <Field id={`${id}-proxy-note`} label="Note" value={proxyNote()} max={64} onInput={setProxyNote} placeholder="e.g. when nonverbal" />
            </Show>
          </div>
        </Show>
        <Show when={problemText()}>
          <p id={`${id}-problem`} class="ep-warn">
            {problemText()}
          </p>
        </Show>
        <Show when={props.listed}>
          <section class="ep-section ep-danger">
            <Show
              when={asking()}
              fallback={
                <button ref={deleteBtn} type="button" class="btn danger" onClick={() => setAsking(true)}>
                  Delete member…
                </button>
              }
            >
              <div
                class="ep-confirm"
                role="alertdialog"
                aria-label={`Delete ${m!.displayName}?`}
                onKeyDown={(e) => {
                  /* Escape means Keep (and the page under it doesn't close). */
                  if (e.key !== 'Escape') return
                  e.preventDefault()
                  keepMember()
                }}
              >
                <span>Delete {m!.displayName}? They’ll be taken out of the front too.</span>
                <button type="button" class="btn" ref={(el) => queueMicrotask(() => el.focus())} onClick={keepMember}>
                  Keep
                </button>
                <button
                  type="button"
                  class="btn danger"
                  aria-disabled={props.busy}
                  onClick={() => {
                    if (props.busy) return
                    void props.onDelete()
                  }}
                >
                  Delete
                </button>
              </div>
            </Show>
          </section>
        </Show>
      </div>
    </section>
  )
}
