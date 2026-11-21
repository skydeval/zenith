/*
 * The line a group chat's system message shows ("Ana added Bo"), from its
 * data and a way to name a DID.
 */
type Ref = {did: string} | undefined
export type SystemData = {$type: string; member?: Ref; addedBy?: Ref; removedBy?: Ref; approvedBy?: Ref; newName?: string; oldName?: string}

const P = 'chat.bsky.convo.defs#systemMessageData'

export function systemText(data: SystemData, nameOf: (did: string) => string): string {
  const n = (r: Ref) => (r ? nameOf(r.did) : 'Someone')
  switch (data.$type) {
    case `${P}AddMember`:
      return data.addedBy ? `${n(data.addedBy)} added ${n(data.member)}` : `${n(data.member)} was added`
    case `${P}RemoveMember`:
      return data.removedBy ? `${n(data.removedBy)} removed ${n(data.member)}` : `${n(data.member)} was removed`
    case `${P}MemberJoin`:
      return `${n(data.member)} joined`
    case `${P}MemberLeave`:
      return `${n(data.member)} left`
    case `${P}EditGroup`:
      return data.newName ? `The group was renamed to “${data.newName}”` : 'The group was edited'
    case `${P}LockConvo`:
    case `${P}LockConvoPermanently`:
      return 'The chat was locked'
    case `${P}UnlockConvo`:
      return 'The chat was unlocked'
    case `${P}CreateJoinLink`:
    case `${P}EnableJoinLink`:
      return 'A join link was turned on'
    case `${P}DisableJoinLink`:
      return 'The join link was turned off'
    case `${P}EditJoinLink`:
      return 'The join link was changed'
    default:
      return 'The chat changed'
  }
}
