import {A} from '@solidjs/router'

import {PeopleList} from '../../components/PeopleList'
import {ProfileActions} from '../../components/ProfileActions'
import {Group, SettingsPage} from '../../components/settings'
import {app} from '../../lexicons'
import {useApp} from '../../state/api-context'
import type {ProfileDetailed} from '../../types'

/*
 * "Activity from others": the
 * accounts whose posts or replies notify you, each with what you get and the
 * bell to change it.
 */
function summary(p: ProfileDetailed) {
  const s = (p.viewer as {activitySubscription?: {post?: boolean; reply?: boolean}} | undefined)?.activitySubscription
  if (s?.post && s.reply) return 'Posts, Replies'
  if (s?.post) return 'Posts'
  if (s?.reply) return 'Replies'
  return 'None'
}

export function ActivityFromSettings() {
  const {bridge} = useApp()
  const load = async (cursor?: string) => {
    const r = (await bridge.clients.appviewClient.call(app.bsky.notification.listActivitySubscriptions, {cursor} as never)) as unknown as {
      subscriptions: ProfileDetailed[]
      cursor?: string
    }
    return {items: r.subscriptions, cursor: r.cursor}
  }
  return (
    <SettingsPage title="Activity from others" back={{href: '/settings/notifications', label: 'Notifications'}}>
      <Group title="Activity from others" description="Get notified about posts and replies from accounts you choose.">
        <p class="setting-tip">
          Enable notifications for an account by visiting their profile and pressing the bell icon. If you want to restrict who can receive notifications for your
          account’s activity, you can change this in <A href="/settings/privacy-and-security">
            Settings <span aria-hidden="true">→</span>
            <span class="sr">,</span> Privacy and Security
          </A>.
        </p>
        <PeopleList
          label="Accounts you get notifications for"
          load={load}
          empty="You haven’t turned on notifications for any accounts yet."
          action={(p) => (
            <span class="activity-row-action">
              <span class="muted">{summary(p)}</span>
              <ProfileActions profile={p} bellOnly />
            </span>
          )}
        />
      </Group>
    </SettingsPage>
  )
}
