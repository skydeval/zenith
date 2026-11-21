import {Group, SettingsPage, Toggle} from '../../components/settings'
import {setSettings, settings} from '../../state/settings'

/* Accessibility, as the shared (haptics are native-only there, so not here). */
export function AccessibilitySettings() {
  return (
    <SettingsPage title="Accessibility">
      <Group title="Alt text">
        <Toggle
          id="require-alt"
          label="Require alt text before posting"
          checked={settings.requireAltText}
          onChange={(v) => setSettings('requireAltText', v)}
        />
        <Toggle
          id="large-alt-badge"
          label="Display larger alt text badges"
          checked={settings.largeAltBadge}
          onChange={(v) => setSettings('largeAltBadge', v)}
        />
      </Group>
    </SettingsPage>
  )
}
