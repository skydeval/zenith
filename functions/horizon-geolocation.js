/*
 * Cloudflare Pages function: the visitor's country (and region) for the
 * app, from what Cloudflare already knows about the request. The
 * same answer as the shared functions/horizon-geolocation.ts. Nothing is
 * logged or stored. Deployed with the build (wrangler picks up ./functions).
 */
export const onRequestGet = ({request}) => {
  const cf = request.cf ?? {}
  const country = cf.country
  /* Cloudflare's "XX" is unknown, "T1" is Tor. */
  const countryCode = country && /^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1' ? country : undefined
  const regionCode = countryCode && cf.regionCode && /^[A-Z0-9]{1,3}$/.test(cf.regionCode) ? cf.regionCode : undefined
  return new Response(JSON.stringify({countryCode, regionCode}), {
    headers: {'content-type': 'application/json', 'cache-control': 'private, no-store'},
  })
}
