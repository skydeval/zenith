/*
 * Umbrae's record NSIDs, from Umbrae v0.4.2 (`umbrae-lexicons/src/lib.rs`,
 * commit 7f37066), with v0.7.0's (commit ebffcb8).
 */

/** The group type: one author's hidden posts for one group, or only-me. */
export const SPACE_TYPE = 'tools.umbrae.space'
/** A hidden post: the fields of `app.bsky.feed.post`. */
export const POST = 'tools.umbrae.post'
/** A like of a hidden post. */
export const LIKE = 'tools.umbrae.like'
/** The group's name, written by the authority. */
export const GROUP = 'tools.umbrae.group'
/** A bookmark of a hidden post, in the author's only-me group. */
export const BOOKMARK = 'tools.umbrae.bookmark'
/** A repost of a hidden post, in that post's own group (v0.4.0). */
export const REPOST = 'tools.umbrae.repost'
/** A hidden list (block, mute or curate) (v0.4.1). */
export const LIST = 'tools.umbrae.list'
/** One account on a hidden list (v0.4.1). */
export const LISTITEM = 'tools.umbrae.listitem'
/** Don't apply a label, labeler or list to one account (v0.4.1). */
export const EXEMPTION = 'tools.umbrae.exemption'
/** A hidden profile, one copy per audience at `self` (v0.4.2, v0.7.0). */
export const PROFILE = 'tools.umbrae.profile'
/** A hidden follow, in only-me (v0.4.2). */
export const FOLLOW = 'tools.umbrae.follow'
/** Who may reply to a hidden post, and its hidden replies (v0.4.2). */
export const THREADGATE = 'tools.umbrae.threadgate'
/** Detached and disabled quotes of a hidden post (v0.4.2). */
export const POSTGATE = 'tools.umbrae.postgate'
/** An author-driven feed in a community (v0.7.0). */
export const FEED = 'tools.umbrae.feed'
/** A subscription to a hidden list, in only-me (v0.7.0). */
export const LIST_SUBSCRIPTION = 'tools.umbrae.listSubscription'
/** The followers space's key: a private account's approved followers. */
export const FOLLOWERS_SKEY = 'followers'
/** Shared community definitions: `#communityRef` and `#unavailablePost`. */
export const COMMUNITY_DEFS = 'tools.umbrae.community.defs'
/** What a community app shows in place of a post the viewer can't see. */
export const UNAVAILABLE_POST = 'tools.umbrae.community.defs#unavailablePost'
/** An account's "everyone with Umbrae" space key. */
export const EVERYONE_SKEY = 'everyone'
/**
 * An account's profile space key (v0.7.3): the one space holding its hidden
 * profile, with the group policy and no members.
 */
export const PROFILE_SKEY = 'profile'
/** At most this many audiences on one profile. */
export const MAX_PROFILE_AUDIENCES = 100
export const AUDIENCE_FOLLOWERS = 'tools.umbrae.profile#followersAudience'
export const AUDIENCE_GROUP = 'tools.umbrae.profile#groupAudience'
export const AUDIENCE_COMMUNITY = 'tools.umbrae.profile#communityAudience'
export const AUDIENCE_EVERYONE = 'tools.umbrae.profile#everyoneAudience'
/** Whoever passes the owner's private-account rules (v0.8.1). */
export const AUDIENCE_PRIVATE = 'tools.umbrae.profile#privateAudience'
export const RULE_MENTION = 'tools.umbrae.threadgate#mentionRule'
export const RULE_FOLLOWING = 'tools.umbrae.threadgate#followingRule'
export const RULE_FOLLOWER = 'tools.umbrae.threadgate#followerRule'
export const RULE_LIST = 'tools.umbrae.threadgate#listRule'
export const RULE_DISABLE = 'tools.umbrae.postgate#disableRule'
/** The space type of a shared list (v0.4.1). */
export const LIST_SPACE_TYPE = 'tools.umbrae.listSpace'
export const EXEMPTION_LABEL = 'tools.umbrae.exemption#label'
export const EXEMPTION_LABELER = 'tools.umbrae.exemption#labeler'
export const EXEMPTION_LIST = 'tools.umbrae.exemption#list'
/** A public list, as a `#list` rule or a list subscription names it. */
export const BSKY_LIST = 'app.bsky.graph.list'
/** A public post. */
export const BSKY_POST = 'app.bsky.feed.post'
/** A public starter pack, as a follow's `via` may name it (v0.10.6). */
export const BSKY_STARTERPACK = 'app.bsky.graph.starterpack'
/** A public list's moderation purpose. */
export const PUBLIC_MODLIST = 'app.bsky.graph.defs#modlist'
/** A hidden block: the native record, in the owner's block space (v0.10.4). */
export const BSKY_BLOCK = 'app.bsky.graph.block'
/** A hidden status: the native record, at `self` in the profile space. */
export const BSKY_STATUS = 'app.bsky.actor.status'
/** The one status value this version knows; readers show no other. */
export const STATUS_LIVE = 'app.bsky.actor.status#live'
/** A hidden verification, by an audience space's authority (v0.10.5). */
export const BSKY_VERIFICATION = 'app.bsky.graph.verification'
/** A hidden feed generator, served by `getFeedSkeleton` (v0.10.5). */
export const FEED_GENERATOR = 'tools.umbrae.feedGenerator'
/** A hidden feed generator's skeleton, at the service it names. */
export const FEED_GET_SKELETON = 'tools.umbrae.feed.getFeedSkeleton'
/** A hidden starter pack (v0.10.6). */
export const STARTERPACK = 'tools.umbrae.starterpack'
/** Leaving a hidden reference list's presentation (v0.10.6). */
export const LIST_OPT_OUT = 'tools.umbrae.listOptOut'
/** The block space's key: the owner's hidden blocks, and nothing else. */
export const BLOCKS_SKEY = 'blocks'
/** Handing a community app the caller's block list (v0.10.4). */
export const COMMUNITY_REGISTER_BLOCKS = 'tools.umbrae.community.registerBlocks'
/** Self-labels, as on public records. */
export const SELF_LABELS = 'com.atproto.label.defs#selfLabels'
/** Which new Umbrae posts notify the account, at `self` in only-me (v0.10.13). */
export const NOTIFICATION_PREFS = 'tools.umbrae.notificationPrefs'
/** The record key for singletons. */
export const SELF_RKEY = 'self'
/** The group record's only record key. */
export const GROUP_RKEY = SELF_RKEY
