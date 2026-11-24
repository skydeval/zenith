import {createMemo, createSignal, For, Show} from 'solid-js'

import {APP_LANGUAGES, LANGUAGES, LANGUAGES_MAP_CODE2} from '#/locale/languages'

import {Group, SettingsPage} from '../../components/settings'
import {setSettings, settings} from '../../state/settings'

/*
 * Languages: app language, primary (translation) language and
 * the content languages you read. The post language is here too until the
 * composer has its own language picker. This client's text is English for
 * now, so the app language is kept for later.
 */

/**
 * Two-letter languages only, once each (the shared list has some under two
 * three-letter codes), sorted by name.
 */
const PICKABLE = [...new Map(LANGUAGES.filter((l) => !!l.code2).map((l) => [l.code2, l])).values()].sort((a, b) =>
  a.name.localeCompare(b.name),
)

const nameOf = (code: string) => LANGUAGES_MAP_CODE2[code]?.name ?? code

export function LanguageSettings() {
  const [filter, setFilter] = createSignal('')
  const content = () => settings.languages.contentLanguages
  /*
   * Chosen languages first, so they're easy to find and remove. The order is
   * taken when the page opens and when the search changes, not on each tick:
   * a ticked box jumping to the top would take keyboard focus with it.
   */
  const [first, setFirst] = createSignal(new Set(content()))
  const shown = createMemo(() => {
    const q = filter().trim().toLowerCase()
    const list = q ? PICKABLE.filter((l) => l.name.toLowerCase().includes(q) || l.code2 === q) : PICKABLE
    const top = first()
    return [...list.filter((l) => top.has(l.code2)), ...list.filter((l) => !top.has(l.code2))]
  })
  const toggleContent = (code: string, on: boolean) =>
    setSettings('languages', 'contentLanguages', (prev) => (on ? [...new Set([...prev, code])] : prev.filter((c) => c !== code)))

  return (
    <SettingsPage title="Languages">
      <Group title="App language" description="Select which language to use for the app’s user interface. This client is in English for now; your choice is kept for when it’s translated.">
        <label class="sr" for="app-language">
          App language
        </label>
        <select id="app-language" class="select" value={settings.languages.appLanguage} onChange={(e) => setSettings('languages', 'appLanguage', e.currentTarget.value)}>
          <For each={APP_LANGUAGES}>{(l) => <option value={l.code2}>{l.name}</option>}</For>
        </select>
      </Group>

      <Group title="Primary language" description="Select your preferred language for translations in your feed.">
        <label class="sr" for="primary-language">
          Primary language
        </label>
        <select
          id="primary-language"
          class="select"
          value={settings.languages.primaryLanguage}
          onChange={(e) => setSettings('languages', 'primaryLanguage', e.currentTarget.value)}
        >
          <For each={PICKABLE}>{(l) => <option value={l.code2}>{l.name}</option>}</For>
        </select>
      </Group>

      <Group title="Post language" description="The language new posts are marked as.">
        <label class="sr" for="post-language">
          Post language
        </label>
        <select id="post-language" class="select" value={settings.languages.postLanguage.split(',')[0]} onChange={(e) => setSettings('languages', 'postLanguage', e.currentTarget.value)}>
          <Show when={!LANGUAGES_MAP_CODE2[settings.languages.postLanguage.split(',')[0] ?? '']}>
            <option value={settings.languages.postLanguage}>{settings.languages.postLanguage}</option>
          </Show>
          <For each={PICKABLE}>{(l) => <option value={l.code2}>{l.name}</option>}</For>
        </select>
      </Group>

      <Group
        title="Content languages"
        description="Select which languages you want your subscribed feeds to include. If none are selected, all languages will be shown."
      >
        <p class="muted setting-desc" aria-live="polite">
          {content().length ? `Showing: ${content().map(nameOf).join(', ')}` : 'Showing all languages'}
        </p>
        <label for="lang-filter" class="field-label">
          Find a language
        </label>
        <input id="lang-filter" class="input" type="search" value={filter()} onInput={(e) => {
            setFirst(new Set(content()))
            setFilter(e.currentTarget.value)
          }} autocomplete="off" />
        <fieldset class="lang-list">
          <legend class="sr">Content languages</legend>
          <For each={shown()}>
            {(l) => (
              <label class="lang-opt">
                <input type="checkbox" checked={content().includes(l.code2)} onChange={(e) => toggleContent(l.code2, e.currentTarget.checked)} />
                <span>{l.name}</span>
              </label>
            )}
          </For>
        </fieldset>
      </Group>
    </SettingsPage>
  )
}
