/*
 * Cloudflare Pages function (link cards): an IMDb title's or person's card,
 * read from IMDb's own lookup. See core/horizon/link-cards/imdb.ts.
 */

import {fetchImdbCard} from '../../core/horizon/link-cards/imdb'

export const onRequestGet = async (ctx: {params: {id?: string | string[]}}) => {
  const id = String(ctx.params.id ?? '').toLowerCase()
  const card = await fetchImdbCard(id).catch(() => undefined)
  if (!card) return new Response(JSON.stringify({error: 'NotFound'}), {status: 404, headers: {'content-type': 'application/json'}})
  return new Response(JSON.stringify(card), {
    headers: {'content-type': 'application/json', 'cache-control': 'public, max-age=86400'},
  })
}
