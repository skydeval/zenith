import {describe, expect, it} from 'vitest'

import {accountPrefs, accountPrefsError, changeAccountPrefs, setAccountPrefsForTests} from './account-prefs'

type P = Parameters<typeof setAccountPrefsForTests>[0] & object

const base = (tags: string[]) => ({interests: {tags}}) as unknown as P

/** A PDS whose getPreferences answers with `saved`. */
function fakePds(saved: () => P) {
  return {call: async () => saved()} as never
}

describe('account preferences', () => {
  it('shows a change at once and keeps it when saved', async () => {
    setAccountPrefsForTests(base([]), fakePds(() => base(['art'])))
    const done = changeAccountPrefs(
      (p) => ({...p, interests: {...p.interests, tags: ['art']}}),
      async () => 'ok',
    )
    expect(accountPrefs()?.interests.tags).toEqual(['art'])
    await expect(done).resolves.toBe('ok')
    expect(accountPrefs()?.interests.tags).toEqual(['art'])
  })

  it('runs writes one at a time, in order', async () => {
    setAccountPrefsForTests(base([]), fakePds(() => base([])))
    const order: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const a = changeAccountPrefs(
      (p) => p,
      async () => {
        order.push('a-start')
        await gate
        order.push('a-end')
      },
    )
    const b = changeAccountPrefs(
      (p) => p,
      async () => {
        order.push('b')
      },
    )
    await Promise.resolve()
    release()
    await Promise.all([a, b])
    expect(order).toEqual(['a-start', 'a-end', 'b'])
  })

  it('shows what is really saved when a write fails', async () => {
    setAccountPrefsForTests(base(['books']), fakePds(() => base(['books'])))
    const done = changeAccountPrefs(
      (p) => ({...p, interests: {...p.interests, tags: ['books', 'art']}}),
      async () => {
        throw new Error('down')
      },
    )
    expect(accountPrefs()?.interests.tags).toEqual(['books', 'art'])
    await expect(done).rejects.toThrow('down')
    expect(accountPrefs()?.interests.tags).toEqual(['books'])
    expect(accountPrefsError()).toContain('down')
  })
})
