/*
 * Personal hidden lists in the stock list code (, stage 1b):
 * each one as an `app.bsky.graph.defs#listView`, so the stock list screen,
 * "My lists", the create and edit dialogs and "Add to lists" show it like
 * any list. The stock list queries and mutations route a hidden list here.
 *
 * - The list is addressed by its view address (`hiddenListViewUri`,
 *   `at://<owner>/tools.umbrae.list/<rkey>`), which names no group.
 * - A moderation list shows as one the reader mutes or blocks through, as
 *   their own subscription to it applies it (`hiddenListAction`); a people
 *   list as a curation list.
 * - It opens on the stock list route, `/profile/<owner>/lists/<rkey>`,
 *   for its owner (`useHiddenListUriAt`).
 */

import {type AtUriString} from '@atproto/syntax'

import {type app} from '#/lexicons'
import {
  getHiddenLists,
  HIDDEN_LIST_VIEW_CID,
  type HiddenList,
  hiddenListAction,
  hiddenListViewUri,
  isHiddenListViewUri,
  useHiddenLists,
} from './lists'
import {type Purpose} from './rules/list'

export {isHiddenListViewUri}

type Creator = {did: string; handle?: string; displayName?: string}

function creatorView(creator: Creator): app.bsky.actor.defs.ProfileView {
  return {
    $type: 'app.bsky.actor.defs#profileView',
    did: creator.did,
    handle: creator.handle || 'handle.invalid',
    ...(creator.displayName ? {displayName: creator.displayName} : {}),
  } as app.bsky.actor.defs.ProfileView
}

/** The stock purpose a hidden list shows as. */
export function stockPurpose(purpose: Purpose) {
  return purpose === 'curate'
    ? 'app.bsky.graph.defs#curatelist'
    : purpose === 'reference'
      ? 'app.bsky.graph.defs#referencelist'
      : 'app.bsky.graph.defs#modlist'
}

/** A hidden list as a stock list view. */
export function hiddenListView(
  list: HiddenList,
  creator: Creator,
): app.bsky.graph.defs.ListView {
  const uri = hiddenListViewUri(list) as AtUriString
  const action = hiddenListAction(creator.did, list)
  return {
    $type: 'app.bsky.graph.defs#listView',
    uri,
    cid: HIDDEN_LIST_VIEW_CID,
    creator: creatorView(creator),
    name: list.list.name,
    purpose: stockPurpose(list.list.purpose),
    ...(list.list.description ? {description: list.list.description} : {}),
    listItemCount: list.items.length,
    indexedAt: list.list.createdAt,
    viewer:
      action === 'mute'
        ? {muted: true}
        : action === 'block'
          ? {blocked: uri}
          : {},
  } as app.bsky.graph.defs.ListView
}

/** The reader's hidden list at a view address, if it's one. */
export function hiddenListAt(
  did: string | undefined,
  uri: string | undefined,
): HiddenList | undefined {
  if (!uri || !isHiddenListViewUri(uri)) return undefined
  return getHiddenLists(did).find(list => hiddenListViewUri(list) === uri)
}

/** The reader's hidden lists as stock list views. */
export function hiddenListViews(creator: Creator) {
  return getHiddenLists(creator.did).map(list => hiddenListView(list, creator))
}

/** A hidden list's entries as stock list item views. */
export function hiddenListItemViews(
  list: HiddenList,
  profiles: Map<string, app.bsky.actor.defs.ProfileView>,
): app.bsky.graph.defs.ListItemView[] {
  return list.items.map(item => ({
    $type: 'app.bsky.graph.defs#listItemView',
    uri: item.uri as AtUriString,
    subject:
      profiles.get(item.subject) ??
      ({
        $type: 'app.bsky.actor.defs#profileView',
        did: item.subject,
        handle: 'handle.invalid',
      } as app.bsky.actor.defs.ProfileView),
  }))
}

/** The reader's hidden lists, each with `actor`'s entry on it if any. */
export function hiddenListsWithMembership(
  creator: Creator,
  actor: string,
  subject: app.bsky.actor.defs.ProfileView,
) {
  return getHiddenLists(creator.did).map(list => {
    const item = list.items.find(each => each.subject === actor)
    return {
      $type: 'app.bsky.graph.getListsWithMembership#listWithMembership',
      list: hiddenListView(list, creator),
      ...(item
        ? {
            listItem: {
              $type: 'app.bsky.graph.defs#listItemView',
              uri: item.uri as AtUriString,
              subject,
            },
          }
        : {}),
    }
  })
}

/**
 * The view address of `did`'s hidden list at `rkey`, if it has one: the
 * stock list route (`/profile/<name>/lists/<rkey>`) opens it for its owner.
 * Re-renders as the lists load.
 */
export function useHiddenListUriAt(
  did: string | undefined,
  rkey: string,
): string | undefined {
  const list = useHiddenLists(did).find(each => each.rkey === rkey)
  return list ? hiddenListViewUri(list) : undefined
}
