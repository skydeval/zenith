import {Group, SettingsPage} from '../../components/settings'
import {UnsentList} from '../../components/Unsent'
import {useApp} from '../../state/api-context'

/* Unsent kryphocron posts, as the Unsent section of the shared kryphocron posts dialog. */
export function UnsentSettings() {
  const {bridge} = useApp()
  return (
    <SettingsPage title="Unsent" back={{href: '/moderation/interaction-settings', label: 'Interaction settings'}}>
      <Group title="Unsent posts">
        <UnsentList did={bridge.clients.did} showEmpty />
      </Group>
    </SettingsPage>
  )
}
