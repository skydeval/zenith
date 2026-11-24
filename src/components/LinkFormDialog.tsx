import {createEffect, createSignal, createUniqueId, For, on, onCleanup, Show, untrack} from 'solid-js'

import {formatLinkUrl, normalizeProfileLinkUrl, SUPPORT_PROVIDERS, validateLinkInput} from '#/features/profileLinks/providers'
import {checkSafelink} from '#/features/profileLinks/safelink'
import {MAX_TITLE_LENGTH, type ProfileLink} from '#/features/profileLinks/types'
import {isPaymentUrl} from '#/horizon/profile-links/payment-domains'

import {linkMeta, suggestTitle, uploadLinkIcon} from '../horizon/profile-links'
import {useApp} from '../state/api-context'
import {Dialog} from './Dialog'
import {ChainIcon} from './Icons'
import {SiteLogo} from './ProfileLinks'

/** The counter stays out of the way until the title is getting long. */
const SHOW_COUNTER_FROM = 20
/** How long after the last keystroke the page is asked for its title, so prefixes aren't sent. */
const META_DEBOUNCE_MS = 500

/*
 * Adds, edits or removes a profile link: the
 * link (errors show once Save is pressed, except http, which typing can't
 * fix), an optional title suggested from the page, and a check that the
 * page answers ("Save anyway" when it doesn't) and isn't blocked. A payment
 * link is never sent anywhere: no title, no favicon, no check.
 */
export function LinkFormDialog(props: {
  /** The link being edited, or null to add one. */
  link: ProfileLink | null
  /** The profile's other links, to catch duplicates. */
  existingUrls: string[]
  onSave: (link: ProfileLink) => void
  onRemove?: () => void
  onClose: () => void
}) {
  const {bridge} = useApp()
  const id = createUniqueId()
  /* The link as the form opened on it; the list can change under the form (a remove), the form's link doesn't. */
  const link = untrack(() => props.link)
  const editing = !!link
  const startingInput = link ? formatLinkUrl(link.url) : ''
  const [input, setInput] = createSignal(startingInput)
  const [touched, setTouched] = createSignal(false)
  const [title, setTitle] = createSignal(link?.title ?? '')
  const [reach, setReach] = createSignal<'unchecked' | 'checking' | 'reachable' | 'unreachable'>('unchecked')
  const [error, setError] = createSignal<'invalid' | 'blocked' | 'shortener' | 'duplicate'>()
  const [sites, setSites] = createSignal(false)

  const validation = () => validateLinkInput(input())
  const provider = () => validation().provider
  /* Untouched input keeps the saved link exactly as it was. */
  const targetUrl = () => (link && input().trim() === startingInput ? link.url : validation().url)
  const isPayment = () => isPaymentUrl(targetUrl())

  /* A title from the page once the link parses; only a blank title, or one filled in earlier, is replaced. */
  let autoTitle = ''
  createEffect(
    on([targetUrl, provider, isPayment], ([url, prov, pay]) => {
      const v = validation()
      if (!url || prov || pay || v.isShortener || v.isInsecure) return
      let cancelled = false
      const timer = setTimeout(() => {
        void linkMeta(url).then((meta) => {
          if (cancelled || !meta.ok) return
          setReach('reachable')
          const suggestion = suggestTitle(meta.title, MAX_TITLE_LENGTH)
          if (!suggestion) return
          const previous = autoTitle
          autoTitle = suggestion
          setTitle((t) => (t.trim() && t !== previous ? t : suggestion))
        })
      }, META_DEBOUNCE_MS)
      onCleanup(() => {
        cancelled = true
        clearTimeout(timer)
      })
    }),
  )
  /* A title filled in from an earlier page is dropped once the link turns out to be a payment or support link. */
  const clearAutoTitleFor = (value: string) => {
    const next = validateLinkInput(value)
    if (!autoTitle || (!next.provider && !isPaymentUrl(next.url))) return
    const previous = autoTitle
    autoTitle = ''
    setTitle((t) => (t === previous ? '' : t))
  }

  const nextTitle = () => title().trim() || undefined
  const unchanged = () => editing && targetUrl() === link!.url && nextTitle() === link!.title
  const canSave = () => !validation().isEmpty && !validation().isInsecure && !unchanged() && reach() !== 'checking'

  const save = async () => {
    if (!canSave()) return
    const url = targetUrl()
    if (!url) return setError('invalid')
    if (validation().isShortener) return setError('shortener')
    const normalized = normalizeProfileLinkUrl(url)
    if (props.existingUrls.some((u) => normalizeProfileLinkUrl(u) === normalized)) return setError('duplicate')
    const isNew = url !== link?.url
    const needsCheck = isNew && reach() === 'unchecked' && !isPayment()
    /* The icon is fetched on every save, so an edit picks up a changed favicon; support and payment links use logos. */
    const needsIcon = !provider() && !isPayment()
    let icon = isNew || isPayment() ? undefined : link?.icon
    let iconUrl = isNew || isPayment() ? undefined : link?.iconUrl
    if (needsCheck || needsIcon || isNew) {
      setReach('checking')
      const [meta, uploaded, safelink] = await Promise.all([
        needsCheck ? linkMeta(url) : undefined,
        needsIcon ? uploadLinkIcon(bridge.clients.pdsClient, url) : undefined,
        /* Unlike reachability, "Save anyway" can't skip this. */
        isNew ? checkSafelink(url) : undefined,
      ])
      if (safelink === 'block') {
        setReach('unchecked')
        return setError('blocked')
      }
      if (meta && !meta.ok) return setReach('unreachable')
      setReach('reachable')
      if (uploaded) {
        icon = uploaded.icon
        iconUrl = uploaded.previewUrl
      }
    }
    const saved: ProfileLink = {url}
    if (nextTitle()) saved.title = nextTitle()
    if (icon) saved.icon = icon
    if (iconUrl) saved.iconUrl = iconUrl
    /* An edit rewrites the same record. */
    if (link?.uri) saved.uri = link.uri
    props.onSave(saved)
    props.onClose()
  }

  const shownError = () => (validation().isInsecure ? 'insecure' : error())
  const errorText = () => {
    switch (shownError()) {
      case 'invalid':
        return 'That doesn’t look like a link. Try something like yoursite.com.'
      case 'blocked':
        return 'This link can’t be added. It goes to a site that’s blocked on Bluesky.'
      case 'shortener':
        return 'Short links can’t be added. Use the full link instead.'
      case 'insecure':
        return 'Only secure links can be added. Use a link that starts with https://.'
      case 'duplicate':
        return 'You’ve already added this link.'
    }
    return reach() === 'unreachable' ? 'We couldn’t reach this link. Check it, or save anyway.' : undefined
  }
  const saveLabel = () => (reach() === 'unreachable' ? 'Save anyway' : editing ? 'Save changes' : 'Add link')
  const submitOnEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void save()
    }
  }

  return (
    <>
      <Dialog open onClose={props.onClose} title={editing ? 'Edit link' : 'Add a link'} closeX>
        <p class="link-form-intro">
          Links show as buttons under your bio. Links to support sites like Ko-fi or Patreon show as a green button.{' '}
          <button type="button" class="linklike" aria-haspopup="dialog" onClick={() => setSites(true)}>
            View all support sites
          </button>
        </p>
        <div class="link-form-field">
          <label for={`${id}-url`}>Link</label>
          <div class="link-form-input" classList={{invalid: !!errorText()}}>
            <ChainIcon />
            <input
              id={`${id}-url`}
              type="url"
              inputmode="url"
              placeholder="yoursite.com"
              autocomplete="url"
              autocapitalize="none"
              spellcheck={false}
              value={input()}
              ref={(el) => queueMicrotask(() => el.focus())}
              aria-invalid={!!errorText()}
              aria-describedby={errorText() || (touched() && provider()) ? `${id}-note` : undefined}
              onInput={(e) => {
                setInput(e.currentTarget.value)
                clearAutoTitleFor(e.currentTarget.value)
                setTouched(true)
                setReach('unchecked')
                setError(undefined)
              }}
              onKeyDown={submitOnEnter}
            />
          </div>
          <Show
            when={errorText()}
            fallback={
              <Show when={touched() && provider()}>
                {(p) => (
                  <p id={`${id}-note`} class="link-form-support">
                    <SiteLogo name={p().logo} />
                    <span>{p().name} is a recognized support link. It gets the green support button.</span>
                  </p>
                )}
              </Show>
            }
          >
            <p id={`${id}-note`} class="link-form-error" role="alert">
              {errorText()}
            </p>
          </Show>
        </div>
        <div class="link-form-field">
          <label for={`${id}-title`}>Title (optional)</label>
          <div class="link-form-input">
            <input
              id={`${id}-title`}
              type="text"
              placeholder={provider() ? `Support on ${provider()!.name}` : 'e.g. Portfolio'}
              maxLength={MAX_TITLE_LENGTH}
              autocapitalize="words"
              value={title()}
              aria-describedby={title().length >= SHOW_COUNTER_FROM ? `${id}-count` : undefined}
              onInput={(e) => setTitle(e.currentTarget.value)}
              onKeyDown={submitOnEnter}
            />
            <Show when={title().length >= SHOW_COUNTER_FROM}>
              <span id={`${id}-count`} class="link-form-count" aria-label={`${title().length} out of ${MAX_TITLE_LENGTH} characters`}>
                {title().length}/{MAX_TITLE_LENGTH}
              </span>
            </Show>
          </div>
        </div>
        <div class="link-form-btns">
          <button type="button" class="btn primary link-form-save" classList={{support: !!provider()}} disabled={!canSave()} onClick={() => void save()}>
            {saveLabel()}
            <Show when={reach() === 'checking'}>
              <span class="spinner" aria-hidden="true" />
              <span class="sr"> (checking the link)</span>
            </Show>
          </button>
          <Show when={props.onRemove}>
            <button
              type="button"
              class="btn danger link-form-remove"
              onClick={() => {
                props.onRemove!()
                props.onClose()
              }}
            >
              Remove link
            </button>
          </Show>
        </div>
      </Dialog>
      <Show when={sites()}>
        <SupportedSitesDialog onClose={() => setSites(false)} />
      </Show>
    </>
  )
}

/* The support sites the app recognizes, from the same list, so it always matches. */
export function SupportedSitesDialog(props: {onClose: () => void}) {
  const providers = SUPPORT_PROVIDERS.filter((p, i) => SUPPORT_PROVIDERS.findIndex((o) => o.name === p.name) === i).sort((a, b) => a.name.localeCompare(b.name))
  return (
    <Dialog open onClose={props.onClose} title="Supported sites" description="Links to these sites show as a green support button." closeX>
      <ul class="supported-sites">
        <For each={providers}>
          {(p) => (
            <li>
              <SiteLogo name={p.logo} />
              <span>{p.name}</span>
            </li>
          )}
        </For>
      </ul>
    </Dialog>
  )
}
