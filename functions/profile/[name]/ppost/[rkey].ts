/*
 * Cloudflare Pages function (link cards): a kryphocron post link fetched by
 * Discord or another chat app gets a card that shows nothing of the post;
 * everyone else gets the app. See core/horizon/link-cards/handlers.ts.
 */

import {handlePrivatePostPage, type PagesContext} from '../../../../core/horizon/link-cards/handlers'

export const onRequestGet = (ctx: PagesContext) => handlePrivatePostPage(ctx)
