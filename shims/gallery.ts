/*
 * `#/state/gallery` for this build. the shared compresses through Expo's
 * image manipulator, which on web is a canvas underneath; this does the same
 * on a canvas directly, with the shared exact search: binary search on JPEG
 * quality, and below 13% shrink the longest side by 0.8 and start again, at
 * most four times. Used for link-card thumbnails and attached images.
 */
import {nanoid} from 'nanoid'

export type ImageMeta = {path: string; width: number; height: number; mime: string}
export type ImageSource = ImageMeta & {id: string}
export type ComposerImage = {
  alt: string
  source: ImageSource
  localRefPath?: string
  transformed?: ImageMeta
  manips?: unknown
}

export async function createComposerImage(raw: ImageMeta): Promise<ComposerImage> {
  return {alt: '', source: {id: nanoid(), path: raw.path, width: raw.width, height: raw.height, mime: raw.mime}}
}

function containImageRes(w: number, h: number, max: number): [number, number] {
  if (w > max || h > max) {
    const scale = w > h ? max / w : max / h
    return [Math.floor(w * scale), Math.floor(h * scale)]
  }
  return [w, h]
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Unable to load image'))
    img.src = src
  })
}

/** Bytes of a base64 data URI's payload. */
function dataUriSize(uri: string) {
  const b64 = uri.slice(uri.indexOf(',') + 1)
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  return Math.floor((b64.length * 3) / 4) - pad
}

export async function compressImage(
  img: ComposerImage,
  {maxDimension, maxSize}: {maxDimension: number; maxSize: number},
): Promise<{path: string; width: number; height: number; mime: string; size: number}> {
  const source = img.transformed || img.source
  const el = await loadImage(source.path)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Unable to compress image')

  let attempts = 0
  let currentDimension = maxDimension
  let minQ = 0
  let maxQ = 101
  let best: {path: string; width: number; height: number; mime: string; size: number} | undefined

  while (maxQ - minQ > 1) {
    if (attempts >= 4) break
    const [w, h] = containImageRes(source.width || el.naturalWidth, source.height || el.naturalHeight, currentDimension)
    const q = Math.round((maxQ + minQ) / 2)
    if (q <= 13) {
      minQ = 0
      maxQ = 101
      attempts++
      currentDimension = Math.floor(currentDimension * 0.8)
      continue
    }
    canvas.width = w
    canvas.height = h
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(el, 0, 0, w, h)
    const uri = canvas.toDataURL('image/jpeg', q / 100)
    const size = dataUriSize(uri)
    if (size <= maxSize) {
      minQ = q
      best = {path: uri, width: w, height: h, mime: 'image/jpeg', size}
    } else {
      maxQ = q
    }
  }

  if (best) return best
  throw new Error('Unable to compress image')
}
