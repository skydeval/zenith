import {Choice, Group, LinkRows, SettingsPage, Toggle} from '../../components/settings'
import {setSettings, settings} from '../../state/settings'

/*
 * Accessibility: the shared alt-text settings (haptics are native-only there,
 * so not here), and this client's own: motion, links, contrast, larger
 * text, keyboard shortcuts and the player's scrolling title. All of them
 * are this device's, like Appearance.
 */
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
      <Group title="Motion">
        <Choice
          legend="Reduce motion"
          name="reduce-motion"
          value={settings.reduceMotion}
          options={[
            {value: 'system', label: 'Follow system'},
            {value: 'on', label: 'Always'},
          ]}
          description="Stops animations, slides and smooth scrolling. Follow system does this when your device asks for reduced motion."
          onChange={(v) => setSettings('reduceMotion', v)}
        />
        <Toggle
          id="scroll-song-title"
          label="Scroll long song titles"
          description="A long title in the music player scrolls by. It pauses while you point at or focus the player. Off, it's cut short instead."
          checked={settings.scrollSongTitle}
          onChange={(v) => setSettings('scrollSongTitle', v)}
        />
        <LinkRows label="Autoplay" rows={[{href: '/settings/content-and-media', label: 'Autoplay videos and GIFs', detail: 'Content and media'}]} />
      </Group>
      <Group title="Reading">
        <Choice
          legend="Larger text"
          name="text-scale"
          value={settings.textScale}
          options={[
            {value: 'default', label: 'Off'},
            {value: 'large', label: 'Large'},
            {value: 'largest', label: 'Largest'},
          ]}
          description="Makes text larger on top of the font size in Appearance. Your browser's own text size counts too."
          onChange={(v) => setSettings('textScale', v)}
        />
        <Toggle
          id="increase-contrast"
          label="Increase contrast"
          description="Stronger borders, dividers and secondary text, in every theme and backdrop. It's also on when your device asks for more contrast."
          checked={settings.increaseContrast}
          onChange={(v) => setSettings('increaseContrast', v)}
        />
        <Toggle
          id="underline-links"
          label="Underline all links"
          description="Links in posts and other text are always underlined. This underlines the rest too, like names and buttons that are links."
          checked={settings.underlineLinks}
          onChange={(v) => setSettings('underlineLinks', v)}
        />
      </Group>
      <Group title="Keyboard">
        <Toggle
          id="shortcuts"
          label="Single-key shortcuts"
          description="N starts a new post, / opens search, and J and K move to the next and previous post. Turn these off if you use speech input or they get in the way."
          checked={settings.shortcuts}
          onChange={(v) => setSettings('shortcuts', v)}
        />
      </Group>
    </SettingsPage>
  )
}
