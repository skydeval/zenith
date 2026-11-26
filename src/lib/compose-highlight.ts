import {RichText} from '@bsky/sdk/richtext'

import {mayHaveMarks, parseMarks} from './marks'

/*
 * What the composer colours as you type: links, mentions and hashtags (found
 * as they'll be when posted), the `||` spoiler markers and the formatting
 * markers, and anything past the
 * character limit. The text box stays a plain text box; these pieces are
 * drawn behind it, letter for letter, so the colours line up with the text.
 */
export type PieceKind = 'link' | 'mention' | 'tag' | 'marker'
export type Piece = {text: string; kind?: PieceKind; over?: boolean}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : undefined

/** Where the text passes `limit` graphemes (a UTF-16 offset), or undefined if it doesn't. */
export function overflowAt(text: string, limit: number): number | undefined {
  if (!segmenter) {
    const chars = [...text]
    return chars.length > limit ? chars.slice(0, limit).join('').length : undefined
  }
  let n = 0
  for (const s of segmenter.segment(text)) {
    if (n === limit) return s.index
    n++
  }
  return undefined
}

function detected(text: string): Piece[] {
  const rt = new RichText({text})
  rt.detectFacetsWithoutResolution()
  const out: Piece[] = []
  for (const seg of rt.segments()) {
    const kind: PieceKind | undefined = seg.isLink() ? 'link' : seg.isMention() ? 'mention' : seg.isTag() ? 'tag' : undefined
    if (kind) out.push({text: seg.text, kind})
    else {
      /* Spoiler markers in plain stretches. */
      const parts = seg.text.split(/(\|\|)/)
      for (const p of parts) if (p) out.push(p === '||' ? {text: p, kind: 'marker'} : {text: p})
    }
  }
  return withFormatMarkers(out)
}

/* The formatting markers (`*`, `~~`, `` ` ``) in plain stretches, coloured as markers too. */
function withFormatMarkers(pieces: Piece[]): Piece[] {
  const text = pieces.map((p) => p.text).join('')
  if (!mayHaveMarks(text)) return pieces
  const opaque = new Uint8Array(text.length)
  let at = 0
  for (const p of pieces) {
    if (p.kind) opaque.fill(1, at, at + p.text.length)
    at += p.text.length
  }
  const {hidden} = parseMarks(text, opaque)
  const out: Piece[] = []
  at = 0
  for (const p of pieces) {
    if (p.kind) out.push(p)
    else {
      let from = 0
      for (let i = 1; i <= p.text.length; i++) {
        if (i === p.text.length || hidden[at + i] !== hidden[at + from]) {
          out.push(hidden[at + from] ? {text: p.text.slice(from, i), kind: 'marker'} : {text: p.text.slice(from, i)})
          from = i
        }
      }
    }
    at += p.text.length
  }
  return out
}

/** The text in coloured pieces, with what's past `limit` marked. Joined, the pieces are the text exactly. */
export function highlightPieces(text: string, limit: number): Piece[] {
  const pieces = detected(text)
  const cut = overflowAt(text, limit)
  if (cut === undefined) return pieces
  const out: Piece[] = []
  let at = 0
  for (const p of pieces) {
    const end = at + p.text.length
    if (end <= cut) out.push(p)
    else if (at >= cut) out.push({...p, over: true})
    else {
      out.push({...p, text: p.text.slice(0, cut - at)})
      out.push({...p, text: p.text.slice(cut - at), over: true})
    }
    at = end
  }
  return out
}
