/*
 * Framing for profile images: the picked image is cut to the shape the shared code
 * uses (a square avatar, a 3:1 banner), with a zoom and a position chosen
 * by sliders, then drawn at the size the shared code uploads.
 */
export type Frame = {zoom: number; x: number; y: number}

export const AVATAR = {aspect: 1, width: 1000}
export const BANNER = {aspect: 3, width: 3000}

/**
 * The source rectangle for `frame`: the largest `aspect` box that fits,
 * shrunk by `zoom` (1 to 4), moved by `x` and `y` (0 to 1, 0.5 centred).
 */
export function sourceRect(imgW: number, imgH: number, aspect: number, frame: Frame) {
  let w = imgW
  let h = w / aspect
  if (h > imgH) {
    h = imgH
    w = h * aspect
  }
  const zoom = Math.min(4, Math.max(1, frame.zoom))
  w /= zoom
  h /= zoom
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return {sx: (imgW - w) * clamp(frame.x), sy: (imgH - h) * clamp(frame.y), sw: w, sh: h}
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('That image couldn’t be opened.'))
    img.src = src
  })
}

/** Draw the framed image; returns a PNG data URL at the target size, for the compressor. */
export function drawFrame(img: HTMLImageElement, shape: {aspect: number; width: number}, frame: Frame, canvas = document.createElement('canvas')) {
  const {sx, sy, sw, sh} = sourceRect(img.naturalWidth, img.naturalHeight, shape.aspect, frame)
  const width = Math.min(shape.width, Math.round(sw))
  const height = Math.round(width / shape.aspect)
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser can’t prepare images.')
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return {path: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height}
}
