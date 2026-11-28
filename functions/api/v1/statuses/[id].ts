/*
 * Cloudflare Pages function (link cards): the Mastodon-shaped status Discord
 * reads for a link's richer card. See core/horizon/link-cards/handlers.ts.
 */

import {handleStatus, type PagesContext} from '../../../../core/horizon/link-cards/handlers'

export const onRequestGet = (ctx: PagesContext) => handleStatus(ctx)
