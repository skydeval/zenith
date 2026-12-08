/*
 * Sharing to other apps. Where the host's web view offers its share targets
 * (window.Capacitor's ShareTargets), the apps that take shared text are
 * listed with their names and icons, most used first, and one can be sent to
 * directly; `chooser` opens the system's own share sheet. Anywhere else
 * there's no list, and `chooser` is the browser's share sheet, where it has
 * one.
 */
export type ShareTarget = {id: string; label: string; icon?: string}

type Plugin = {
  list(): Promise<{targets: ShareTarget[]}>
  share(o: {id: string; text: string}): Promise<void>
  chooser(o: {text: string; title?: string}): Promise<void>
}

const plugin = () => (window as {Capacitor?: {Plugins?: {ShareTargets?: Plugin}}}).Capacitor?.Plugins?.ShareTargets

/** Whether this host lists its apps to share to. */
export const listsShareTargets = () => !!plugin()

let listed: Promise<ShareTarget[]> | undefined
/** The apps to share to, most used first (empty where there's no list). Asked once, then kept. */
export function shareTargets(): Promise<ShareTarget[]> {
  const p = plugin()
  if (!p) return Promise.resolve([])
  if (!listed) {
    listed = p.list().then(
      (r) => r.targets ?? [],
      () => {
        listed = undefined
        return []
      },
    )
  }
  return listed
}

/** Send the text straight to one app. */
export async function shareTo(id: string, text: string) {
  await plugin()!.share({id, text})
  /* Its place in the list changes with use: read again next time. */
  listed = undefined
}

/** Whether there's a share sheet to open at all (the host's, or the browser's). */
export const canChoose = () => !!plugin() || typeof navigator.share === 'function'

/** The system's own share sheet (every app, and the people it suggests). */
export async function shareWithChooser(text: string, title?: string) {
  const p = plugin()
  if (p) return p.chooser({text, title})
  try {
    await navigator.share({url: text, title})
  } catch (e) {
    if ((e as Error)?.name !== 'AbortError') throw e
  }
}
