import {createEffect, createRoot, on} from 'solid-js'

import {musicState, pause as pauseMusic} from '../state/music'

/*
 * One sound at a time, whichever started last:
 * - a video that starts being heard (unmuted while playing, or played with
 *   its sound on) takes over: Zenith Amp pauses, and any other video being
 *   heard pauses;
 * - Zenith Amp starting (a song, or one of its videos) mutes any video being
 *   heard in a feed or a post, which plays on silently.
 * Muted videos playing along in a feed are left alone. Zenith Amp's own
 * element (data-amp) is only ever paused through Zenith Amp.
 */
export function audible(el: HTMLMediaElement) {
  return !el.paused && !el.ended && !el.muted && el.volume > 0
}

const others = (except?: HTMLMediaElement) =>
  [...document.querySelectorAll<HTMLMediaElement>('video, audio')].filter((m) => m !== except && !m.closest('[data-amp], .music') && audible(m))

export function claimAudio(el: HTMLMediaElement) {
  if (!audible(el)) return
  const s = musicState.status
  if (s === 'playing' || s === 'loading') pauseMusic()
  for (const other of others(el)) other.pause()
}

/** Zenith Amp started: every video being heard is muted. */
export function hushVideos() {
  for (const v of others()) v.muted = true
}

let watching = false
/** Mutes heard videos whenever Zenith Amp starts playing. */
export function watchMusicForVideos() {
  if (watching || typeof document === 'undefined') return
  watching = true
  createRoot(() =>
    createEffect(
      on(
        () => musicState.status,
        (s, was) => {
          if ((s === 'playing' || s === 'loading') && was !== 'playing' && was !== 'loading') hushVideos()
        },
        {defer: true},
      ),
    ),
  )
}
