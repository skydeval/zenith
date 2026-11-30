/*
 * Your replies first: in a thread's replies (a flat list, each with its
 * depth below the post), the branches with a reply of yours in them come
 * before the rest, so your own reply is easy to find again among many. Each
 * branch keeps its own replies under it, and both groups keep the order the
 * thread had.
 */
type Item = {depth: number; value: unknown}

const authorOf = (item: Item) => ((item.value as {post?: {author?: {did?: string}}}).post?.author?.did)

export function yourRepliesFirst<T extends Item>(items: readonly T[], you: string | undefined): T[] {
  if (!you) return [...items]
  const branches: T[][] = []
  for (const item of items) {
    if (item.depth <= 1 || !branches.length) branches.push([item])
    else branches[branches.length - 1]!.push(item)
  }
  const yours = (b: T[]) => b.some((i) => authorOf(i) === you)
  const first = branches.filter(yours)
  if (!first.length) return [...items]
  return [...first, ...branches.filter((b) => !yours(b))].flat()
}
