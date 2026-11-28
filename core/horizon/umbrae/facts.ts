/*
 * What the hidden branches know about each hidden post shown this session,
 * in memory only (design §6.3). Filled by the adapter (`adapt.ts`).
 */

import {type app} from '#/lexicons'
import {hiddenPostParts} from './post-uri'

type Ref = {uri: string; cid: string}

export type HiddenPostFacts = {
  /** The group's ref. */
  space: string
  cid: string
  authorDid: string
  /** The viewer's own like, when they've liked it. */
  like?: string
  /** The thread's root, when the post is a reply. */
  root?: Ref
  /** The post it replies to, when it's a reply. */
  parent?: Ref
}

const facts = new Map<string, HiddenPostFacts>()

export function getHiddenPostFacts(uri: string): HiddenPostFacts | undefined {
  return facts.get(uri)
}

export function setHiddenPostFacts(uri: string, next: HiddenPostFacts) {
  facts.set(uri, next)
}

export function clearFacts() {
  facts.clear()
  shown.clear()
}

/**
 * The stock views made this session, by rkey, so a `hpost` link opens the
 * post it came from. Memory only: after a reload the link opens nothing,
 * since the URL never carries the post's group.
 */
const shown = new Map<string, app.bsky.feed.defs.PostView[]>()

/** The hidden post a `hpost/<rkey>` link under `name` (handle or DID) names. */
export function findShownHiddenPost(
  name: string,
  rkey: string,
): app.bsky.feed.defs.PostView | undefined {
  return shown
    .get(rkey)
    ?.find(view => view.author.did === name || view.author.handle === name)
}

/** A hidden post shown this session, by its address. */
export function shownHiddenPostByUri(
  uri: string,
): app.bsky.feed.defs.PostView | undefined {
  const rkey = hiddenPostParts(uri)?.rkey
  return rkey ? shown.get(rkey)?.find(view => view.uri === uri) : undefined
}

/** Keep a hidden post's stock view for its `hpost` link and quote preview. */
export function rememberShownHiddenPost(view: app.bsky.feed.defs.PostView) {
  const rkey = hiddenPostParts(view.uri)?.rkey
  if (!rkey) return
  const others = (shown.get(rkey) ?? []).filter(each => each.uri !== view.uri)
  shown.set(rkey, [...others, view])
}

/**
 * A shown hidden reply's root and parent refs, for code that links replies
 * to parents by `record.reply` (the stock thread traversal). Undefined for
 * anything else.
 */
export function hiddenReplyRefs(
  uri: string,
): {root: Ref; parent: Ref} | undefined {
  const known = facts.get(uri)
  if (!known?.parent) return undefined
  return {root: known.root ?? known.parent, parent: known.parent}
}
