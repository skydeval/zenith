import {createSignal, onCleanup} from 'solid-js'

import {getAnnouncerState, subscribeAnnouncer} from '#/horizon/system-accounts/announce'

/*
 * The system accounts' announcer (the shared code's, system accounts design 4.6):
 * one polite region and one alert region, mounted empty once in the shell so
 * they exist before their text changes. Each has two text nodes that take
 * turns, so a repeated message still counts as a change and is read.
 */
export function SystemAccountsAnnouncer() {
  const [state, setState] = createSignal(getAnnouncerState())
  onCleanup(subscribeAnnouncer(() => setState(getAnnouncerState())))
  return (
    <div class="sr">
      <div role="status" aria-live="polite">
        <span>{state().polite[0]}</span>
        <span>{state().polite[1]}</span>
      </div>
      <div role="alert">
        <span>{state().alert[0]}</span>
        <span>{state().alert[1]}</span>
      </div>
    </div>
  )
}
