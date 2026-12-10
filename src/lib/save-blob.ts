import {showMessage} from '../state/interactions'

/*
 * Saving and sharing files. Where the page's host saves files itself
 * (window.Capacitor's SaveFiles), the file goes to it in pieces and lands in
 * the phone's Pictures, Movies or Downloads; a web view ignores a download
 * link. Anywhere else it's the browser's download.
 */
type Plugin = {
  begin(o: {name: string; type: string}): Promise<{id: string}>
  append(o: {id: string; data: string}): Promise<void>
  finish(o: {id: string; share?: boolean}): Promise<{folder?: string}>
}

const plugin = () => (window as {Capacitor?: {Plugins?: {SaveFiles?: Plugin}}}).Capacitor?.Plugins?.SaveFiles

/** Whether the host saves and shares files itself. */
export const hostSaves = () => !!plugin()

/* 768 KiB: a multiple of 3, so each piece is whole base64 on its own. */
const PIECE = 768 * 1024

function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

async function toHost(p: Plugin, blob: Blob, name: string, share: boolean) {
  const {id} = await p.begin({name, type: blob.type || 'application/octet-stream'})
  for (let at = 0; at < blob.size; at += PIECE) {
    await p.append({id, data: base64(new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer()))})
  }
  return p.finish({id, share})
}

/** Save `blob` as `name`: through the host where it saves files, else as a browser download. Throws when the host can't. */
export async function saveBlob(blob: Blob, name: string): Promise<void> {
  const p = plugin()
  if (p) {
    const {folder} = await toHost(p, blob, name, false)
    showMessage(folder ? `Saved to ${folder}` : 'Saved')
    return
  }
  const url = URL.createObjectURL(blob)
  followDownload(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Open the phone's share sheet with `blob` as a file, where the host offers it. False where it doesn't. */
export async function shareBlobThroughHost(blob: Blob, name: string): Promise<boolean> {
  const p = plugin()
  if (!p) return false
  await toHost(p, blob, name, true)
  return true
}

/** Follow a link as a named download (a browser's; a host's web view ignores it). */
export function followDownload(href: string, name: string) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
}
