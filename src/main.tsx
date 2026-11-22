import {Route, Router} from '@solidjs/router'
import {createResource, lazy, Match, onCleanup, Switch} from 'solid-js'
import {render} from 'solid-js/web'

import {makeApi} from './api'
import {initSession, signOut, type OAuthSession} from './auth'
import {startBridge} from './horizon/bridge'
import {FeedScreen} from './screens/FeedScreen'
import {Feeds} from './screens/Feeds'
import {Home} from './screens/Home'
import {Profile} from './screens/Profile'

/*
 * Screens away from the feeds load as their own chunks. Each starts loading
 * when its route is first matched; the feeds, threads and profiles are in the
 * first chunk so the first paint never waits.
 */
const KryphocronThread = lazy(() => import('./screens/KryphocronThread').then((m) => ({default: m.KryphocronThread})))
const Notifications = lazy(() => import('./screens/Notifications').then((m) => ({default: m.Notifications})))
const People = lazy(() => import('./screens/People').then((m) => ({default: m.People})))
const Saved = lazy(() => import('./screens/Saved').then((m) => ({default: m.Saved})))
const Search = lazy(() => import('./screens/Search').then((m) => ({default: m.Search})))
const Settings = lazy(() => import('./screens/Settings').then((m) => ({default: m.Settings})))
const AppearanceSettings = lazy(() => import('./screens/settings/Appearance').then((m) => ({default: m.AppearanceSettings})))
const AccessibilitySettings = lazy(() => import('./screens/settings/Accessibility').then((m) => ({default: m.AccessibilitySettings})))
const LanguageSettings = lazy(() => import('./screens/settings/Languages').then((m) => ({default: m.LanguageSettings})))
const contentMedia = () => import('./screens/settings/ContentMedia')
const ContentAndMediaSettings = lazy(() => contentMedia().then((m) => ({default: m.ContentAndMediaSettings})))
const ThreadPreferences = lazy(() => contentMedia().then((m) => ({default: m.ThreadPreferences})))
const FollowingFeedPreferences = lazy(() => contentMedia().then((m) => ({default: m.FollowingFeedPreferences})))
const ExternalMediaPreferences = lazy(() => contentMedia().then((m) => ({default: m.ExternalMediaPreferences})))
const moderationPages = () => import('./screens/settings/Moderation')
const ModerationSettings = lazy(() => moderationPages().then((m) => ({default: m.ModerationSettings})))
const VerificationSettings = lazy(() => moderationPages().then((m) => ({default: m.VerificationSettings})))
const moderationPeople = () => import('./screens/settings/ModerationPeople')
const MutedWordsSettings = lazy(() => moderationPeople().then((m) => ({default: m.MutedWordsSettings})))
const MutedAccounts = lazy(() => moderationPeople().then((m) => ({default: m.MutedAccounts})))
const BlockedAccounts = lazy(() => moderationPeople().then((m) => ({default: m.BlockedAccounts})))
const InteractionSettings = lazy(() => import('./screens/settings/Interaction').then((m) => ({default: m.InteractionSettings})))
const AccountSettings = lazy(() => import('./screens/settings/Account').then((m) => ({default: m.AccountSettings})))
const privacyPages = () => import('./screens/settings/Privacy')
const PrivacySettings = lazy(() => privacyPages().then((m) => ({default: m.PrivacySettings})))
const AppPasswordsSettings = lazy(() => privacyPages().then((m) => ({default: m.AppPasswordsSettings})))
const NotificationSettings = lazy(() => import('./screens/settings/Notifications').then((m) => ({default: m.NotificationSettings})))
const aboutPages = () => import('./screens/settings/About')
const AboutSettings = lazy(() => aboutPages().then((m) => ({default: m.AboutSettings})))
const PrivacyPolicy = lazy(() => aboutPages().then((m) => ({default: m.PrivacyPolicy})))
const TermsOfService = lazy(() => aboutPages().then((m) => ({default: m.TermsOfService})))
const Support = lazy(() => aboutPages().then((m) => ({default: m.Support})))
const AppViewSettings = lazy(() => aboutPages().then((m) => ({default: m.AppViewSettings})))
const ChatSettings = lazy(() => import('./screens/settings/Chat').then((m) => ({default: m.ChatSettings})))
const AudiencesSettings = lazy(() => import('./screens/settings/Audiences').then((m) => ({default: m.AudiencesSettings})))
const Topic = lazy(() => import('./screens/Topic').then((m) => ({default: m.Topic})))
const StarterPack = lazy(() => import('./screens/StarterPack').then((m) => ({default: m.StarterPack})))
const ActivityFromSettings = lazy(() => import('./screens/settings/ActivityFrom').then((m) => ({default: m.ActivityFromSettings})))
const UnsentSettings = lazy(() => import('./screens/settings/Unsent').then((m) => ({default: m.UnsentSettings})))
const Quotes = lazy(() => import('./screens/Quotes').then((m) => ({default: m.Quotes})))
const Hashtag = lazy(() => import('./screens/Hashtag').then((m) => ({default: m.Hashtag})))
const listPages = () => import('./screens/Lists')
const ListScreen = lazy(() => listPages().then((m) => ({default: m.ListScreen})))
const MyLists = lazy(() => listPages().then((m) => ({default: m.MyLists})))
const chatPages = () => import('./screens/Messages')
const Messages = lazy(() => chatPages().then((m) => ({default: m.Messages})))
const Conversation = lazy(() => chatPages().then((m) => ({default: m.Conversation})))
const SavedFeedsSettings = lazy(() => import('./screens/settings/SavedFeeds').then((m) => ({default: m.SavedFeedsSettings})))
const InterestsSettings = lazy(() => contentMedia().then((m) => ({default: m.InterestsSettings})))
import {Shell} from './screens/Shell'
import {SignIn} from './screens/SignIn'
import {Thread} from './screens/Thread'
import {ApiContext} from './state/api-context'
import {loadSettings} from './state/settings'
import './styles.css'

function NotFound() {
  return <p class="muted pad">This page doesn't exist.</p>
}

async function boot() {
  const session = await initSession()
  if (!session) return undefined
  /* Zenith's own settings for this account, before anything renders. */
  loadSettings(session.did)
  const bridge = await startBridge(session)
  return {session, bridge}
}

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

function SignedIn(props: {session: OAuthSession; bridge: Awaited<ReturnType<typeof startBridge>>}) {
  onCleanup(() => props.bridge.dispose())
  return (
    <ApiContext.Provider
      value={{
        api: makeApi(props.bridge),
        session: props.session,
        bridge: props.bridge,
        signOut: async () => {
          props.bridge.dispose()
          await signOut(props.session)
          location.replace('/')
        },
      }}
    >
      <Router root={Shell}>
        <Route path="/" component={Home} />
        <Route path="/feeds" component={Feeds} />
        <Route path="/intent/compose" component={Home} />
        <Route path="/hashtag/:tag" component={Hashtag} />
        <Route path="/topic/:topic" component={Topic} />
        <Route path="/notifications" component={() => <Notifications />} />
        <Route path="/search" component={() => <Search />} />
        <Route path="/saved" component={() => <Saved />} />
        <Route path="/settings" component={Settings} />
        <Route path="/settings/appearance" component={AppearanceSettings} />
        <Route path="/settings/account" component={AccountSettings} />
        <Route path="/settings/about" component={AboutSettings} />
        <Route path="/settings/appviews" component={AppViewSettings} />
        <Route path="/about/support" component={Support} />
        <Route path="/about/support/privacy-policy" component={PrivacyPolicy} />
        <Route path="/about/support/tos" component={TermsOfService} />
        <Route path="/settings/notifications/activity" component={ActivityFromSettings} />
        <Route path="/settings/notifications" component={NotificationSettings} />
        <Route path="/messages/settings" component={ChatSettings} />
        <Route path="/messages" component={() => <Messages />} />
        <Route path="/messages/:convoId" component={() => <Conversation />} />
        <Route path="/settings/privacy-and-security" component={PrivacySettings} />
        <Route path="/settings/app-passwords" component={AppPasswordsSettings} />
        <Route path="/settings/accessibility" component={AccessibilitySettings} />
        <Route path="/settings/language" component={LanguageSettings} />
        <Route path="/settings/content-and-media" component={ContentAndMediaSettings} />
        <Route path="/settings/threads" component={ThreadPreferences} />
        <Route path="/settings/following-feed" component={FollowingFeedPreferences} />
        <Route path="/settings/external-embeds" component={ExternalMediaPreferences} />
        <Route path="/settings/interests" component={InterestsSettings} />
        <Route path="/settings/saved-feeds" component={SavedFeedsSettings} />
        <Route path="/moderation" component={ModerationSettings} />
        <Route path="/moderation/verification-settings" component={VerificationSettings} />
        <Route path="/moderation/muted-words" component={MutedWordsSettings} />
        <Route path="/moderation/interaction-settings" component={InteractionSettings} />
        <Route path="/settings/audiences" component={AudiencesSettings} />
        <Route path="/settings/unsent" component={UnsentSettings} />
        <Route path="/moderation/muted-accounts" component={MutedAccounts} />
        <Route path="/moderation/blocked-accounts" component={BlockedAccounts} />
        <Route path="/profile/:actor/followers" component={() => <People kind="followers" />} />
        <Route path="/profile/:actor/follows" component={() => <People kind="follows" />} />
        <Route path="/profile/:actor/known-followers" component={() => <People kind="known-followers" />} />
        <Route path="/profile/:actor/post/:rkey/liked-by" component={() => <People kind="liked-by" />} />
        <Route path="/profile/:actor/post/:rkey/reposted-by" component={() => <People kind="reposted-by" />} />
        <Route path="/profile/:actor/post/:rkey/quotes" component={() => <Quotes />} />
        <Route path="/feed/:did/:rkey/liked-by" component={() => <People kind="feed-liked-by" />} />
        <Route path="/feed/:did/:rkey" component={() => <FeedScreen kind="feed" />} />
        <Route path="/list/:did/:rkey" component={ListScreen} />
        <Route path="/lists" component={() => <MyLists kind="all" />} />
        <Route path="/starter-pack/:name/:rkey" component={StarterPack} />
        <Route path="/start/:name/:rkey" component={StarterPack} />
        <Route path="/moderation/modlists" component={() => <MyLists kind="mod" />} />
        <Route path="/profile/:actor" component={() => <Profile />} />
        <Route path="/profile/:actor/post/:rkey" component={() => <Thread />} />
        <Route path="/profile/:actor/ppost/:rkey/liked-by" component={() => <People kind="liked-by" kryphocron />} />
        <Route path="/profile/:actor/ppost/:rkey/reposted-by" component={() => <People kind="reposted-by" kryphocron />} />
        <Route path="/profile/:actor/ppost/:rkey/quotes" component={() => <Quotes kryphocron />} />
        <Route path="/profile/:actor/ppost/:rkey" component={() => <KryphocronThread />} />
        <Route path="*" component={NotFound} />
      </Router>
    </ApiContext.Provider>
  )
}

function App() {
  const [booted] = createResource(boot)

  return (
    <Switch fallback={<SignIn />}>
      <Match when={booted.loading}>
        <p class="muted pad boot" role="status">
          Loading…
        </p>
      </Match>
      <Match when={booted.error}>
        <SignIn error={`Sign-in didn't finish: ${errorText(booted.error)}`} />
      </Match>
      <Match when={booted()}>{(b) => <SignedIn session={b().session} bridge={b().bridge} />}</Match>
    </Switch>
  )
}

render(() => <App />, document.getElementById('app')!)
