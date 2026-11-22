/*
 * The branch lines of a thread's tree view, worked out from the replies'
 * depths in reading order (depth 1 answers the opened post). A reply at
 * depth d is indented d-1 steps. For each step to its left it gets a line
 * running past it when the post at that level still has replies further
 * down; at its own step an elbow from the post it answers: a tee when that
 * post has more replies after this one, an end when this is its last.
 */
export type TreeRails = {indent: number; pass: boolean[]; elbow?: 'tee' | 'end'}

export function treeRails(depths: number[]): TreeRails[] {
  /* Whether a reply at `depth` comes later, before the thread climbs above that depth. */
  const later = (i: number, depth: number) => {
    for (let j = i + 1; j < depths.length; j++) {
      if (depths[j]! < depth) return false
      if (depths[j] === depth) return true
    }
    return false
  }
  return depths.map((d, i) => {
    const indent = Math.max(0, d - 1)
    if (!indent) return {indent, pass: []}
    const pass = Array.from({length: indent - 1}, (_, k) => later(i, k + 2))
    return {indent, pass, elbow: later(i, d) ? 'tee' : 'end'}
  })
}
