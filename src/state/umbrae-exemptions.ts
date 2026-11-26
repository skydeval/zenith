import {createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {addExemption, getExemptions, isLabelExempt, type KeptExemption, type NewExemption, removeExemption, subjectAccountOf} from '#/horizon/umbrae/exemptions'

/*
 * Label exemptions: ignore one label, or every
 * label from one labeler, on one account, for you alone. Kept in your Only
 * me group by the shared `umbrae/exemptions.ts`, which also takes them off
 * every AppView answer as it's read. This tells the views when they change, so
 * what's already on screen updates at once too.
 */
const [version, setVersion] = createSignal(0)
const bump = () => setVersion((v) => v + 1)

export type {KeptExemption}
export {subjectAccountOf}

/** Signal a load that happened elsewhere (the host's first read). */
export const exemptionsChanged = bump

/** Your exemptions for `subject`. */
export function exemptionsFor(subject: string): KeptExemption[] {
  version()
  return getExemptions(getCurrentClients()?.did).filter((e) => e.exemption.subject === subject)
}

/** Whether you've chosen not to apply this label to this account. */
export function labelExempt(subject: string | undefined, src: string | undefined, val: string | undefined): boolean {
  version()
  if (!subject || !src || !val) return false
  return isLabelExempt(getExemptions(getCurrentClients()?.did), subject, src, val)
}

export async function exempt(subject: string, kind: NewExemption): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await addExemption(c.pdsClient, c.did, subject, kind)
  bump()
}

export async function unexempt(uri: string): Promise<void> {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  await removeExemption(c.pdsClient, c.did, uri)
  bump()
}
