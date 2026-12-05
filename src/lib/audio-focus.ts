import {musicState, pause as pauseMusic} from '../state/music'

/*
 * One sound at a time: a video that starts being heard (unmuted while
 * playing, or played with its sound on) takes over. Zenith Amp pauses, and
 * any other video being heard pauses too. Muted videos playing along in a
 * feed are left alone.
 */
export function audible(el: HTMLMediaElement) {
  return !el.paused && !el.ended && !el.muted && el.volume > 0
}

export function claimAudio(el: HTMLMediaElement) {
  if (!audible(el)) return
  const s = musicState.status
  if (s === 'playing' || s === 'loading') pauseMusic()
  for (const other of document.querySelectorAll<HTMLMediaElement>('video, audio')) {
    /* Zenith Amp's own player is paused through Zenith Amp above, never directly. */
    if (other !== el && !other.closest('.music') && audible(other)) other.pause()
  }
}
