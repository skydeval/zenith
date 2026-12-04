import {createEffect, createSignal, createUniqueId, For, on, onCleanup, onMount, Show} from 'solid-js'
import {accountLabel} from '../state/handles'

import {servesFeature} from '#/horizon/routing/features'
import {SYSTEM_ACCOUNTS} from '#/horizon/switches'
import {announce} from '#/horizon/system-accounts/announce'
import {queueHandleLookups, rowsFor, type RowState, type SystemAccountRow} from '#/horizon/system-accounts/hooks'
import {ServerIdentifierError, UnresolvedIdentifierError, resolveAccount} from '#/horizon/system-accounts/identity'
import {isInstalledMobileWebApp} from '#/horizon/system-accounts/installed-app'
import {getList, getLists, MAX_SYSTEM_ACCOUNTS} from '#/horizon/system-accounts/list-store'
import {systemAccountsStubActive} from '#/horizon/system-accounts/prism'
import {
  abandonPendingAttempt,
  addSwitcherAccount,
  atCap,
  beginRegistration,
  clearRegistration,
  getRegistration,
  hasPendingAttempt,
  isUsableSwitcherAccount,
  leaveEverySystem,
  outcomeMessage,
  pressSignIn,
  readRegisteredStatus,
  registrationDialogOpened,
  removeSystemAccount,
  retryAdd,
  signInWithAppPassword,
  startAgain,
  startAgainAt,
} from '#/horizon/system-accounts/register'
import {getListLoadState, readList} from '#/horizon/system-accounts/sync'

import {knownAccounts} from '../auth'
import {bumpSystemAccounts, systemAccountsVersion} from '../horizon/system-accounts'
import {takeSystemAccountsFocus} from '../state/system-accounts-store'
import {useApp} from '../state/api-context'
import {focusAfter} from '../lib/focus'
import {Avatar} from './Avatar'
import {Dialog} from './Dialog'
import {PlusIcon} from './Icons'

/*
 * System accounts, the Plurality tab section (system accounts
 * design 4.1–4.6, 5.4.1): other accounts of your system you post, like,
 * repost and follow as from this one without switching. The core
 * modules do the work (the list on prism, each account's sign-in on this
 * device, the add and remove); this is their view, with their
 * wording, states in text (never colour alone), focus moves and
 * announcements.
 */

/** "@lala", or the DID when no handle is known. */
const accountName = (handle: string | undefined, did: string) => accountLabel(did, handle)

/* Every switcher account, as the rows' "ready" state reads them (an account that is both). */
const switcher = () => knownAccounts().map((a) => ({did: a.did, handle: a.handle ?? a.did, service: a.pdsUrl ?? '', isOauthSession: true}))

function statusText(state: RowState): string {
  switch (state) {
    case 'ready':
      return 'Ready on this device'
    case 'signIn':
      return 'Sign in on this device'
    case 'signInAgain':
      return 'Sign in again'
    case 'adding':
      return 'Adding…'
  }
}

export function SystemAccountsSection() {
  return (
    <Show when={SYSTEM_ACCOUNTS}>
      <Section />
    </Show>
  )
}

function Section() {
  const {bridge} = useApp()
  const c = bridge.clients
  const did = c.did
  const current = accountName(c.handle, did)
  const v = systemAccountsVersion
  const rows = () => (v(), rowsFor(did, switcher()))
  const load = () => (v(), getListLoadState(did))
  /* Not served (or prism answered it isn't implemented): the section says so. */
  const served = () => (v(), (systemAccountsStubActive() || servesFeature('account.systemAccounts', did)) && load() !== 'unavailable')
  const hasCache = () => (v(), !!getLists()[did])
  const full = () => rows().length >= MAX_SYSTEM_ACCOUNTS

  const [adding, setAdding] = createSignal(false)
  const [reverify, setReverify] = createSignal<SystemAccountRow>()
  const [removing, setRemoving] = createSignal<SystemAccountRow>()
  let list: HTMLDivElement | undefined
  let addBtn: HTMLButtonElement | undefined
  /* Focus goes to a row once it shows (after an add, or a remove's rollback). */
  const [focusRow, setFocusRow] = createSignal<string>()
  const rowEl = (target: string) => list?.querySelector<HTMLElement>(`[data-did="${CSS.escape(target)}"]`)
  createEffect(
    on([focusRow, rows], ([target]) => {
      if (!target) return
      const el = rowEl(target)
      if (el) {
        setFocusRow(undefined)
        el.focus()
      }
    }),
  )

  /* Read in the background when opened, when stale (5.5). */
  onMount(() => void readList(did, c.pdsClient).finally(bumpSystemAccounts))
  /* "Manage system accounts…" brought you here: the heading, in view and focused. */
  let heading: HTMLHeadingElement | undefined
  onMount(() => {
    if (!takeSystemAccountsFocus()) return
    requestAnimationFrame(() => {
      heading?.scrollIntoView({block: 'start'})
      heading?.focus({preventScroll: true})
    })
  })
  /* Handles the cache doesn't have, looked up one at a time (never through this account). */
  createEffect(() => {
    const missing = rows()
      .filter((r) => !r.handle)
      .map((r) => r.did)
    if (missing.length) queueHandleLookups(missing)
  })

  const retry = () => void readList(did, c.pdsClient, {force: true}).finally(bumpSystemAccounts)
  /*
   * The section's notes are drawn as they apply; a load failure is also
   * spoken, through the announcer (a live region made with its text isn't
   * reliably read, WCAG 4.1.3).
   */
  createEffect(
    on(
      () => served() && load() === 'error' && !hasCache(),
      (failed) => {
        if (failed) announce('Couldn’t load your system accounts.')
      },
      {defer: true},
    ),
  )
  /* Ids unique to this section (a deck can show it more than once). */
  const uid = createUniqueId()
  const headId = `${uid}-head`
  const opensId = `${uid}-opens`

  const onRemove = async (row: SystemAccountRow) => {
    const all = rows()
    const index = all.findIndex((r) => r.did === row.did)
    const next = all[index + 1] ?? all[index - 1]
    const result = await removeSystemAccount(did, row.did, row.handle)
    if (result === 'removed') {
      if (next) setFocusRow(next.did)
      else addBtn?.focus()
    } else setFocusRow(row.did)
  }

  return (
    <section class="ep-section sa-section" aria-labelledby={headId}>
      <h2 id={headId} tabIndex={-1} ref={heading}>
        System accounts
      </h2>
      <span id={opensId} class="sr">
        Opens your server’s sign-in
      </span>
      <p>
        Other accounts that belong to your system. You can post, like, repost and follow as them from {current} without switching. Nobody else can see this list.
      </p>
      <Show when={rows().length}>
        <p class="muted sa-note">Each device signs in to them separately.</p>
      </Show>
      <Show when={!served() && !hasCache()}>
        <p class="muted">
          System accounts aren’t available right now.
        </p>
      </Show>
      <Show when={served() && load() === 'error' && !hasCache()}>
        <p class="muted">
          Couldn’t load your system accounts.
        </p>
        <button type="button" class="btn" aria-label="Try loading your system accounts again" onClick={retry}>
          Try again
        </button>
      </Show>
      <div ref={list} class="sa-rows">
        <For each={rows()}>
          {(row) => {
            const name = () => accountName(row.handle, row.did)
            const needsSignIn = () => row.state === 'signIn' || row.state === 'signInAgain'
            return (
              <div class="sa-row" role="group" data-did={row.did} tabIndex={-1} aria-label={[name(), row.displayName, statusText(row.state)].filter(Boolean).join(', ')}>
                <Show when={row.avatar}>
                  <Avatar profile={{did: row.did, handle: row.handle ?? row.did, avatar: row.avatar}} size={32} noCard />
                </Show>
                <span class="sa-row-text">
                  <b>{name()}</b>
                  <Show when={row.displayName}>{(n) => <span>{n()}</span>}</Show>
                  <span class="muted">{statusText(row.state)}</span>
                </span>
                <Show when={needsSignIn()}>
                  <button
                    type="button"
                    class="btn primary"
                    aria-label={row.state === 'signInAgain' ? `Sign in again as ${name()}` : `Sign in as ${name()} on this device`}
                    aria-describedby={opensId}
                    aria-haspopup="dialog"
                    onClick={() => setReverify(row)}
                  >
                    {row.state === 'signInAgain' ? 'Sign in again' : 'Sign in'}
                  </button>
                </Show>
                <Show when={row.state !== 'adding'}>
                  <button type="button" class="btn" aria-label={`Remove ${name()} from system accounts`} aria-haspopup="dialog" onClick={() => setRemoving(row)}>
                    Remove
                  </button>
                </Show>
              </div>
            )
          }}
        </For>
      </div>
      <div class="sa-add-row">
        <button ref={addBtn} type="button" class="btn primary sa-add" disabled={full() || !served()} aria-haspopup="dialog" onClick={() => setAdding(true)}>
          <PlusIcon />
          Add an account
        </button>
        <Show when={full()}>
          <span class="muted">Up to 31 system accounts</span>
        </Show>
      </div>
      <SystemAccountStatus did={did} handle={c.handle} served={served()} />
      <Show when={adding()}>
        <AddDialog
          registrar={did}
          onClose={() => {
            setAdding(false)
            addBtn?.focus()
          }}
          onDone={(added) => setFocusRow(added)}
        />
      </Show>
      <Show when={reverify()} keyed>
        {(row) => (
          <AddDialog
            registrar={did}
            reverify={{did: row.did, handle: row.handle}}
            onClose={() => {
              setReverify(undefined)
              setFocusRow(row.did)
            }}
            onDone={(signedIn) => setFocusRow(signedIn)}
          />
        )}
      </Show>
      <Show when={removing()} keyed>
        {(row) => {
          const lala = accountName(row.handle, row.did)
          return (
            <ConfirmDialog
              title={`Remove ${lala} from your system accounts?`}
              body={[
                `You won’t be able to post or act as ${lala} from ${current}. This signs ${lala} out of Posting as on this device. Your other devices do the same the next time they open Zenith Social.`,
                `To sign ${lala} out everywhere now, remove Zenith Social from ${lala}’s connected apps at its server.`,
              ]}
              cta="Remove"
              ctaLabel={`Remove ${lala} from system accounts`}
              onCancel={() => {
                setRemoving(undefined)
                rowEl(row.did)?.focus()
              }}
              onConfirm={() => {
                setRemoving(undefined)
                void onRemove(row)
              }}
            />
          )
        }}
      </Show>
    </section>
  )
}

/*
 * A confirm that puts Cancel, the safe choice, first, so it takes the first
 * focus (4.5). The dialog traps focus and Escape cancels.
 */
function ConfirmDialog(props: {title: string; body: string[]; cta: string; ctaLabel: string; onCancel: () => void; onConfirm: () => void}) {
  /* Only one of the two runs: the dialog closing after Confirm (its close event comes a moment later) isn't a Cancel. */
  let settled = false
  const once = (f: () => void) => () => {
    if (settled) return
    settled = true
    f()
  }
  const cancel = once(() => props.onCancel())
  const confirm = once(() => props.onConfirm())
  return (
    <Dialog open onClose={cancel} title={props.title}>
      <For each={props.body}>{(p) => <p class="muted">{p}</p>}</For>
      <div class="dialog-actions">
        <button type="button" class="btn" ref={(el) => queueMicrotask(() => el.focus())} onClick={cancel}>
          Cancel
        </button>
        <button type="button" class="btn danger" aria-label={props.ctaLabel} onClick={confirm}>
          {props.cta}
        </button>
      </div>
    </Dialog>
  )
}

/*
 * The registered account's own view (5.4.1): when some list holds this
 * account, "At least one account can post as @lala in Zenith." and Leave
 * every system. Never which accounts, never how many.
 */
function SystemAccountStatus(props: {did: string; handle: string; served: boolean}) {
  const lala = accountName(props.handle, props.did)
  const [registered, setRegistered] = createSignal<boolean>()
  const [error, setError] = createSignal('')
  const [confirm, setConfirm] = createSignal(false)
  let leaveBtn: HTMLButtonElement | undefined
  createEffect(
    on(
      () => props.served,
      (served) => {
        if (!served) return
        let live = true
        void readRegisteredStatus().then((v) => live && setRegistered(v))
        onCleanup(() => (live = false))
      },
    ),
  )
  const leave = async () => {
    setError('')
    if (await leaveEverySystem()) {
      setRegistered(false)
      announce(`${lala} was removed from every system account list.`)
    } else setError(`Couldn’t remove ${lala} from the lists. Try again.`)
  }
  return (
    <Show when={registered()}>
      <div class="sa-status">
        <p class="muted">At least one account can post as {lala} in Zenith Social.</p>
        <Show when={error()}>
          <p class="ep-error" role="alert">
            {error()}
          </p>
        </Show>
        <button ref={leaveBtn} type="button" class="btn danger" aria-haspopup="dialog" onClick={() => setConfirm(true)}>
          Leave every system
        </button>
        <Show when={confirm()}>
          <ConfirmDialog
            title={`Remove ${lala} from every system account list in Zenith Social?`}
            body={[
              `Anyone who already has ${lala}’s sign-in can still use it. To stop that, change ${lala}’s password or remove Zenith Social from ${lala}’s connected apps at its server.`,
            ]}
            cta="Leave every system"
            ctaLabel="Leave every system"
            onCancel={() => {
              setConfirm(false)
              leaveBtn?.focus()
            }}
            onConfirm={() => {
              setConfirm(false)
              void leave()
            }}
          />
        </Show>
      </div>
    </Show>
  )
}

type Step = 'identify' | 'confirm' | 'signIn' | 'password'
type Target = {did: string; handle?: string; pdsUrl?: string}

/* The server's sign-in in a popup, except in an installed web app on a phone or tablet (an app password there, SA-17). */
const popupAvailable = () => !isInstalledMobileWebApp()

/*
 * "Add an account", and re-verify ("Sign in on this device", "Sign in
 * again"), 4.3, 4.4, 4.6. The registration lives in the core registry, so
 * closing this dialog doesn't end a popup's wait; an outcome after it
 * closed is spoken by the announcer.
 */
export function AddDialog(props: {registrar: string; reverify?: Target; onClose: () => void; onDone: (did: string) => void}) {
  const reg = () => (systemAccountsVersion(), getRegistration())
  const [target, setTarget] = createSignal<Target | undefined>(props.reverify)
  const [step, setStep] = createSignal<Step>(props.reverify ? (popupAvailable() ? 'signIn' : 'password') : 'identify')
  const [identifier, setIdentifier] = createSignal('')
  const [error, setError] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [startedAgain, setStartedAgain] = createSignal(false)
  let closing = false
  const uid = createUniqueId()
  let box: HTMLDivElement | undefined
  let identifyInput: HTMLInputElement | undefined

  /* While open, outcomes are shown and read here (4.6). */
  const closed = registrationDialogOpened()
  onCleanup(() => {
    closed()
    clearRegistration(getRegistration())
  })
  /* A re-verify starts its registration at once, and learns the server. */
  onMount(() => {
    const rv = props.reverify
    if (!rv) return
    beginRegistration(rv, 'reverify')
    if (rv.pdsUrl) return
    resolveAccount(rv.did).then(
      (found) => {
        const now = getRegistration()
        if (now?.did === rv.did && !now.pdsUrl) now.pdsUrl = found.pdsUrl
        setTarget((t) => (t ? {...t, pdsUrl: found.pdsUrl} : t))
      },
      () => {},
    )
  })

  const mine = () => {
    const r = reg()
    const t = target()
    return r && t && r.did === t.did ? r : undefined
  }
  const otherPending = () => {
    const r = reg()
    const t = target()
    return !!r && !!t && r.did !== t.did && hasPendingAttempt(r)
  }
  const pending = () => hasPendingAttempt(mine())
  /* Start again is offered 5 seconds after the press. */
  const againAt = () => startAgainAt(mine() ?? (otherPending() ? reg() : undefined))
  const [againReady, setAgainReady] = createSignal<number>()
  createEffect(
    on(againAt, (at) => {
      if (at === undefined) return
      const timer = setTimeout(() => setAgainReady(at), Math.max(0, at - Date.now()))
      onCleanup(() => clearTimeout(timer))
    }),
  )
  const canStartAgain = () => againAt() !== undefined && againReady() === againAt()

  /* Success closes the dialog; the outcome is then spoken by the announcer. */
  createEffect(() => {
    const m = mine()
    const kind = m?.outcome.kind
    if (!m || closing || (kind !== 'added' && kind !== 'signedIn' && kind !== 'signedInFor')) return
    closing = true
    const message = outcomeMessage(m)
    const doneDid = m.did
    props.onClose()
    if (message) announce(message.text, message.kind)
    props.onDone(doneDid)
  })

  const lala = () => {
    const t = target()
    return t ? accountName(t.handle, t.did) : ''
  }
  const message = () => {
    const m = mine()
    return m ? outcomeMessage(m) : undefined
  }
  const failure = () => (message()?.kind === 'alert' ? message()!.text : undefined)
  /* A step with no registration behind it must never show blank. */
  const lost = () => step() !== 'identify' && !mine() && !otherPending()
  /*
   * Each step replaces the last, and the control that had focus with it:
   * focus goes to the new step's opening line (WCAG 2.4.3). The handle and
   * app password steps focus their own fields.
   */
  const view = () => (otherPending() ? 'other' : lost() ? 'lost' : step())
  /*
   * The dialog's progress, spoken from a region inside it that is always
   * there (the page's announcer is behind the modal; a region made with its
   * text isn't reliably read, WCAG 4.1.3). The same words show in the steps.
   */
  const progress = () => {
    if (otherPending()) return ''
    const kind = mine()?.outcome.kind
    if (kind === 'adding') return 'Adding…'
    if (step() === 'signIn' && pending()) return startedAgain() ? 'If the old sign-in window is still open, close it.' : 'Waiting for the sign-in window at your server.'
    if (step() === 'password' && kind === 'needsAuthFactor') return 'Enter the code your server sent you to finish signing in.'
    return ''
  }
  createEffect(
    on(view, (v) => {
      if (v === 'identify' || v === 'password') return
      focusAfter(() => box?.querySelector('[data-lead]'))
    }),
  )

  const restart = () => {
    setError('')
    if (props.reverify) beginRegistration(props.reverify, 'reverify')
    else {
      setTarget(undefined)
      setStep('identify')
    }
  }

  const onNext = async () => {
    if (busy()) return
    setError('')
    /* An error keeps focus on the handle, which it's about. */
    const fail = (text: string) => {
      setError(text)
      focusAfter(() => identifyInput)
    }
    const value = identifier().trim()
    if (!value) return fail('Enter the account’s handle')
    setBusy(true)
    try {
      const found = await resolveAccount(value)
      const name = accountName(found.handle, found.did)
      if (found.did === props.registrar) return fail('That’s the account you’re signed in as.')
      if (getList(props.registrar)?.accounts.some((x) => x.did === found.did)) return fail(`${name} is already one of your system accounts`)
      if (atCap(props.registrar)) return fail('Up to 31 system accounts')
      const next: Target = {did: found.did, handle: found.handle, pdsUrl: found.pdsUrl}
      setTarget(next)
      beginRegistration(next, 'add')
      if (isUsableSwitcherAccount(found.did)) setStep('confirm')
      else setStep(popupAvailable() ? 'signIn' : 'password')
    } catch (e) {
      if (e instanceof ServerIdentifierError) fail('Enter the account’s handle')
      else if (e instanceof UnresolvedIdentifierError) fail('That account couldn’t be found. Check the handle.')
      else if (e instanceof TypeError) fail('Couldn’t look up that account. Check your connection and try again.')
      else fail('That account couldn’t be found. Check the handle.')
    } finally {
      setBusy(false)
    }
  }

  const title = () => (props.reverify ? `Sign in as ${lala()}` : 'Add an account')

  return (
    <Dialog open onClose={props.onClose} title={title()} closeX>
      <div class="sa-dialog" ref={box}>
        <div class="sr" role="status" aria-live="polite">
          {progress()}
        </div>
        <span id={`${uid}-opens`} class="sr">
          Opens your server’s sign-in
        </span>
        <Show when={step() === 'identify'}>
          <p>Enter the handle of another account in your system. You’ll sign in as it to show it’s yours.</p>
          <label class="sa-field">
            <span>Handle or DID</span>
            <input
              class="input"
              type="text"
              autocapitalize="none"
              autocomplete="off"
              spellcheck={false}
              readOnly={busy()}
              aria-disabled={busy()}
              value={identifier()}
              aria-invalid={!!error()}
              aria-describedby={error() ? `${uid}-error` : undefined}
              ref={(el) => {
                identifyInput = el
                queueMicrotask(() => el.focus())
              }}
              onInput={(e) => {
                setIdentifier(e.currentTarget.value)
                if (error()) setError('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void onNext()
                }
              }}
            />
          </label>
          <Show when={error()}>
            <p id={`${uid}-error`} class="ep-error" role="alert">
              {error()}
            </p>
          </Show>
          <button type="button" class="btn primary sa-wide" aria-disabled={busy()} onClick={() => void onNext()}>
            {busy() ? 'Looking up…' : 'Next'}
          </button>
        </Show>

        <Show when={otherPending() && reg()}>
          {(r) => (
            <>
              <p class="muted" tabIndex={-1} data-lead>
                Finish signing in to {accountName(r().handle, r().did)} first, or start again.
              </p>
              <button type="button" class="btn" onClick={() => void pressSignIn()}>
                Show the sign-in window
              </button>
              <Show when={canStartAgain() && target()}>
                <button
                  type="button"
                  class="btn"
                  onClick={() => {
                    startAgain({...target()!, mode: props.reverify ? 'reverify' : 'add'})
                    setStartedAgain(true)
                  }}
                >
                  Start again
                </button>
              </Show>
            </>
          )}
        </Show>

        <Show when={!otherPending() && step() === 'confirm' && mine()}>
          {(m) => (
            <>
              <p tabIndex={-1} data-lead>
                {lala()} is signed in on this device. Add it to your system accounts?
              </p>
              <Show when={failure()}>
                <p class="ep-error" role="alert">
                  {failure()}
                </p>
              </Show>
              <Show when={m().outcome.kind === 'adding'}>
                <p class="muted">
                  Adding…
                </p>
              </Show>
              <button
                type="button"
                class="btn primary sa-wide"
                aria-label={m().outcome.kind === 'addFailed' ? `Try again to add ${lala()}` : `Add ${lala()} to your system accounts`}
                aria-disabled={m().outcome.kind === 'adding'}
                onClick={() => {
                  if (m().outcome.kind === 'adding') return
                  if (m().outcome.kind === 'addFailed') void retryAdd()
                  else void addSwitcherAccount(m())
                }}
              >
                {m().outcome.kind === 'addFailed' ? 'Try again' : 'Add'}
              </button>
            </>
          )}
        </Show>

        <Show when={!otherPending() && step() === 'signIn' && mine()}>
          {(m) => (
            <>
              <p tabIndex={-1} data-lead>
                <b>{lala()}</b>
              </p>
              <p class="muted">Your server’s page will ask to allow email and chat. Zenith Social asks for the same access as a normal sign-in, and doesn’t use email or chat for Posting as.</p>
              <p class="muted">You’ll have 5 minutes at your server. If you need longer, use an app password.</p>
              <Show when={pending()}>
                <p class="muted">
                  Waiting for the sign-in window at your server.
                </p>
              </Show>
              <Show when={m().outcome.kind === 'adding'}>
                <p class="muted">
                  Adding…
                </p>
              </Show>
              <Show when={failure()}>
                <p class="ep-error" role="alert">
                  {failure()}
                </p>
              </Show>
              <Show
                when={m().outcome.kind === 'addFailed'}
                fallback={
                  <button
                    type="button"
                    class="btn primary sa-wide"
                    aria-describedby={`${uid}-opens`}
                    aria-disabled={m().outcome.kind === 'adding'}
                    onClick={() => {
                      if (m().outcome.kind === 'adding') return
                      setStartedAgain(false)
                      pressSignIn()
                    }}
                  >
                    {pending() ? 'Show the sign-in window' : 'Sign in at your server'}
                  </button>
                }
              >
                <button type="button" class="btn primary sa-wide" aria-label={`Try again to add ${lala()}`} onClick={() => void retryAdd()}>
                  Try again
                </button>
              </Show>
              <Show when={pending() && canStartAgain()}>
                <p class="muted">If you can’t see the sign-in window, or you closed it, choose Start again.</p>
                <button
                  type="button"
                  class="btn"
                  onClick={() => {
                    startAgain()
                    setStartedAgain(true)
                  }}
                >
                  Start again
                </button>
              </Show>
              <Show when={startedAgain() && pending()}>
                <p class="muted">
                  If the old sign-in window is still open, close it.
                </p>
              </Show>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  abandonPendingAttempt()
                  setStep('password')
                }}
              >
                Use an app password instead
              </button>
            </>
          )}
        </Show>

        <Show when={lost()}>
          <p class="ep-error" role="alert" tabIndex={-1} data-lead>
            Something went wrong. Start again.
          </p>
          <button type="button" class="btn" onClick={restart}>
            Start again
          </button>
        </Show>

        <Show when={!otherPending() && step() === 'password' && mine()}>{(m) => <AppPasswordStep kind={m().outcome.kind} lala={lala()} failure={failure()} />}</Show>
      </div>
    </Dialog>
  )
}

function AppPasswordStep(props: {kind: string; lala: string; failure: string | undefined}) {
  const [password, setPassword] = createSignal('')
  const [code, setCode] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  let passwordInput: HTMLInputElement | undefined
  /* A failed sign-in sends focus back to the password (WCAG 2.4.3). */
  createEffect(
    on(
      () => props.failure,
      (f) => {
        if (f) focusAfter(() => passwordInput)
      },
      {defer: true},
    ),
  )
  const needsCode = () => props.kind === 'needsAuthFactor' || !!code()
  const submit = async () => {
    if (busy() || !password() || props.kind === 'adding') return
    setBusy(true)
    try {
      if (props.kind === 'addFailed') await retryAdd()
      else await signInWithAppPassword({password: password(), authFactorToken: code() || undefined})
    } finally {
      setBusy(false)
    }
  }
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submit()
    }
  }
  return (
    <>
      <p>
        <b>{props.lala}</b>
      </p>
      <Show when={isInstalledMobileWebApp()}>
        <p class="muted">In the installed app, add system accounts with an app password. To use your server’s sign-in page instead, open Zenith Social in your browser.</p>
      </Show>
      <p class="muted">Use an app password. Zenith Social keeps it only on this device. You can revoke it at your server at any time.</p>
      <label class="sa-field">
        <span>App password</span>
        <input
          class="input"
          type="password"
          autocomplete="current-password"
          aria-label={`App password for ${props.lala}`}
          aria-invalid={!!props.failure}
          readOnly={busy()}
          aria-disabled={busy()}
          value={password()}
          ref={(el) => {
            passwordInput = el
            queueMicrotask(() => el.focus())
          }}
          onInput={(e) => setPassword(e.currentTarget.value)}
          onKeyDown={onEnter}
        />
      </label>
      <Show when={needsCode()}>
        <label class="sa-field">
          <span>Sign-in code</span>
          <input
            class="input"
            type="text"
            autocomplete="one-time-code"
            aria-label="Sign-in code from your email"
            readOnly={busy()}
            aria-disabled={busy()}
            value={code()}
            onInput={(e) => setCode(e.currentTarget.value)}
            onKeyDown={onEnter}
          />
        </label>
      </Show>
      <Show when={props.kind === 'needsAuthFactor'}>
        <p class="muted">
          Enter the code your server sent you to finish signing in.
        </p>
      </Show>
      <Show when={props.kind === 'adding'}>
        <p class="muted">
          Adding…
        </p>
      </Show>
      <Show when={props.failure}>
        <p class="ep-error" role="alert">
          {props.failure}
        </p>
      </Show>
      <button
        type="button"
        class="btn primary sa-wide"
        aria-label={props.kind === 'addFailed' ? `Try again to add ${props.lala}` : `Sign in as ${props.lala}`}
        aria-disabled={busy() || !password() || props.kind === 'adding'}
        onClick={() => void submit()}
      >
        {props.kind === 'addFailed' ? 'Try again' : busy() ? 'Signing in…' : 'Sign in'}
      </button>
    </>
  )
}
