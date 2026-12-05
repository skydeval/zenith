import {afterEach, describe, expect, it, vi} from 'vitest'

const music = vi.hoisted(() => ({status: 'playing', pause: vi.fn()}))
vi.mock('../state/music', () => ({
  musicState: {
    get status() {
      return music.status
    },
  },
  pause: music.pause,
}))

import {audible, claimAudio, hushVideos} from './audio-focus'

type Fake = {paused: boolean; ended: boolean; muted: boolean; volume: number; pause: () => void; closest: (s: string) => unknown}
const media = (over: Partial<Fake> = {}, inPlayer = false): Fake => {
  const m: Fake = {paused: false, ended: false, muted: false, volume: 1, pause: vi.fn(() => (m.paused = true)), closest: () => (inPlayer ? {} : null), ...over}
  return m
}
const page = (els: Fake[]) => vi.stubGlobal('document', {querySelectorAll: () => els})

afterEach(() => {
  vi.unstubAllGlobals()
  music.pause.mockClear()
  music.status = 'playing'
})

describe('claimAudio', () => {
  it('a video heard pauses the music and any other video heard', () => {
    const mine = media()
    const other = media()
    const mutedOne = media({muted: true})
    page([mine, other, mutedOne])
    claimAudio(mine as unknown as HTMLMediaElement)
    expect(music.pause).toHaveBeenCalledOnce()
    expect(other.paused).toBe(true)
    expect(mutedOne.paused).toBe(false)
    expect(mine.paused).toBe(false)
  })

  it('a muted video playing along takes nothing', () => {
    const mine = media({muted: true})
    page([mine])
    claimAudio(mine as unknown as HTMLMediaElement)
    expect(music.pause).not.toHaveBeenCalled()
  })

  it("leaves Zenith Amp's own element to Zenith Amp", () => {
    const mine = media()
    const amp = media({}, true)
    page([mine, amp])
    claimAudio(mine as unknown as HTMLMediaElement)
    expect(amp.paused).toBe(false)
    expect(music.pause).toHaveBeenCalledOnce()
  })

  it('music already paused stays as it is', () => {
    music.status = 'paused'
    const mine = media()
    page([mine])
    claimAudio(mine as unknown as HTMLMediaElement)
    expect(music.pause).not.toHaveBeenCalled()
    expect(audible(mine as unknown as HTMLMediaElement)).toBe(true)
  })
})

describe('hushVideos', () => {
  it('mutes every video being heard, leaving it playing, and never Zenith Amp', () => {
    const heard = media()
    const quiet = media({muted: true})
    const amp = media({}, true)
    page([heard, quiet, amp])
    hushVideos()
    expect(heard.muted).toBe(true)
    expect(heard.paused).toBe(false)
    expect(amp.muted).toBe(false)
  })
})
