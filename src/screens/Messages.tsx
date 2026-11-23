import {A, useNavigate, useParams, useSearchParams} from '@solidjs/router'
import {createMemo, createResource, createSignal, For, onCleanup, onMount, Show} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {Dialog} from '../components/Dialog'
import {Embed} from '../components/Embed'
import {Menu} from '../components/Menu'
import {RichText} from '../components/RichText'
import {
  acceptConvo,
  type Convo,
  addMembers,
  convoTitle,
  convoWith,
  createGroup,
  editGroup,
  getMembers,
  isGroup,
  removeMembers,
  deleteForMe,
  getConvo,
  getMessages,
  leaveConvo,
  listConvos,
  markRead,
  type Message,
  muteConvo,
  react,
  refreshChatUnread,
  sendMessage,
} from '../horizon/chat'
import {app} from '../lexicons'
import {systemText, type SystemData} from '../lib/chat-system'
import {displayName, profilePath} from '../lib/paths'
import {ago, fullDate, now} from '../lib/time'
import {useApp} from '../state/api-context'
import {showMessage} from '../state/interactions'
import type {EmbedView, PostView, ProfileBasic} from '../types'
import {setScreenTitle} from '../state/titles'
import {signIn} from '../auth'

/*
 * Chat, as the shared Messages screens: your conversations and requests, a
 * new chat with anyone who takes messages from you, and a conversation with
 * its messages kept current, reactions, delete for me, accept a request,
 * mute and leave. Group chats: make one, its name and members, and the
 * lines it shows when someone joins, leaves or renames it.
 */
const QUICK_REACTIONS = ['👍', '😆', '❤️', '👀', '😢']

function lastText(c: Convo) {
  const m = c.lastMessage as Message | undefined
  if (m?.$type === 'chat.bsky.convo.defs#systemMessageView') return 'The group changed'
  if (!m || m.$type === 'chat.bsky.convo.defs#deletedMessageView') return m ? 'Message deleted' : 'No messages yet'
  return m.text || (m.embed ? 'Shared a post' : '')
}

/*
 * `inColumn`: shown as a column of the deck, which has its own title.
 * `open`: how a chat opens there (in the column itself) rather than at an address.
 */
export function Messages(props: {inColumn?: boolean; open?: (convoId: string) => void}) {
  const {bridge} = useApp()
  const navigate = useNavigate()
  const go = (id: string) => (props.open ? props.open(id) : navigate(`/messages/${encodeURIComponent(id)}`))
  const me = bridge.clients.did
  const [tab, setTab] = createSignal<'accepted' | 'request'>('accepted')
  const [convos, {refetch}] = createResource(() => (bridge.chatAllowed ? tab() : undefined), (t) => listConvos(bridge, t))
  const [newChat, setNewChat] = createSignal(false)
  /* New group chat: its name and the people picked so far. */
  const [groupMode, setGroupMode] = createSignal(false)
  const [groupName, setGroupName] = createSignal('')
  const [picked, setPicked] = createSignal<ProfileBasic[]>([])
  const [creating, setCreating] = createSignal(false)
  const makeGroup = async () => {
    if (!groupName().trim() || !picked().length || creating()) return
    setCreating(true)
    try {
      const c = await createGroup(bridge, groupName().trim(), picked().map((p) => p.did))
      setNewChat(false)
      go(c.id)
    } catch (e) {
      showMessage(`Couldn’t make the group: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setCreating(false)
    }
  }
  const [q, setQ] = createSignal('')
  const [results] = createResource(
    () => q().trim() || undefined,
    async (term) =>
      ((await bridge.clients.appviewClient.call(app.bsky.actor.searchActorsTypeahead, {q: term, limit: 8} as never)) as unknown as {actors: ProfileBasic[]}).actors.filter(
        (a) => a.did !== me,
      ),
  )
  onMount(() => {
    setScreenTitle('Chats')
  })
  const timer = setInterval(() => document.visibilityState === 'visible' && void refetch(), 30_000)
  onCleanup(() => clearInterval(timer))
  const start = async (p: ProfileBasic) => {
    try {
      const c = await convoWith(bridge, p.did)
      setNewChat(false)
      go(c.id)
    } catch (e) {
      showMessage(e instanceof Error && /not allowed|disabled/i.test(e.message) ? `${displayName(p)} isn’t taking messages from you.` : `Couldn’t start a chat: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const list = () => (convos.error ? [] : (convos()?.convos ?? []))
  return (
    <section aria-labelledby="chats-title">
      <div class="screen-head">
        <h1 id="chats-title" classList={{sr: !!props.inColumn}}>
          Chats
        </h1>
        <span class="profile-actions">
          <A href="/messages/settings" class="btn">
            Settings
          </A>
          <button type="button" class="btn primary" onClick={() => setNewChat(true)}>
            New chat
          </button>
        </span>
      </div>
      <div class="feed-tabs" role="tablist" aria-label="Chats">
        <button type="button" role="tab" class="feed-tab" classList={{active: tab() === 'accepted'}} aria-selected={tab() === 'accepted'} onClick={() => setTab('accepted')}>
          Chats
        </button>
        <button type="button" role="tab" class="feed-tab" classList={{active: tab() === 'request'}} aria-selected={tab() === 'request'} onClick={() => setTab('request')}>
          Requests
        </button>
      </div>
      <Show when={!convos.loading || convos()} fallback={<p class="muted pad">Loading…</p>}>
        <Show when={!bridge.chatAllowed}>
          {/* Signed in before Horizon asked for chat's permission: one more sign-in grants it. */}
          <div class="notice chat-reauth" role="status">
            <span>Chats need one more permission from your account. Sign in again to allow them; you’ll come straight back.</span>
            <button type="button" class="btn primary" onClick={() => void signIn(bridge.clients.handle).catch((e) => showMessage(e instanceof Error ? e.message : String(e)))}>
              Sign in again
            </button>
          </div>
        </Show>
        <Show when={bridge.chatAllowed && list().length} fallback={<Show when={bridge.chatAllowed}><p class="muted pad">{convos.error ? 'Chat isn’t available right now.' : tab() === 'request' ? 'No chat requests.' : 'Nothing here yet. Start a chat!'}</p></Show>}>
          <ul class="people" aria-label={tab() === 'request' ? 'Chat requests' : 'Conversations'}>
            <For each={list()}>
              {(c) => {
                const other = () => c.members.find((m) => m.did !== me) ?? c.members[0]
                return (
                  <li class="person" classList={{unread: c.unreadCount > 0}}>
                    <A href={`/messages/${encodeURIComponent(c.id)}`} class="person-link">
                      <Show when={other()}>{(o) => <Avatar profile={o()} size={44} />}</Show>
                      <span class="person-names">
                        <b>
                          {convoTitle(c, me)}
                          <Show when={c.muted}>
                            <span class="muted"> · muted</span>
                          </Show>
                        </b>
                        <span class="person-bio">{lastText(c)}</span>
                      </span>
                      <Show when={c.unreadCount > 0}>
                        <span class="badge">{c.unreadCount}</span>
                        <span class="sr"> unread</span>
                      </Show>
                    </A>
                  </li>
                )
              }}
            </For>
          </ul>
        </Show>
      </Show>
      <Dialog open={newChat()} onClose={() => setNewChat(false)} title={groupMode() ? 'New group chat' : 'New chat'}>
        <label class="check">
          <input type="checkbox" checked={groupMode()} onChange={(e) => setGroupMode(e.currentTarget.checked)} />
          <span>Make a group chat</span>
        </label>
        <Show when={groupMode()}>
          <label for="group-name" class="field-label">
            Group name
          </label>
          <input id="group-name" class="input" maxLength={50} value={groupName()} onInput={(e) => setGroupName(e.currentTarget.value)} />
          <Show when={picked().length}>
            <ul class="member-list" aria-label="People in the group">
              <For each={picked()}>
                {(p) => (
                  <li class="member">
                    <Avatar profile={p} size={24} />
                    <span class="member-name">{displayName(p)}</span>
                    <button type="button" class="btn" onClick={() => setPicked((all) => all.filter((x) => x.did !== p.did))}>
                      Remove<span class="sr"> {displayName(p)}</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
        <label for="chat-search" class="field-label">
          Search for someone
        </label>
        <input id="chat-search" class="input" type="search" autocomplete="off" value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        <ul class="member-list" aria-live="polite">
          <For each={results.error ? [] : (results() ?? [])}>
            {(p) => (
              <li class="member">
                <Avatar profile={p} size={28} />
                <span class="member-name">
                  {displayName(p)} <span class="muted">@{p.handle}</span>
                </span>
                <Show
                  when={groupMode()}
                  fallback={
                    <button type="button" class="btn" onClick={() => void start(p)}>
                      Chat<span class="sr"> with {displayName(p)}</span>
                    </button>
                  }
                >
                  <button
                    type="button"
                    class="btn"
                    disabled={picked().some((x) => x.did === p.did)}
                    onClick={() => setPicked((all) => [...all, p])}
                  >
                    {picked().some((x) => x.did === p.did) ? 'Added' : 'Add'}
                    <span class="sr"> {displayName(p)}</span>
                  </button>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={groupMode()}>
          <div class="dialog-actions">
            <button type="button" class="btn primary" disabled={!groupName().trim() || !picked().length || creating()} onClick={() => void makeGroup()}>
              {creating() ? 'Making…' : 'Make group'}
            </button>
          </div>
        </Show>
      </Dialog>
    </section>
  )
}

/** A group chat's name and members, as the shared group settings: rename, add, remove. */
function GroupDialog(props: {convoId: string; name: string; onClose: () => void; onRenamed: (name: string) => void}) {
  const {bridge} = useApp()
  const me = bridge.clients.did
  const [name, setName] = createSignal(props.name)
  const [members, {refetch}] = createResource(() => getMembers(bridge, props.convoId))
  const [q, setQ] = createSignal('')
  const [results] = createResource(
    () => q().trim() || undefined,
    async (term) =>
      ((await bridge.clients.appviewClient.call(app.bsky.actor.searchActorsTypeahead, {q: term, limit: 8} as never)) as unknown as {actors: ProfileBasic[]}).actors.filter(
        (a) => a.did !== me && !(members() ?? []).some((m) => m.did === a.did),
      ),
  )
  const fail = (what: string) => (e: unknown) => showMessage(`Couldn’t ${what}: ${e instanceof Error ? e.message : String(e)}`)
  return (
    <Dialog open onClose={props.onClose} title="Group chat">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const n = name().trim()
          if (!n || n === props.name) return
          void editGroup(bridge, props.convoId, n).then(() => props.onRenamed(n), fail('rename the group'))
        }}
      >
        <label for="group-rename" class="field-label">
          Group name
        </label>
        <span class="row-actions">
          <input id="group-rename" class="input" maxLength={50} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
          <button type="submit" class="btn" disabled={!name().trim() || name().trim() === props.name}>
            Rename
          </button>
        </span>
      </form>
      <h3 class="field-label">Members</h3>
      <Show when={!members.loading} fallback={<p class="muted">Loading…</p>}>
        <ul class="member-list" aria-label="Members">
          <For each={members.error ? [] : (members() ?? [])}>
            {(m) => (
              <li class="member">
                <Avatar profile={m} size={24} />
                <span class="member-name">
                  {displayName(m)} <span class="muted">@{m.handle}</span>
                </span>
                <Show when={m.did !== me}>
                  <button type="button" class="btn" onClick={() => void removeMembers(bridge, props.convoId, [m.did]).then(() => void refetch(), fail('remove them'))}>
                    Remove<span class="sr"> {displayName(m)}</span>
                  </button>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <label for="group-add" class="field-label">
        Add people
      </label>
      <input id="group-add" class="input" type="search" autocomplete="off" value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
      <ul class="member-list" aria-live="polite">
        <For each={results.error ? [] : (results() ?? [])}>
          {(p) => (
            <li class="member">
              <Avatar profile={p} size={24} />
              <span class="member-name">{displayName(p)}</span>
              <button type="button" class="btn" onClick={() => void addMembers(bridge, props.convoId, [p.did]).then(() => (setQ(''), void refetch()), fail('add them'))}>
                Add<span class="sr"> {displayName(p)}</span>
              </button>
            </li>
          )}
        </For>
      </ul>
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={props.onClose}>
          Done
        </button>
      </div>
    </Dialog>
  )
}

/** `convoId`: the chat to show, when it's in a column; `onLeave`: where leaving takes you there. */
export function Conversation(props: {convoId?: string; onLeave?: () => void}) {
  const params = useParams<{convoId: string}>()
  const {bridge} = useApp()
  const navigate = useNavigate()
  const leave = () => (props.onLeave ? props.onLeave() : navigate('/messages'))
  const me = bridge.clients.did
  const convoId = () => props.convoId ?? decodeURIComponent(params.convoId)
  const [convo, {refetch: refetchConvo, mutate: setConvo}] = createResource(convoId, (id) => getConvo(bridge, id))
  const [messages, setMessages] = createSignal<Message[]>([])
  const [older, setOlder] = createSignal<string>()
  const [loadError, setLoadError] = createSignal<string>()
  const [text, setText] = createSignal('')
  const [sending, setSending] = createSignal(false)
  let list: HTMLOListElement | undefined
  /* A post shared from its Share menu (Send via chat), attached until sent or removed. */
  /* In a column the address belongs to the page, so a shared post only comes with an address-opened chat. */
  const [search, setSearch] = props.convoId ? [{embed: undefined as string | undefined}, (_: {embed?: string}) => {}] as const : useSearchParams<{embed?: string}>()
  const [shared] = createResource(
    () => search.embed,
    async (uri) => {
      const r = (await bridge.clients.appviewClient.call(app.bsky.feed.getPosts, {uris: [uri as never]})) as unknown as {posts: PostView[]}
      return r.posts[0] ?? null
    },
  )
  /* Only while the link still names it: a resource keeps its last value once its source goes. */
  const sharedPost = () => (!search.embed || shared.error ? undefined : (shared() ?? undefined))
  const sharedView = (p: PostView) =>
    ({
      $type: 'app.bsky.embed.record#view',
      record: {$type: 'app.bsky.embed.record#viewRecord', uri: p.uri, cid: p.cid, author: p.author, value: p.record, indexedAt: p.indexedAt, embeds: p.embed ? [p.embed] : []},
    }) as unknown as EmbedView

  const merge = (incoming: Message[]) => {
    const byId = new Map(messages().map((m) => [m.id, m]))
    for (const m of incoming) byId.set(m.id, m)
    setMessages([...byId.values()].sort((a, b) => a.sentAt.localeCompare(b.sentAt)))
  }
  const loadLatest = async (first = false) => {
    try {
      const r = await getMessages(bridge, convoId())
      merge(r.messages)
      if (first) setOlder(r.cursor)
      setLoadError(undefined)
      const newest = r.messages[0]
      if (newest) void markRead(bridge, convoId(), newest.id).then(() => refreshChatUnread(bridge))
      if (first) requestAnimationFrame(() => list?.lastElementChild?.scrollIntoView({block: 'end'}))
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e))
    }
  }
  const loadOlder = async () => {
    const c = older()
    if (!c) return
    const r = await getMessages(bridge, convoId(), c)
    merge(r.messages)
    setOlder(r.cursor)
  }
  onMount(() => void loadLatest(true))
  /* Kept current while open. */
  const poll = setInterval(() => document.visibilityState === 'visible' && void loadLatest(), 4_000)
  onCleanup(() => clearInterval(poll))

  const title = () => (convo() ? convoTitle(convo()!, me) : 'Chat')
  const other = createMemo(() => convo()?.members.find((m) => m.did !== me))
  const isRequest = () => convo()?.status === 'request'

  const send = async (e: Event) => {
    e.preventDefault()
    const body = text().trim()
    const post = sharedPost()
    if ((!body && !post) || sending()) return
    setSending(true)
    try {
      const sent = await sendMessage(bridge, convoId(), body, post ? {$type: 'app.bsky.embed.record', record: {uri: post.uri, cid: post.cid}} : undefined)
      setText('')
      if (post) setSearch({embed: undefined})
      merge([sent])
      requestAnimationFrame(() => list?.lastElementChild?.scrollIntoView({block: 'end'}))
    } catch (err) {
      showMessage(`Couldn’t send: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSending(false)
    }
  }
  const toggleReaction = async (m: Message, value: string) => {
    const mine = !!m.reactions?.some((r) => r.value === value && r.sender.did === me)
    const next = mine
      ? (m.reactions ?? []).filter((r) => !(r.value === value && r.sender.did === me))
      : [...(m.reactions ?? []), {value, sender: {did: me}, createdAt: new Date().toISOString()}]
    merge([{...m, reactions: next}])
    try {
      await react(bridge, convoId(), m.id, value, !mine)
    } catch (err) {
      merge([m])
      showMessage(`Couldn’t react: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  const grouped = (m: Message) => {
    const out = new Map<string, {count: number; mine: boolean}>()
    for (const r of m.reactions ?? []) {
      const g = out.get(r.value) ?? {count: 0, mine: false}
      g.count++
      if (r.sender.did === me) g.mine = true
      out.set(r.value, g)
    }
    return [...out.entries()]
  }
  const sender = (did: string) => convo()?.members.find((m) => m.did === did)
  const nameOf = (did: string) => (did === me ? 'You' : sender(did) ? displayName(sender(did)!) : 'Someone')
  const [groupOpen, setGroupOpen] = createSignal(false)

  return (
    <section class="conversation" aria-labelledby="convo-title">
      <div class="screen-head">
        <span class="member">
          <Show when={other()}>{(o) => <Avatar profile={o()} size={32} />}</Show>
          <h1 id="convo-title">
            <Show when={other()} fallback={title()}>
              {(o) => <A href={profilePath(o().handle)}>{title()}</A>}
            </Show>
          </h1>
        </span>
        <Show when={convo()}>
          {(c) => (
            <Menu
              label="Conversation options"
              items={[
                {label: 'Group members and name', hidden: !isGroup(c()), onSelect: () => setGroupOpen(true)},
                {
                  label: c().muted ? 'Unmute conversation' : 'Mute conversation',
                  onSelect: () =>
                    void muteConvo(bridge, c().id, !c().muted).then(
                      () => setConvo({...c(), muted: !c().muted}),
                      () => showMessage('Couldn’t change the mute.'),
                    ),
                },
                {
                  label: 'Leave conversation',
                  danger: true,
                  onSelect: () => {
                    if (!confirm('Leave this conversation? Your messages will be deleted for you, but not for the other participant.')) return
                    void leaveConvo(bridge, c().id).then(
                      () => leave(),
                      () => showMessage('Couldn’t leave the conversation.'),
                    )
                  },
                },
              ]}
            />
          )}
        </Show>
      </div>
      <Show when={older()}>
        <div class="feed-end">
          <button type="button" class="btn" onClick={() => void loadOlder()}>
            Load older messages
          </button>
        </div>
      </Show>
      <Show when={loadError()}>
        <p class="setting-error" role="alert">
          Couldn’t load messages: {loadError()}
        </p>
      </Show>
      <ol ref={list} class="messages" aria-label={`Messages with ${title()}`} aria-live="polite">
        <For each={messages()}>
          {(m) => (
            <Show
              when={m.$type !== 'chat.bsky.convo.defs#systemMessageView'}
              fallback={
                <li class="message system">
                  <p class="muted">{systemText((m as unknown as {data: SystemData}).data, nameOf)}</p>
                </li>
              }
            >
            <Show
              when={m.$type !== 'chat.bsky.convo.defs#deletedMessageView'}
              fallback={
                <li class="message" classList={{mine: m.sender.did === me}}>
                  <p class="muted">Message deleted</p>
                </li>
              }
            >
              <li class="message" classList={{mine: m.sender.did === me}}>
                <Show when={m.sender.did !== me && (convo()?.members.length ?? 0) > 2}>
                  <span class="message-sender">{sender(m.sender.did) ? displayName(sender(m.sender.did)!) : 'Someone'}</span>
                </Show>
                <div class="bubble">
                  <Show when={m.text}>
                    <RichText text={m.text} facets={m.facets} class="message-text" />
                  </Show>
                  <Show when={m.embed}>{(e) => <Embed embed={e() as unknown as EmbedView} blurMedia={false} />}</Show>
                </div>
                <div class="message-meta">
                  <time datetime={m.sentAt} title={fullDate(m.sentAt)}>
                    {ago(m.sentAt, now())}
                  </time>
                  <For each={grouped(m)}>
                    {([value, g]) => (
                      <button type="button" class="reaction" aria-pressed={g.mine} onClick={() => void toggleReaction(m, value)}>
                        {value} {g.count}
                        <span class="sr">{g.mine ? ', remove your reaction' : ', add this reaction'}</span>
                      </button>
                    )}
                  </For>
                  <Menu
                    label="Message options"
                    class="message-menu"
                    items={[
                      ...QUICK_REACTIONS.map((v) => ({label: `React ${v}`, onSelect: () => void toggleReaction(m, v)})),
                      'divider' as const,
                      {label: 'Copy message text', hidden: !m.text, onSelect: () => void navigator.clipboard?.writeText(m.text).then(() => showMessage('Copied to clipboard'))},
                      {
                        label: 'Delete for me',
                        danger: true,
                        onSelect: () =>
                          void deleteForMe(bridge, convoId(), m.id).then(
                            () => setMessages((all) => all.filter((x) => x.id !== m.id)),
                            () => showMessage('Couldn’t delete the message.'),
                          ),
                      },
                    ]}
                  />
                </div>
              </li>
            </Show>
            </Show>
          )}
        </For>
      </ol>
      <Show when={groupOpen() && convo()}>
        {(c) => (
          <GroupDialog
            convoId={c().id}
            name={c().kind?.name ?? ''}
            onClose={() => setGroupOpen(false)}
            onRenamed={(name) => {
              setConvo({...c(), kind: {...(c().kind ?? {$type: 'chat.bsky.convo.defs#groupConvo'}), name}})
              showMessage('Group renamed')
            }}
          />
        )}
      </Show>
      <Show
        when={!isRequest()}
        fallback={
          <div class="chat-request pad">
            <p>This is a chat request. Accept it to reply.</p>
            <div class="form-actions">
              <button
                type="button"
                class="btn primary"
                onClick={() =>
                  void acceptConvo(bridge, convoId()).then(
                    () => void refetchConvo(),
                    () => showMessage('Couldn’t accept the request.'),
                  )
                }
              >
                Accept
              </button>
              <button type="button" class="btn" onClick={() => void leaveConvo(bridge, convoId()).then(leave)}>
                Reject
              </button>
            </div>
          </div>
        }
      >
        <Show when={sharedPost()}>
          {(p) => (
            <div class="message-shared" role="group" aria-label="Post to send">
              <Embed embed={sharedView(p())} blurMedia={false} />
              <button type="button" class="btn" onClick={() => setSearch({embed: undefined})}>
                Remove post
              </button>
            </div>
          )}
        </Show>
        <form class="message-form" onSubmit={send}>
          <label for="message-text" class="sr">
            Write a message
          </label>
          <textarea
            id="message-text"
            rows={2}
            maxLength={10000}
            placeholder="Write a message"
            value={text()}
            onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={(e) => {
              /* Enter sends and Shift+Enter starts a new line, as the shared web chat. */
              if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <button type="submit" class="btn primary" disabled={(!text().trim() && !sharedPost()) || sending()}>
            Send
          </button>
        </form>
      </Show>
    </section>
  )
}
