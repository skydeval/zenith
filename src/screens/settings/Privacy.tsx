import {createResource, createSignal, For, onCleanup, Show} from 'solid-js'

import {Field, Gate, StepForm} from '../../components/AccountForms'
import {Dialog} from '../../components/Dialog'
import {PrivateAccountSettings} from '../../components/PrivateAccountSettings'
import {Choice, Group, LinkRows, SettingsPage, Toggle} from '../../components/settings'
import {type OpenSession} from '../../horizon/password-session'
import {setSelfLabel} from '../../horizon/profile-edit'
import {app, com} from '../../lexicons'
import {focusAfter, neighbourOf} from '../../lib/focus'
import {formatCode} from '../../lib/settings-edits'
import {useApp} from '../../state/api-context'

/*
 * Privacy and security: email two-factor, app passwords, who
 * may be notified of your posts, the algorithmic-recommendations and
 * logged-out opt-outs. Two-factor and app passwords need the password
 * (horizon/password-session); the rest are records in your repo.
 */
const NO_UNAUTH = '!no-unauthenticated'

type Allow = 'followers' | 'mutuals' | 'none'

function isNotFound(e: unknown) {
  const err = e as {error?: string; message?: string}
  return err?.error === 'RecordNotFound' || /not found/i.test(err?.message ?? '')
}

export function PrivacySettings() {
  const {bridge} = useApp()
  const c = bridge.clients
  const pds = c.pdsClient
  const [flow, setFlow] = createSignal<'enable2fa' | 'disable2fa'>()
  const [gate, setGate] = createSignal<OpenSession>()
  const [code, setCode] = createSignal('')
  const [codeSent, setCodeSent] = createSignal(false)
  const [notice, setNotice] = createSignal<string>()
  onCleanup(() => void gate()?.close())
  const close = () => {
    void gate()?.close()
    setGate(undefined)
    setFlow(undefined)
  }
  const open = (f: 'enable2fa' | 'disable2fa') => {
    setCode('')
    setCodeSent(false)
    setNotice(undefined)
    setFlow(f)
  }

  const [session, {refetch: refetchSession}] = createResource(
    async () => (await pds.call(com.atproto.server.getSession)) as unknown as {email?: string; emailConfirmed?: boolean; emailAuthFactor?: boolean},
  )
  const sess = () => (session.error ? undefined : session())

  /* Who can be notified of your posts: app.bsky.notification.declaration/self, 'followers' when absent. */
  const [allow, setAllow] = createSignal<Allow>()
  const [declaration] = createResource(async () => {
    try {
      const res = (await pds.call(com.atproto.repo.getRecord, {repo: c.did as never, collection: 'app.bsky.notification.declaration' as never, rkey: 'self'})) as unknown as {value?: {allowSubscriptions?: Allow}}
      return res.value?.allowSubscriptions ?? 'followers'
    } catch (e) {
      if (isNotFound(e)) return 'followers' as Allow
      throw e
    }
  })
  const allowShown = () => allow() ?? (declaration.error ? undefined : declaration())
  const saveAllow = (v: Allow) => {
    const before = allowShown()
    setAllow(v)
    void pds
      .call(com.atproto.repo.putRecord, {
        repo: c.did as never,
        collection: 'app.bsky.notification.declaration' as never,
        rkey: 'self',
        record: {$type: 'app.bsky.notification.declaration', allowSubscriptions: v} as never,
      })
      .catch(() => {
        setAllow(before)
        setNotice('Couldn’t save who can be notified of your posts.')
      })
  }

  /* Hide from algorithmic recommendations: app.bsky.actor.contentVisibilityDeclaration/self. */
  const [algo, setAlgo] = createSignal<boolean>()
  const [visibility] = createResource(async () => {
    try {
      const res = (await pds.call(com.atproto.repo.getRecord, {repo: c.did as never, collection: 'app.bsky.actor.contentVisibilityDeclaration' as never, rkey: 'self'})) as unknown as {value?: {hideFromAlgorithmicRecommendations?: boolean}}
      return !!res.value?.hideFromAlgorithmicRecommendations
    } catch (e) {
      if (isNotFound(e)) return false
      throw e
    }
  })
  const algoShown = () => algo() ?? (visibility.error ? undefined : visibility())
  const saveAlgo = (hide: boolean) => {
    const before = algoShown()
    setAlgo(hide)
    void pds
      .call(com.atproto.repo.putRecord, {
        repo: c.did as never,
        collection: 'app.bsky.actor.contentVisibilityDeclaration' as never,
        rkey: 'self',
        record: {$type: 'app.bsky.actor.contentVisibilityDeclaration', hideFromAlgorithmicRecommendations: hide} as never,
      })
      .catch(() => {
        setAlgo(before)
        setNotice('Failed to update content visibility')
      })
  }

  /* Hide from logged-out users: the '!no-unauthenticated' self-label on your profile. */
  const [pwi, setPwi] = createSignal<boolean>()
  const [profile] = createResource(async () => {
    const p = (await bridge.clients.appviewClient.call(app.bsky.actor.getProfile, {actor: c.did as never})) as unknown as {labels?: Array<{val: string; src?: string}>}
    return !!p.labels?.some((l) => l.val === NO_UNAUTH && (!l.src || l.src === c.did))
  })
  const pwiShown = () => pwi() ?? (profile.error ? undefined : profile())
  const [pwiBusy, setPwiBusy] = createSignal(false)
  const savePwi = (on: boolean) => {
    if (pwiBusy()) return
    const before = pwiShown()
    setPwi(on)
    setPwiBusy(true)
    void setSelfLabel(pds, NO_UNAUTH, on)
      .catch(() => {
        setPwi(before)
        setNotice('Couldn’t update your profile.')
      })
      .finally(() => setPwiBusy(false))
  }

  return (
    <SettingsPage title="Privacy and security">
      <Show when={notice()}>
        <p class="setting-error" role="alert">
          {notice()}
        </p>
      </Show>
      <Group title="Two-factor authentication (2FA)">
        <Show when={sess()} fallback={<p class="muted">{session.loading ? 'Loading…' : 'Couldn’t load your account.'}</p>}>
          {(s) => (
            <div class="account-row">
              <span>
                <b>{s().emailAuthFactor ? 'Email 2FA enabled' : 'Email 2FA is off'}</b>
                <span class="muted account-value">A sign-in code is sent to your email each time you sign in with your password.</span>
              </span>
              <button
                type="button"
                class="btn"
                disabled={!s().email}
                aria-describedby={s().email ? undefined : 'no-email-2fa'}
                onClick={() => open(s().emailAuthFactor ? 'disable2fa' : 'enable2fa')}
              >
                {s().emailAuthFactor ? 'Turn off' : 'Enable'}
                <span class="sr"> email 2FA</span>
              </button>
              <Show when={!s().email}>
                <span id="no-email-2fa" class="sr">
                  Needs an email on your account. Add one in Account settings.
                </span>
              </Show>
            </div>
          )}
        </Show>
      </Group>
      <Group title="App passwords">
        <LinkRows label="App passwords" rows={[{href: '/settings/app-passwords', label: 'App passwords', detail: 'Sign in to other apps without your main password'}]} />
      </Group>
      <Group title="Who can be notified of your posts">
        <Show when={allowShown()} fallback={<p class="muted">{declaration.loading ? 'Loading…' : 'Error loading preference'}</p>}>
          <Choice
            legend="Allow others to be notified of your posts"
            name="allow-subscriptions"
            stacked
            value={allowShown()}
            options={[
              {value: 'followers', label: 'Anyone who follows me'},
              {value: 'mutuals', label: 'Only followers who I follow'},
              {value: 'none', label: 'No one'},
            ]}
            onChange={saveAllow}
          />
        </Show>
      </Group>
      <PrivateAccountSettings />
      <Group title="Visibility">
        <Toggle
          id="algo-optout"
          label="Ask apps to hide my posts from algorithmic recommendations"
          checked={!!algoShown()}
          disabled={algoShown() === undefined}
          onChange={saveAlgo}
          description="On Bluesky, this means your posts will only appear in the Discover feed to people who follow you. Other apps can choose to use this preference in their own algorithmic recommendations."
        />
        <Toggle
          id="pwi-optout"
          label="Ask apps and sites not to show my account to logged-out users"
          checked={!!pwiShown()}
          disabled={pwiShown() === undefined}
          busy={pwiBusy()}
          onChange={savePwi}
          description="Bluesky will not show your account to logged-out users and will ask other apps to do the same. Other apps may not honor this request. It doesn't make your account private."
        />
        <p class="setting-tip">
          Note: Bluesky is part of the Atmosphere, an open public network. These settings ask other apps and websites to limit your visibility, but they can choose not to. Your public content may still appear elsewhere.
        </p>
      </Group>

      <Dialog open={flow() === 'enable2fa'} onClose={close} title="Enable email 2FA">
        <Gate open={gate} onOpen={setGate} onCancel={close} account={c}>
          <StepForm
            action="Enable"
            onCancel={close}
            onSubmit={async () => {
              const email = sess()?.email
              if (!email) throw new Error('No email found for the current account')
              await gate()!.client.call(com.atproto.server.updateEmail, {email, emailAuthFactor: true} as never)
              close()
              void refetchSession()
            }}
          >
            <p>We’ll send a sign-in code to {sess()?.email} each time you sign in with your password.</p>
          </StepForm>
        </Gate>
      </Dialog>

      <Dialog open={flow() === 'disable2fa'} onClose={close} title="Turn off email 2FA">
        <Gate open={gate} onOpen={setGate} onCancel={close} account={c}>
          <Show
            when={codeSent()}
            fallback={
              <StepForm
                action="Send code"
                onCancel={close}
                onSubmit={async () => {
                  await gate()!.client.call(com.atproto.server.requestEmailUpdate)
                  setCodeSent(true)
                }}
              >
                <p>To turn off email 2FA, we’ll send a code to {sess()?.email}.</p>
              </StepForm>
            }
          >
            <StepForm
              action="Turn off"
              onCancel={close}
              onSubmit={async () => {
                const email = sess()?.email
                if (!email) throw new Error('No email found for the current account')
                await gate()!.client.call(com.atproto.server.updateEmail, {email, token: formatCode(code()), emailAuthFactor: false} as never)
                close()
                void refetchSession()
              }}
            >
              <Field id="2fa-code" label="Confirmation code" value={code()} onInput={setCode} autocomplete="one-time-code" />
            </StepForm>
          </Show>
        </Gate>
      </Dialog>
    </SettingsPage>
  )
}

/* ---------- App passwords ---------- */

type AppPassword = {name: string; createdAt: string; privileged?: boolean}

export function AppPasswordsSettings() {
  const {bridge} = useApp()
  const c = bridge.clients
  const [gate, setGate] = createSignal<OpenSession>()
  const [list, setList] = createSignal<AppPassword[]>()
  const [adding, setAdding] = createSignal(false)
  const [name, setName] = createSignal('')
  const [privileged, setPrivileged] = createSignal(false)
  const [created, setCreated] = createSignal<{name: string; password: string}>()
  const [copied, setCopied] = createSignal('')
  const [error, setError] = createSignal<string>()
  /* Leaving the page ends the password session. */
  let leaving = false
  onCleanup(() => {
    leaving = true
    void gate()?.close()
  })
  const leaveGate = () => {
    if (leaving) return
    leaving = true
    history.back()
  }
  const load = async (s: OpenSession) => {
    const res = (await s.client.call(com.atproto.server.listAppPasswords)) as unknown as {passwords: AppPassword[]}
    setList(res.passwords)
  }
  const leave = () => {
    void gate()?.close()
    setGate(undefined)
    setList(undefined)
  }
  return (
    <SettingsPage title="App passwords" back={{href: '/settings/privacy-and-security', label: 'Privacy and security'}}>
      <p class="setting-tip">Use app passwords to sign in to other Bluesky clients without giving full access to your account or password.</p>
      <Group title="Your app passwords">
        <Show when={gate()} fallback={<p class="muted">Your app passwords show once you enter your password. The password is used only for this page and isn’t kept.</p>}>
          <div class="form-actions">
            <button id="add-app-password" type="button" class="btn primary" onClick={() => (setName(''), setPrivileged(false), setCreated(undefined), setCopied(''), setAdding(true))}>
              Add App Password
            </button>
            <button type="button" class="btn" onClick={leave}>
              Done
            </button>
          </div>
          <Show when={error()}>
            <p class="setting-error-inline" role="alert">
              {error()}
            </p>
          </Show>
          <Show when={list()?.length} fallback={<p class="muted">You have no app passwords yet.</p>}>
            <ul class="account-rows">
              <For each={list()}>
                {(p) => (
                  <li class="account-row">
                    <span>
                      <b>{p.name}</b>
                      <span class="muted account-value">
                        Created {new Date(p.createdAt).toLocaleDateString(undefined, {dateStyle: 'medium'})}
                        {p.privileged ? ' · Allows access to direct messages' : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      class="btn danger"
                      aria-label={`Delete app password ${p.name}`}
                      onClick={(e) => {
                        if (!confirm(`Delete app password “${p.name}”? Any app using it will be signed out.`)) return
                        setError(undefined)
                        const row = e.currentTarget.closest('li')
                        void gate()!
                          .client.call(com.atproto.server.revokeAppPassword, {name: p.name})
                          .then(() => {
                            /* Focus the next row's Delete (or the one before), else Add. */
                            focusAfter([neighbourOf(row, 'button.danger'), '#add-app-password'])
                            setList((l) => l?.filter((x) => x.name !== p.name))
                          })
                          .catch((e) => setError(e instanceof Error ? e.message : String(e)))
                      }}
                    >
                      Delete
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </Group>

      {/*
        Escape goes back, as Cancel does: there's no way to reopen this on the page.
        Not when it closes because the password was accepted, or because the page is going.
      */}
      <Dialog
        open={!gate()}
        onClose={() => {
          if (!gate() && !leaving) leaveGate()
        }}
        title="Enter your password"
      >
        <Gate
          open={gate}
          onOpen={(s) => {
            setGate(s)
            void load(s).catch((e) => setError(e instanceof Error ? e.message : String(e)))
          }}
          onCancel={leaveGate}
          account={c}
        >
          <span />
        </Gate>
      </Dialog>

      <Dialog open={adding()} onClose={() => setAdding(false)} title="Add App Password">
        <Show
          when={created()}
          fallback={
            <StepForm
              action="Next"
              onCancel={() => setAdding(false)}
              onSubmit={async () => {
                const n = name().trim()
                if (!/^[A-Za-z0-9 _-]{4,}$/.test(n)) throw new Error('App password names must be at least 4 characters long, using only letters, numbers, spaces, dashes and underscores.')
                const res = (await gate()!.client.call(com.atproto.server.createAppPassword, {name: n, privileged: privileged()})) as unknown as {name: string; password: string}
                setCreated({name: res.name, password: res.password})
                setList((l) => [{name: res.name, createdAt: new Date().toISOString(), privileged: privileged()}, ...(l ?? [])])
              }}
            >
              {/* The naming rules up front, tied to the field. */}
              <label for="app-password-name" class="field-label">
                App password name
              </label>
              <input
                id="app-password-name"
                class="input"
                type="text"
                value={name()}
                autocomplete="off"
                aria-describedby="app-password-name-rules"
                onInput={(e) => setName(e.currentTarget.value)}
              />
              <p id="app-password-name-rules" class="muted setting-desc">
                At least 4 characters: letters, numbers, spaces, dashes and underscores.
              </p>
              <Toggle id="app-password-dms" label="Allow access to your direct messages" checked={privileged()} onChange={setPrivileged} />
            </StepForm>
          }
        >
          {(made) => (
            <>
              <p>Here is your app password for {made().name}. Use this to sign in to the other app along with your handle.</p>
              <p class="app-password-value">
                <code>{made().password}</code>
              </p>
              <p class="muted">For security reasons, you won't be able to view this again. If you lose this app password, you'll need to generate a new one.</p>
              {/* Its own live region inside the dialog (the page's is inert behind it). */}
              <span class="sr" role="status">
                {copied()}
              </span>
              <div class="dialog-actions">
                <button
                  type="button"
                  class="btn"
                  onClick={() =>
                    void navigator.clipboard?.writeText(made().password).then(
                      () => setCopied('App password copied'),
                      () => setCopied('Couldn’t copy. Select the password and copy it instead.'),
                    )
                  }
                >
                  {copied() === 'App password copied' ? 'Copied' : 'Copy'}
                </button>
                <button type="button" class="btn primary" onClick={() => setAdding(false)}>
                  Done
                </button>
              </div>
            </>
          )}
        </Show>
      </Dialog>
    </SettingsPage>
  )
}
