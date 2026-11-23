import {QueryClient} from '@tanstack/query-core'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {watchLens} from './thread-lens'

/*
 * The lens's cache watch: one redraw a frame, only for new data, and a
 * burst that won't settle hands back to the ordinary thread once.
 */
describe('watchLens', () => {
  let frames: (() => void)[] = []
  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => (frames.push(f), frames.length))
    vi.stubGlobal('cancelAnimationFrame', () => {})
  })
  afterEach(() => vi.unstubAllGlobals())
  const runFrames = () => {
    const now = frames
    frames = []
    now.forEach((f) => f())
  }
  const key = ['thread-lens', {anchor: 'at://x'}]

  it('redraws once a frame, and only when the data changed', () => {
    const qc = new QueryClient()
    qc.setQueryData(key, {n: 0})
    const fn = vi.fn()
    const stop = watchLens(qc, key, fn)
    qc.setQueryData(key, {n: 1})
    qc.setQueryData(key, {n: 2})
    qc.setQueryData(key, {n: 3})
    runFrames()
    expect(fn).toHaveBeenCalledTimes(1)
    /* Something else about the entry changed, its data didn't: no redraw. */
    qc.getQueryCache().find({queryKey: key})!.setState({fetchStatus: 'fetching'})
    runFrames()
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
  })

  it('stops and hands back once when the answer keeps changing', () => {
    const qc = new QueryClient()
    qc.setQueryData(key, {n: 0})
    const fn = vi.fn()
    const burst = vi.fn()
    watchLens(qc, key, fn, burst)
    for (let i = 1; i <= 20; i++) {
      qc.setQueryData(key, {n: i})
      runFrames()
    }
    expect(burst).toHaveBeenCalledTimes(1)
    expect(fn.mock.calls.length).toBeLessThanOrEqual(12)
    const after = fn.mock.calls.length
    qc.setQueryData(key, {n: 99})
    runFrames()
    expect(fn).toHaveBeenCalledTimes(after)
  })
})
