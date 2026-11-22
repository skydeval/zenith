import {describe, expect, it} from 'vitest'

import {treeRails} from './thread-tree'

describe('tree view branch lines', () => {
  it('runs lines past replies while their level has more to come', () => {
    /*
     * a (1)
     *   b (2)      tee: c follows at 2
     *     x (3)    pass at level 2 (c still to come), end at 3
     *   c (2)      end
     * d (1)
     */
    const r = treeRails([1, 2, 3, 2, 1])
    expect(r[0]).toEqual({indent: 0, pass: []})
    expect(r[1]).toEqual({indent: 1, pass: [], elbow: 'tee'})
    expect(r[2]).toEqual({indent: 2, pass: [true], elbow: 'end'})
    expect(r[3]).toEqual({indent: 1, pass: [], elbow: 'end'})
    expect(r[4]).toEqual({indent: 0, pass: []})
  })
  it('stops a line once its last reply is drawn', () => {
    const r = treeRails([1, 2, 3, 3, 1])
    expect(r[2]).toEqual({indent: 2, pass: [false], elbow: 'tee'})
    expect(r[3]).toEqual({indent: 2, pass: [false], elbow: 'end'})
  })
})
