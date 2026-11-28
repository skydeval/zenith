import {describe, expect, it} from 'vitest'

import {closeSide, composeSlot, homeColumn, reorderShift, reorderTarget, closeBox, openNext, COL, fromSaved, MENU, savedClosed, savedMenuWidth, makeBox, moveBox, normalize, openBox, placeBox, type Slot, toSaved, withPage, empty} from './deck'

const feed = (name: string) => ({kind: 'feed' as const, uri: `at://did:plc:x/app.bsky.feed.generator/${name}`, name})
const kinds = (s: Slot[]) => s.map((x) => (x.kind === 'feed' ? x.name : x.kind))

describe('column deck', () => {
  it('starts with Following and empty columns after it', () => {
    const s = fromSaved(undefined)
    expect(kinds(s)).toEqual(['following', 'empty'])
  })

  it('opens a feed in the first empty column, keeping one empty at the end', () => {
    let s = fromSaved(undefined)
    s = openBox(s, feed('a')).slots
    expect(kinds(s)).toEqual(['following', 'a', 'empty'])
    s = openBox(s, feed('b')).slots
    s = openBox(s, feed('c')).slots
    expect(kinds(s)).toEqual(['following', 'a', 'b', 'c', 'empty'])
  })

  it('closes up gaps, leaving one empty column at the end', () => {
    expect(kinds(normalize([makeBox({kind: 'following'}), empty(), makeBox(feed('a')), empty(), empty()]))).toEqual(['following', 'a', 'empty'])
    expect(kinds(normalize([empty(), empty(), empty()]))).toEqual(['empty', 'empty'])
  })

  it('keeps a gap to the left of a pinned column, and fills it first', () => {
    const pinned = {...makeBox(feed('a')), pinned: true}
    const s = normalize([makeBox({kind: 'following'}), empty(), pinned])
    expect(kinds(s)).toEqual(['following', 'empty', 'a', 'empty'])
    const r = openBox(s, feed('b'))
    expect(r.index).toBe(1)
    expect(kinds(r.slots)).toEqual(['following', 'b', 'a', 'empty'])
  })

  it('never opens the same feed twice', () => {
    const s = openBox(fromSaved(undefined), feed('a')).slots
    const r = openBox(s, feed('a'))
    expect(r.index).toBe(1)
    expect(r.slots).toBe(s)
  })

  it('swaps a dragged column with the one it lands on', () => {
    let s = openBox(fromSaved(undefined), feed('a')).slots
    s = moveBox(s, 0, 1)
    expect(kinds(s)).toEqual(['a', 'following', 'empty'])
    /* Dropped past the end, it goes to the end: no gap is left behind. */
    s = moveBox(s, 0, 3)
    expect(kinds(s)).toEqual(['following', 'a', 'empty'])
  })

  it('keeps the same box objects when moving, so columns move instead of reloading', () => {
    const s = openBox(fromSaved(undefined), feed('a')).slots
    const moved = moveBox(s, 0, 1)
    expect(moved[1]).toBe(s[0])
    expect(moved[0]).toBe(s[1])
  })

  it('drops a feed from the menu onto a column, moving what was there along', () => {
    const s = openBox(fromSaved(undefined), feed('a')).slots
    const r = placeBox(s, feed('b'), 1)
    expect(kinds(r.slots)).toEqual(['following', 'b', 'a', 'empty'])
    expect(r.replaced).toBeUndefined()
  })

  it('moves an open feed rather than doubling it when dropped from the menu', () => {
    const s = openBox(fromSaved(undefined), feed('a')).slots
    const r = placeBox(s, feed('a'), 3)
    expect(kinds(r.slots)).toEqual(['following', 'a', 'empty'])
    expect(r.replaced).toBeUndefined()
  })

  it('closes a column, trimming the extra empties', () => {
    let s = openBox(fromSaved(undefined), feed('a')).slots
    s = openBox(s, feed('b')).slots
    s = openBox(s, feed('c')).slots
    s = closeBox(s, 3)
    expect(kinds(s)).toEqual(['following', 'a', 'b', 'empty'])
  })

  it('moves the columns to the right of a closed one over to fill its place', () => {
    let s = openBox(fromSaved(undefined), feed('a')).slots
    s = openBox(s, feed('b')).slots
    s = openBox(s, feed('c')).slots
    const c = s[3]
    s = closeBox(s, 1)
    expect(kinds(s)).toEqual(['following', 'b', 'c', 'empty'])
    expect(s[2]).toBe(c)
  })

  it('saves boxes without the page, and reads back only good entries', () => {
    let s = openBox(fromSaved(undefined), feed('a')).slots
    s = withPage(s, true)
    expect(kinds(s)).toEqual(['page', 'following', 'a', 'empty'])
    const saved = toSaved(s)
    expect(saved.slots).toEqual([{kind: 'following'}, feed('a'), null])
    expect(kinds(fromSaved(saved))).toEqual(['following', 'a', 'empty'])
    expect(kinds(fromSaved({v: 1, slots: [{kind: 'feed', uri: 'javascript:x', name: 'x'}, feed('a'), feed('a'), {kind: 'page'}]}))).toEqual(['a', 'empty'])
  })

  it('puts the page at the left end, ahead of your columns, and takes it away again', () => {
    let s = withPage(fromSaved(undefined), true)
    expect(kinds(s)).toEqual(['page', 'following', 'empty'])
    expect(withPage(s, true)).toBe(s)
    s = withPage(s, false)
    expect(kinds(s)).toEqual(['following', 'empty'])
  })

  it('lines system boxes up left to right in the order they open', () => {
    let s = openBox(fromSaved(undefined), feed('a')).slots
    s = withPage(s, true)
    s = openBox(s, {kind: 'saved'}).slots
    expect(kinds(s)).toEqual(['page', 'saved', 'following', 'a', 'empty'])
    expect(openBox(s, {kind: 'saved'}).index).toBe(1)
    s = withPage(s, false)
    expect(kinds(s)).toEqual(['saved', 'following', 'a', 'empty'])
  })

  it('keeps column and menu widths, held within their limits', () => {
    const s = openBox(fromSaved(undefined), feed('a')).slots
    ;(s[1] as {width?: number}).width = 600
    const saved = toSaved(s, 300)
    expect(saved.menu).toBe(300)
    expect(saved.slots[1]).toEqual({...feed('a'), width: 600})
    const back = fromSaved(saved)
    expect((back[1] as {width?: number}).width).toBe(600)
    expect((back[0] as {width?: number}).width).toBeUndefined()
    expect(savedMenuWidth(saved)).toBe(300)
    expect((fromSaved({v: 1, slots: [{...feed('a'), width: 50}]})[0] as {width?: number}).width).toBe(COL.min)
    expect(savedMenuWidth({v: 1, slots: [], menu: 5000})).toBe(MENU.max)
    expect(savedMenuWidth(undefined)).toBe(MENU.initial)
  })

  it('keeps a notifications column, its live choice, and shut drawers', () => {
    const s = openBox(fromSaved(undefined), {kind: 'notifications'}).slots
    ;(s[1] as {live?: boolean}).live = true
    const saved = toSaved(s, undefined, ['trending'])
    expect(saved.slots[1]).toEqual({kind: 'notifications', live: true})
    expect(saved.closed).toEqual(['trending'])
    const back = fromSaved(saved)
    expect(back[1]!.kind).toBe('notifications')
    expect((back[1] as {live?: boolean}).live).toBe(true)
    expect(openBox(back, {kind: 'notifications'}).index).toBe(1)
    expect(savedClosed(saved)).toEqual(['trending'])
    expect(savedClosed({v: 1, slots: [], closed: [3, 'about']})).toEqual(['about'])
    expect(toSaved(s).closed).toBeUndefined()
  })

  it('opens a post from a column in the column after it', () => {
    const post = (r: string) => ({kind: 'post' as const, uri: `at://did:plc:x/app.bsky.feed.post/${r}`})
    let s = openBox(fromSaved(undefined), {kind: 'notifications'}).slots
    const notif = s[1]!.id
    let r = openNext(s, 1, post('a'))
    expect(r.index).toBe(2)
    expect(r.slots[2]!.kind === 'post' && r.slots[2]!.from).toBe(notif)
    s = r.slots
    /* Another from the same column gets a new column too: nothing is replaced. */
    r = openNext(s, 1, post('b'))
    expect(r.slots.map((x) => (x.kind === 'post' ? x.uri.slice(-1) : x.kind))).toEqual(['following', 'notifications', 'b', 'a', 'empty'])
    /* Already open: shown where it is. */
    expect(openNext(r.slots, 0, post('b')).index).toBe(2)
    /* From Following: a new column right after it. */
    r = openNext(r.slots, 0, post('c'))
    expect(r.slots.map((x) => (x.kind === 'post' ? x.uri.slice(-1) : x.kind))).toEqual(['following', 'c', 'notifications', 'b', 'a', 'empty'])
    /* Saved and read back. */
    expect(fromSaved(toSaved(r.slots)).map((x) => x.kind)).toEqual(['following', 'post', 'notifications', 'post', 'post', 'empty'])
  })

  it('keeps chats, search and saved posts as columns of their own, one of each', () => {
    let s = openBox(fromSaved(undefined), {kind: 'messages'}).slots
    s = openBox(s, {kind: 'search'}).slots
    s = openBox(s, {kind: 'saved'}).slots
    expect(kinds(s)).toEqual(['saved', 'following', 'messages', 'search', 'empty'])
    expect(openBox(s, {kind: 'search'}).index).toBe(3)
    expect(kinds(fromSaved(toSaved(s)))).toEqual(['saved', 'following', 'messages', 'search', 'empty'])
  })

  it('works out where a dragged row lands, within its own group', () => {
    const mids = [10, 30, 50, 70, 90]
    const groups = [true, true, true, false, false]
    expect(reorderTarget(mids, groups, 2, 5)).toBe(0)
    expect(reorderTarget(mids, groups, 2, 25)).toBe(1)
    expect(reorderTarget(mids, groups, 2, 35)).toBe(2)
    expect(reorderTarget(mids, groups, 0, 45)).toBe(1)
    expect(reorderTarget(mids, groups, 0, 200)).toBe(2)
    expect(reorderTarget(mids, groups, 4, 0)).toBe(3)
    expect([0, 1, 2, 3].map((i) => reorderShift(i, 0, 2))).toEqual([2, -1, -1, 0])
    expect([0, 1, 2, 3].map((i) => reorderShift(i, 3, 1))).toEqual([0, 1, 1, -2])
  })

  it('opens who liked a post right after the column it was asked from', () => {
    const post = 'at://did:plc:x/app.bsky.feed.post/a'
    let s = openBox(fromSaved(undefined), feed('f')).slots
    const r = openNext(s, 0, {kind: 'engagement', of: 'liked-by', uri: post})
    expect(r.index).toBe(1)
    expect(r.slots.map((x) => x.kind)).toEqual(['following', 'engagement', 'feed', 'empty'])
    /* Reposted by from the same column gets its own column too. */
    s = openNext(r.slots, 0, {kind: 'engagement', of: 'reposted-by', uri: post}).slots
    expect(s.map((x) => (x.kind === 'engagement' ? x.of : x.kind))).toEqual(['following', 'reposted-by', 'liked-by', 'feed', 'empty'])
    expect(fromSaved(toSaved(s)).map((x) => (x.kind === 'engagement' ? x.of : x.kind))).toEqual(['following', 'reposted-by', 'liked-by', 'feed', 'empty'])
    expect(fromSaved({v: 1, slots: [{kind: 'engagement', of: 'nope', uri: post}]})[0]!.kind).toBe('empty')
  })

  it('gives a reply its own compose column beside its source, and stacks new posts at the start', () => {
    const s = openBox(openBox(fromSaved(undefined), feed('a')).slots, feed('b')).slots
    /* A new post: a column at the very start. */
    const n = composeSlot(s, undefined)
    expect(kinds(n.slots)).toEqual(['compose', 'following', 'a', 'b', 'empty'])
    /* Another new post: the same column. */
    expect(composeSlot(n.slots, undefined).id).toBe(n.id)
    /* A reply from Following: its own column right after Following; the new-post column stays put. */
    const r = composeSlot(n.slots, n.slots[1]!.id)
    expect(kinds(r.slots)).toEqual(['compose', 'following', 'compose', 'a', 'b', 'empty'])
    expect(r.slots[0]!.id).toBe(n.id)
    /* A second reply from Following: another column of its own. */
    const r2 = composeSlot(r.slots, r.slots[1]!.id)
    expect(r2.id).not.toBe(r.id)
    expect(kinds(r2.slots)).toEqual(['compose', 'following', 'compose', 'compose', 'a', 'b', 'empty'])
    /* Compose columns aren't kept. */
    expect(toSaved(r2.slots).slots.map((x) => x?.kind ?? null)).toEqual(['following', 'feed', 'feed', null])
  })



  it('keeps pinned columns where they are, and closes the others to one side', () => {
    let s = openBox(fromSaved(undefined), feed('a')).slots
    s = openBox(s, feed('b')).slots
    s = openBox(s, feed('c')).slots
    ;(s[1] as {pinned?: boolean}).pinned = true
    expect(moveBox(s, 1, 2)).toBe(s)
    expect(moveBox(s, 2, 1)).toBe(s)
    expect(closeBox(s, 1)).toBe(s)
    /* Close to the left of c: Following goes, pinned a stays, the rest closes up. */
    expect(kinds(closeSide(s, 3, 'left'))).toEqual(['a', 'c', 'empty'])
    /* Close to the right of Following: b and c go, pinned a stays. */
    expect(kinds(closeSide(s, 0, 'right'))).toEqual(['following', 'a', 'empty'])
    /* Close the others of b: Following and c go, pinned a stays. */
    expect(kinds(closeSide(s, 2, 'others'))).toEqual(['a', 'b', 'empty'])
    /* Pinned is kept. */
    expect((fromSaved(toSaved(s))[1] as {pinned?: boolean}).pinned).toBe(true)
  })
})

describe('homeColumn', () => {
  it('is the feed opened first, wherever it sits', () => {
    const slots = [
      {kind: 'notifications', id: 'box-a0-0'},
      {kind: 'feed', uri: 'at://x/app.bsky.feed.generator/b', name: 'B', id: 'box-c0-1'},
      {kind: 'following', id: 'box-b0-2'},
    ] as never
    expect(homeColumn(slots)?.id).toBe('box-b0-2')
  })
  it('is nothing without a feed open', () => {
    expect(homeColumn([{kind: 'search', id: 'box-a0-0'}] as never)).toBeUndefined()
  })
})
