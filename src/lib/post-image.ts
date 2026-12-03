import {RichText as RichTextAPI} from '@bsky/sdk/richtext'

import {mediaSpoilerState} from '#/horizon/media-spoilers/read'
import {buildSpoilerLayout, rendersSpoilers, type SpoilerPart} from '#/horizon/spoilers/layout'
import {resolvePdsForIdentifier} from '#/state/queries/pds-detection'

import type {PostView} from '../types'
import {displayName} from './paths'
import {fullDate} from './time'

/*
 * A post drawn as a picture, to share or save: its author, its words, its
 * first picture and when it was posted, on a card. Drawn on a canvas, so
 * the pictures in it come from the author's own server (Bluesky's image
 * server won't let a page read its pictures); one that can't be had is left
 * out, and an avatar becomes the author's initial.
 */

export type PostImageTheme = 'light' | 'dark'

const W = 1080
const PAD = 72
const CARD_PAD = 56
const INNER = W - 2 * PAD - 2 * CARD_PAD
const FONT = `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
const MAX_TEXT_LINES = 22
const MAX_PICTURE_H = 900

const COLOURS = {
  light: {back: ['#e8edf7', '#d7e0f2'], card: '#ffffff', ink: '#141822', muted: '#5b6475', line: '#dfe4ee', accent: '#2a5fae'},
  dark: {back: ['#161b26', '#0d1118'], card: '#1d2330', ink: '#eef1f7', muted: '#9aa3b5', line: '#2c3444', accent: '#8fb2ff'},
} as const

/** Labels under which a post's pictures stay out of the image. */
const COVERED = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore', '!hide', '!warn'])

/** A Bluesky image-server address's account and picture: `/img/<kind>/plain/<did>/<cid>@<fmt>`. */
export function blobRefOf(url: string | undefined): {did: string; cid: string} | undefined {
  const m = url?.match(/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)\/([a-z0-9]{20,})(?:@[a-z]+)?(?:[?#].*)?$/)
  return m ? {did: decodeURIComponent(m[1]!), cid: m[2]!} : undefined
}

/**
 * A Bluesky image-server picture's own file, from its author's server (the
 * image server doesn't let a page read its pictures). Nothing when the
 * address isn't one, or it can't be had.
 */
export async function pictureBlob(url: string | undefined): Promise<Blob | undefined> {
  const ref = blobRefOf(url)
  if (!ref) return undefined
  try {
    const identity = await resolvePdsForIdentifier(ref.did)
    if (!identity?.pdsUrl) return undefined
    const res = await fetch(`${identity.pdsUrl.replace(/\/$/, '')}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(ref.did)}&cid=${encodeURIComponent(ref.cid)}`, {signal: AbortSignal.timeout(15_000)})
    return res.ok ? await res.blob() : undefined
  } catch {
    return undefined
  }
}

async function loadPicture(url: string | undefined): Promise<ImageBitmap | undefined> {
  const blob = await pictureBlob(url)
  try {
    return blob ? await createImageBitmap(blob) : undefined
  } catch {
    return undefined
  }
}

/** The first pictures of a post (its own, or beside a quote), and how many there are. */
export function postPictures(post: PostView): {first?: {url: string; ratio?: number}; count: number} {
  const e = post.embed as {$type?: string; images?: {fullsize: string; aspectRatio?: {width: number; height: number}}[]; media?: unknown} | undefined
  const media = (e?.$type === 'app.bsky.embed.recordWithMedia#view' ? e.media : e) as typeof e
  const imgs = media?.$type === 'app.bsky.embed.images#view' ? (media.images ?? []) : []
  const first = imgs[0]
  if (!first) return {count: 0}
  const r = first.aspectRatio
  return {first: {url: first.fullsize, ratio: r && r.width > 0 && r.height > 0 ? r.width / r.height : undefined}, count: imgs.length}
}

/** Whether labels keep a post itself out of the image (a parent or quoted post). */
export function hiddenByLabels(labels: {val: string}[] | undefined): boolean {
  return (labels ?? []).some((l) => COVERED.has(l.val))
}

/** Whether the first picture stays out: a label covers it, or its author marked it a spoiler or content warning. */
export function picturesCovered(post: PostView): boolean {
  if ([...(post.labels ?? []), ...(post.author.labels ?? [])].some((l) => COVERED.has(l.val))) return true
  const e = post.embed as {$type?: string; media?: unknown} | undefined
  const media = e?.$type === 'app.bsky.embed.recordWithMedia#view' ? e.media : e
  try {
    return !!media && !!mediaSpoilerState(post.record, media as never).flags[0]
  } catch {
    return false
  }
}

/** A spoiler's words become a bar of about their length, so the picture doesn't give them away. */
const BAR = '\u2587'
const bar = (s: string) => BAR.repeat(Math.max(3, Math.min(24, graphemes(s.trim()).length)))

/** The words to draw: the post's text, with its spoilers covered. */
export function shownText(text: string, facets: unknown): string {
  const rt = new RichTextAPI({text, facets: facets as never})
  if (!rendersSpoilers(rt)) return text
  const part = (p: SpoilerPart) => (p.kind === 'spoiler' ? bar(p.richText.text) : (p.cwLine ? 'CW: ' : '') + p.richText.text)
  return buildSpoilerLayout(rt, {compact: true})
    .items.map((it) => (it.kind === 'run' ? [...it.parts, ...it.tail].map(part).join('') : it.parts.map((p) => bar(p.richText.text)).join(' ')))
    .join('\n')
}

const graphemes = (s: string): string[] => {
  const Seg = (Intl as {Segmenter?: typeof Intl.Segmenter}).Segmenter
  return Seg ? [...new Seg(undefined, {granularity: 'grapheme'}).segment(s)].map((x) => x.segment) : [...s]
}

/** Lines that fit `width`, keeping the text's own line breaks; a word too long for a line is broken. */
export function wrapLines(measure: (s: string) => number, text: string, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(?<=\s)/)) {
      if (measure(line + word) <= width) {
        line += word
        continue
      }
      if (line) out.push(line.trimEnd())
      line = ''
      if (measure(word) <= width) {
        line = word
        continue
      }
      for (const g of graphemes(word)) {
        if (measure(line + g) > width && line) {
          out.push(line)
          line = ''
        }
        line += g
      }
    }
    out.push(line.trimEnd())
  }
  return out
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function clipText(ctx: CanvasRenderingContext2D, s: string, width: number): string {
  if (ctx.measureText(s).width <= width) return s
  const gs = graphemes(s)
  while (gs.length && ctx.measureText(gs.join('') + '…').width > width) gs.pop()
  return gs.join('') + '…'
}

/** Another post drawn with this one: the post it replies to, or the post it quotes. `text` as shown (shownText). */
export type PostImageExtra = {author: {displayName?: string; handle: string; avatar?: string}; text: string}

type Colours = (typeof COLOURS)[PostImageTheme]

function drawAvatar(ctx: CanvasRenderingContext2D, img: ImageBitmap | undefined, author: {displayName?: string; handle: string}, x: number, y: number, size: number, c: Colours) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2)
  ctx.clip()
  if (img) {
    const s = Math.min(img.width, img.height)
    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, x, y, size, size)
  } else {
    ctx.fillStyle = c.accent
    ctx.fillRect(x, y, size, size)
    ctx.fillStyle = c.card
    ctx.font = `600 ${Math.round(size * 0.46)}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(graphemes(displayName(author))[0]?.toUpperCase() ?? '?', x + size / 2, y + size / 2 + 2)
  }
  ctx.restore()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
}

/** Name in bold, then @handle muted, on one line cut to `width`. */
function drawNameLine(ctx: CanvasRenderingContext2D, author: {displayName?: string; handle: string}, x: number, baseline: number, width: number, size: number, c: Colours) {
  ctx.font = `700 ${size}px ${FONT}`
  const name = clipText(ctx, displayName(author), width * 0.7)
  ctx.fillStyle = c.ink
  ctx.fillText(name, x, baseline)
  const used = ctx.measureText(name).width + size * 0.4
  ctx.font = `400 ${Math.round(size * 0.85)}px ${FONT}`
  ctx.fillStyle = c.muted
  if (width - used > size * 2) ctx.fillText(clipText(ctx, `@${author.handle}`, width - used), x + used, baseline)
}

/** Lines of `text` in `font` within `width`, at most `max` (the last cut with …). */
function linesOf(ctx: CanvasRenderingContext2D, text: string, font: string, width: number, max: number): string[] {
  ctx.font = font
  let lines = wrapLines((s) => ctx.measureText(s).width, text, width)
  while (lines.length && !lines.at(-1)!.trim()) lines.pop()
  if (lines.length > max) lines = [...lines.slice(0, max - 1), clipText(ctx, lines[max - 1]! + '…', width)]
  return lines
}

/**
 * Draw the post: `text` its words as shown (shownText); `pictures` false
 * leaves its pictures out. `parent`: the post it replies to, drawn above it
 * with a thread line between; `quote`: the post it quotes, as a card under it.
 */
export async function drawPostImage(
  post: PostView,
  theme: PostImageTheme,
  opts: {pictures: boolean; site: string; text: string; parent?: PostImageExtra; quote?: PostImageExtra},
): Promise<HTMLCanvasElement> {
  const c = COLOURS[theme]
  const pics = postPictures(post)
  const [avatar, picture, parentAvatar, quoteAvatar] = await Promise.all([
    loadPicture(post.author.avatar),
    opts.pictures && pics.first ? loadPicture(pics.first.url) : Promise.resolve(undefined),
    opts.parent ? loadPicture(opts.parent.author.avatar) : Promise.resolve(undefined),
    opts.quote ? loadPicture(opts.quote.author.avatar) : Promise.resolve(undefined),
  ])

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const HEAD = 112
  const nameX = PAD + CARD_PAD + HEAD + 28
  const nameW = INNER - HEAD - 28

  const textFont = `400 44px ${FONT}`
  const LINE_H = 60
  const lines = linesOf(ctx, opts.text, textFont, INNER, MAX_TEXT_LINES)
  const textH = lines.length * LINE_H

  /* The post it replies to: a smaller avatar on the same line as the main one's, its words beside it. */
  const P_AV = 84
  const P_FONT = `400 38px ${FONT}`
  const P_LINE = 52
  const pLines = opts.parent ? linesOf(ctx, opts.parent.text, P_FONT, nameW, 8) : []
  const parentH = opts.parent ? Math.max(P_AV, 46 + (pLines.length ? 12 + pLines.length * P_LINE : 0)) + 40 : 0

  const ratio = picture ? picture.width / picture.height : undefined
  const picH = ratio ? Math.min(MAX_PICTURE_H, Math.round(INNER / ratio)) : 0
  const picW = ratio ? Math.min(INNER, Math.round(picH * ratio)) : 0

  /* The quoted post: a bordered card. */
  const Q_PAD = 32
  const Q_AV = 56
  const Q_FONT = `400 36px ${FONT}`
  const Q_LINE = 50
  const qLines = opts.quote ? linesOf(ctx, opts.quote.text, Q_FONT, INNER - 2 * Q_PAD, 8) : []
  const quoteH = opts.quote ? Q_PAD + Q_AV + (qLines.length ? 20 + qLines.length * Q_LINE : 0) + Q_PAD : 0

  const cardH = CARD_PAD + parentH + HEAD + (textH ? 36 + textH : 0) + (picH ? 36 + picH : 0) + (quoteH ? 36 + quoteH : 0) + 36 + 1 + 32 + 34 + CARD_PAD
  const H = PAD + cardH + PAD
  canvas.width = W
  canvas.height = H

  /* Background and card. */
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, c.back[0])
  g.addColorStop(1, c.back[1])
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.5)' : 'rgba(20,30,60,0.14)'
  ctx.shadowBlur = 48
  ctx.shadowOffsetY = 12
  ctx.fillStyle = c.card
  roundRect(ctx, PAD, PAD, W - 2 * PAD, cardH, 40)
  ctx.fill()
  ctx.restore()

  const x = PAD + CARD_PAD
  let y = PAD + CARD_PAD

  /* The post it replies to, then the line down to this one's avatar. */
  if (opts.parent) {
    const ax = x + (HEAD - P_AV) / 2
    drawAvatar(ctx, parentAvatar, opts.parent.author, ax, y, P_AV, c)
    drawNameLine(ctx, opts.parent.author, nameX, y + 38, nameW, 36, c)
    ctx.fillStyle = c.ink
    ctx.font = P_FONT
    pLines.forEach((l, i) => ctx.fillText(l, nameX, y + 46 + 12 + i * P_LINE + 38))
    ctx.fillStyle = c.line
    roundRect(ctx, x + HEAD / 2 - 3, y + P_AV + 10, 6, parentH - P_AV - 20, 3)
    ctx.fill()
    y += parentH
  }

  drawAvatar(ctx, avatar, post.author, x, y, HEAD, c)
  ctx.fillStyle = c.ink
  ctx.font = `700 44px ${FONT}`
  ctx.fillText(clipText(ctx, displayName(post.author), nameW), nameX, y + 50)
  ctx.fillStyle = c.muted
  ctx.font = `400 34px ${FONT}`
  ctx.fillText(clipText(ctx, `@${post.author.handle}`, nameW), nameX, y + 98)
  y += HEAD

  /* Words. */
  if (textH) {
    y += 36
    ctx.fillStyle = c.ink
    ctx.font = textFont
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * LINE_H + 44))
    y += textH
  }

  /* First picture, with how many more there are. */
  if (picture && picH) {
    y += 36
    const px = x + (INNER - picW) / 2
    ctx.save()
    roundRect(ctx, px, y, picW, picH, 24)
    ctx.clip()
    ctx.drawImage(picture, px, y, picW, picH)
    ctx.restore()
    if (pics.count > 1) {
      const label = `+${pics.count - 1}`
      ctx.font = `600 32px ${FONT}`
      const lw = ctx.measureText(label).width + 32
      ctx.fillStyle = 'rgba(0,0,0,0.65)'
      roundRect(ctx, px + picW - lw - 20, y + picH - 64, lw, 46, 23)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(label, px + picW - lw - 4, y + picH - 30)
    }
    y += picH
  }

  /* The quoted post, in its card. */
  if (opts.quote) {
    y += 36
    ctx.strokeStyle = c.line
    ctx.lineWidth = 3
    roundRect(ctx, x + 1.5, y + 1.5, INNER - 3, quoteH - 3, 28)
    ctx.stroke()
    const qx = x + Q_PAD
    drawAvatar(ctx, quoteAvatar, opts.quote.author, qx, y + Q_PAD, Q_AV, c)
    drawNameLine(ctx, opts.quote.author, qx + Q_AV + 18, y + Q_PAD + 40, INNER - 2 * Q_PAD - Q_AV - 18, 32, c)
    ctx.fillStyle = c.ink
    ctx.font = Q_FONT
    qLines.forEach((l, i) => ctx.fillText(l, qx, y + Q_PAD + Q_AV + 20 + i * Q_LINE + 36))
    y += quoteH
  }

  /* Rule, then when, and where it was made. */
  y += 36
  ctx.fillStyle = c.line
  ctx.fillRect(x, y, INNER, 1)
  y += 1 + 32
  ctx.font = `400 30px ${FONT}`
  ctx.fillStyle = c.muted
  ctx.fillText(clipText(ctx, fullDate(post.record.createdAt), INNER * 0.6), x, y + 28)
  ctx.textAlign = 'right'
  ctx.fillStyle = c.accent
  ctx.font = `600 30px ${FONT}`
  ctx.fillText(opts.site, x + INNER, y + 28)
  ctx.textAlign = 'left'

  for (const b of [avatar, picture, parentAvatar, quoteAvatar]) b?.close()
  return canvas
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/png'))
}
