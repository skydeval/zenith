import {Route, Router} from '@solidjs/router'
import {createResource, Match, onCleanup, Switch} from 'solid-js'
import {render} from 'solid-js/web'

import {makeApi} from './api'
import {initSession, signOut, type OAuthSession} from './auth'
import {startBridge} from './horizon/bridge'
import {FeedScreen} from './screens/FeedScreen'
import {Feeds} from './screens/Feeds'
import {Home} from './screens/Home'
import {KryphocronThread} from './screens/KryphocronThread'
import {Notifications} from './screens/Notifications'
import {Profile} from './screens/Profile'
import {Shell} from './screens/Shell'
import {SignIn} from './screens/SignIn'
import {Thread} from './screens/Thread'
import {ApiContext} from './state/api-context'
import './styles.css'

function NotFound() {
  return <p class="muted pad">This page doesn't exist.</p>
}

async function boot() {
  const session = await initSession()
  if (!session) return undefined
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
        <Route path="/notifications" component={Notifications} />
        <Route path="/feed/:did/:rkey" component={() => <FeedScreen kind="feed" />} />
        <Route path="/list/:did/:rkey" component={() => <FeedScreen kind="list" />} />
        <Route path="/profile/:actor" component={Profile} />
        <Route path="/profile/:actor/post/:rkey" component={Thread} />
        <Route path="/profile/:actor/ppost/:rkey" component={KryphocronThread} />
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
