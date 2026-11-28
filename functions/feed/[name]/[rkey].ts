/*
 * Cloudflare Pages function (link cards): a feed link fetched by Discord or
 * another chat app gets its card; everyone else gets the app. See
 * core/horizon/link-cards/handlers.ts.
 */

import {handleCollectionPage, type PagesContext} from '../../../core/horizon/link-cards/handlers'

export const onRequestGet = (ctx: PagesContext) => handleCollectionPage('feed', ctx)
