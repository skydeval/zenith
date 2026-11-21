import {Route, Router} from '@solidjs/router'
import {createResource, Match, Switch} from 'solid-js'
import {render} from 'solid-js/web'

import {makeApi} from './api'
import {initSession, signOut} from './auth'
import {FeedScreen} from './screens/FeedScreen'
import {Feeds} from './screens/Feeds'
import {Home} from './screens/Home'
import {Profile} from './screens/Profile'
import {Shell} from './screens/Shell'
import {SignIn} from './screens/SignIn'
import {Thread} from './screens/Thread'
import {ApiContext} from './state/api-context'
import './styles.css'

function NotFound() {
  return <p class="muted pad">This page doesn't exist.</p>
}

function App() {
  const [session] = createResource(initSession)

  return (
    <Switch fallback={<SignIn />}>
      <Match when={session.loading}>
        <p class="muted pad boot" role="status">
          Loading…
        </p>
      </Match>
      <Match when={session.error}>
        <SignIn error={`Sign-in didn't finish: ${session.error instanceof Error ? session.error.message : String(session.error)}`} />
      </Match>
      <Match when={session()}>
        {(s) => (
          <ApiContext.Provider
            value={{
              api: makeApi(s()),
              session: s(),
              signOut: async () => {
                await signOut(s())
                location.replace('/')
              },
            }}
          >
            <Router root={Shell}>
              <Route path="/" component={Home} />
              <Route path="/feeds" component={Feeds} />
              <Route path="/feed/:did/:rkey" component={() => <FeedScreen kind="feed" />} />
              <Route path="/list/:did/:rkey" component={() => <FeedScreen kind="list" />} />
              <Route path="/profile/:actor" component={Profile} />
              <Route path="/profile/:actor/post/:rkey" component={Thread} />
              <Route path="*" component={NotFound} />
            </Router>
          </ApiContext.Provider>
        )}
      </Match>
    </Switch>
  )
}

render(() => <App />, document.getElementById('app')!)
