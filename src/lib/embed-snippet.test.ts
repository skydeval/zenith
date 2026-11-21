import {describe, expect, it} from 'vitest'

import {embedSnippet, escapeHtml} from './embed-snippet'

const base = {
  uri: 'at://did:plc:a/app.bsky.feed.post/3k',
  cid: 'bafy',
  text: 'hello',
  hasEmbed: false,
  author: {did: 'did:plc:a', handle: 'a.test', displayName: 'A'},
  date: 'Nov 21, 2026',
  colorMode: 'system' as const,
  appUrl: (p: string) => `https://bsky.app${p}`,
}

describe('embed snippet', () => {
  it('escapes everything it interpolates', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#x27;&amp;&#x27;&lt;/a&gt;')
    const s = embedSnippet({...base, text: '<script>alert(1)</script>', author: {...base.author, displayName: '"><img>'}})
    expect(s).not.toContain('<script>alert')
    expect(s).not.toContain('"><img>')
    expect(s).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('links the post and author on bsky.app and loads the embed script', () => {
    const s = embedSnippet({...base, hasEmbed: true, colorMode: 'dark'})
    expect(s).toContain('data-bluesky-uri="at://did:plc:a/app.bsky.feed.post/3k"')
    expect(s).toContain('data-bluesky-embed-color-mode="dark"')
    expect(s).toContain('href="https://bsky.app/profile/did:plc:a/post/3k?ref_src=embed">[image or embed]</a>')
    expect(s).toContain('(<a href="https://bsky.app/profile/did:plc:a?ref_src=embed">@a.test</a>)')
    expect(s.endsWith('<script async src="https://embed.bsky.app/static/embed.js" charset="utf-8"></script>')).toBe(true)
  })
})
