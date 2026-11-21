/*
 * The "Embed post" HTML, as the shared EmbedDialog builds it: a blockquote
 * that Bluesky's embed script turns into the post, with the text, author
 * and date as a fallback. Every interpolated value is escaped.
 */
export const EMBED_SCRIPT = 'https://embed.bsky.app/static/embed.js'

export type ColorMode = 'system' | 'light' | 'dark'

/**
 * Based on a snippet of code from React, which itself was based on the escape-html library.
 * Copyright (c) Meta Platforms, Inc. and affiliates
 * Copyright (c) 2012-2013 TJ Holowaychuk
 * Copyright (c) 2015 Andreas Lubbe
 * Copyright (c) 2015 Tiancheng "Timothy" Gu
 * Licensed as MIT.
 */
export function escapeHtml(value: string): string {
  return String(value).replace(/["'&<>]/g, (ch) => {
    switch (ch) {
      case '"':
        return '&quot;'
      case '&':
        return '&amp;'
      case "'":
        return '&#x27;'
      case '<':
        return '&lt;'
      default:
        return '&gt;'
    }
  })
}

export function embedSnippet(input: {
  uri: string
  cid: string
  text: string
  langs?: string[]
  hasEmbed: boolean
  author: {did: string; handle: string; displayName?: string}
  date: string
  colorMode: ColorMode
  /** bsky.app's URL for a path, `/profile/...`. */
  appUrl: (path: string) => string
}): string {
  const toEmbedUrl = (path: string) => `${input.appUrl(path)}?ref_src=embed`
  const lang = input.langs?.[0] ?? ''
  const rkey = input.uri.split('/').pop() ?? ''
  const profileHref = toEmbedUrl(`/profile/${input.author.did}`)
  const href = toEmbedUrl(`/profile/${input.author.did}/post/${rkey}`)
  const e = escapeHtml
  return (
    `<blockquote class="bluesky-embed" data-bluesky-uri="${e(input.uri)}" data-bluesky-cid="${e(input.cid)}" data-bluesky-embed-color-mode="${e(input.colorMode)}">` +
    `<p lang="${e(lang)}">${e(input.text)}${input.hasEmbed ? `<br><br><a href="${e(href)}">[image or embed]</a>` : ''}</p>` +
    `&mdash; ${e(input.author.displayName || input.author.handle)} (<a href="${e(profileHref)}">@${e(input.author.handle)}</a>) <a href="${e(href)}">${e(input.date)}</a>` +
    `</blockquote><script async src="${EMBED_SCRIPT}" charset="utf-8"></script>`
  )
}
