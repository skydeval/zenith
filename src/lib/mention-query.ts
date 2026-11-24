/*
 * The mention being typed in the composer: an @ at the start of the text or
 * after a space or bracket, then the handle so far, running up to the caret.
 * Its start is the @, so picking an account replaces the whole of it.
 */
const TYPING = /(^|[\s([{"'“‘])@([a-zA-Z0-9.:-]{1,253})$/

export function mentionAt(text: string, caret: number): {start: number; term: string} | undefined {
  const before = text.slice(0, caret)
  const m = TYPING.exec(before)
  if (!m) return undefined
  /* The caret in the middle of a handle: only when the rest of the word is empty. */
  if (/^[a-zA-Z0-9.:-]/.test(text.slice(caret, caret + 1))) return undefined
  return {start: m.index + m[1].length, term: m[2]}
}
