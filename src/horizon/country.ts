import {refreshCountryLabelers} from '#/horizon/bsky-moderation/apply'

import {device} from '../../shims/storage'

/*
 * Which country's legal labelers apply, as the shared code decides it: only the
 * visitor's own country's (none for most), and every country's while it's
 * unknown. The country comes from the site's own /horizon-geolocation
 * (Cloudflare's guess from the request; functions/horizon-geolocation.js)
 * and is kept on the device as the shared code keeps it (`mergedGeolocation`), so
 * the shared setup reads it from the start on later visits.
 */
const CODE = /^[A-Z]{2}$/

/** Ask for the country; when it's new, rebuild the labeler list. True when the list changed. */
export async function lookUpCountry(): Promise<boolean> {
  if (import.meta.env.DEV) return false
  try {
    const res = await fetch('/horizon-geolocation', {cache: 'no-store'})
    if (!res.ok) return false
    const body = (await res.json()) as {countryCode?: unknown; regionCode?: unknown}
    const countryCode = typeof body.countryCode === 'string' && CODE.test(body.countryCode) ? body.countryCode : undefined
    if (!countryCode) return false
    const regionCode = typeof body.regionCode === 'string' ? body.regionCode : undefined
    device.set(['mergedGeolocation'], {countryCode, regionCode})
    device.set(['geolocationServiceResponse'], {countryCode, regionCode})
    return refreshCountryLabelers(countryCode)
  } catch {
    /* Unknown stays unknown: every country's labelers. */
    return false
  }
}

/* Asked once, as the app starts. */
let asked: Promise<boolean> | undefined
export const countryLookup = () => (asked ??= lookUpCountry())

/*
 * Before an account's moderation is set up: on a first visit (nothing kept
 * yet) wait a moment for the answer, so the labelers are right from the
 * first read; later visits already have it.
 */
export async function countryKnown(waitMs = 1500): Promise<void> {
  const lookup = countryLookup()
  const kept = (device.get(['mergedGeolocation']) as {countryCode?: string} | undefined)?.countryCode
  if (kept && CODE.test(kept)) {
    refreshCountryLabelers(kept)
    return
  }
  await Promise.race([lookup, new Promise((r) => setTimeout(r, waitMs))])
}
