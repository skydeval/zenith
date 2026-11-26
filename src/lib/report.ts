/*
 * Reporting: the categories and reasons, which moderation services can take a report,
 * and how the report is built. Kept free of the UI so it can be tested.
 */
const NEW = 'tools.ozone.report.defs#'
const OLD = 'com.atproto.moderation.defs#'

export type SubjectType = 'account' | 'post' | 'list' | 'feed' | 'starterPack' | 'convo' | 'convoMessage' | 'status' | 'profileLink'

export type ReportSubject =
  | {type: 'account'; did: string}
  | {type: 'post' | 'list' | 'feed' | 'starterPack'; uri: string; cid: string; nsid: string}

export type ReportOption = {title: string; reason: string; old: string}
export type ReportCategory = {key: string; title: string; description: string; options: ReportOption[]}

const opt = (title: string, reason: string, old: string): ReportOption => ({title, reason: NEW + reason, old: OLD + old})

/** The categories, in order, each reason with the older reason type Ozone maps it to. */
export const REPORT_CATEGORIES: ReportCategory[] = [
  {
    key: 'misleading',
    title: 'Misleading',
    description: 'Spam or other inauthentic behavior or deception',
    options: [
      opt('Spam', 'reasonMisleadingSpam', 'reasonSpam'),
      opt('Scam', 'reasonMisleadingScam', 'reasonMisleading'),
      opt('Fake account or bot', 'reasonMisleadingBot', 'reasonMisleading'),
      opt('Impersonation', 'reasonMisleadingImpersonation', 'reasonMisleading'),
      opt('False information about elections', 'reasonMisleadingElections', 'reasonMisleading'),
      opt('Other misleading content', 'reasonMisleadingOther', 'reasonMisleading'),
    ],
  },
  {
    key: 'sexualAdultContent',
    title: 'Adult content',
    description: 'Unlabeled, abusive, or non-consensual adult content',
    options: [
      opt('Unlabeled adult content', 'reasonSexualUnlabeled', 'reasonSexual'),
      opt('Adult sexual abuse content', 'reasonSexualAbuseContent', 'reasonSexual'),
      opt('Non-consensual intimate imagery', 'reasonSexualNCII', 'reasonSexual'),
      opt('Deepfake adult content', 'reasonSexualDeepfake', 'reasonSexual'),
      opt('Animal sexual abuse', 'reasonSexualAnimal', 'reasonSexual'),
      opt('Other sexual violence content', 'reasonSexualOther', 'reasonSexual'),
    ],
  },
  {
    key: 'harassmentHate',
    title: 'Harassment or hate',
    description: 'Abusive or discriminatory behavior',
    options: [
      opt('Trolling', 'reasonHarassmentTroll', 'reasonRude'),
      opt('Targeted harassment', 'reasonHarassmentTargeted', 'reasonRude'),
      opt('Hate speech', 'reasonHarassmentHateSpeech', 'reasonRude'),
      opt('Doxxing', 'reasonHarassmentDoxxing', 'reasonRude'),
      opt('Other harassing or hateful content', 'reasonHarassmentOther', 'reasonRude'),
    ],
  },
  {
    key: 'violencePhysicalHarm',
    title: 'Violence',
    description: 'Violent or threatening content',
    options: [
      opt('Animal welfare', 'reasonViolenceAnimal', 'reasonViolation'),
      opt('Threats or incitement', 'reasonViolenceThreats', 'reasonViolation'),
      opt('Graphic violent content', 'reasonViolenceGraphicContent', 'reasonViolation'),
      opt('Glorification of violence', 'reasonViolenceGlorification', 'reasonViolation'),
      opt('Extremist content', 'reasonViolenceExtremistContent', 'reasonViolation'),
      opt('Human trafficking', 'reasonViolenceTrafficking', 'reasonViolation'),
      opt('Other violent content', 'reasonViolenceOther', 'reasonViolation'),
    ],
  },
  {
    key: 'childSafety',
    title: 'Child safety',
    description: 'Harming or endangering minors',
    options: [
      opt('Child Sexual Abuse Material (CSAM)', 'reasonChildSafetyCSAM', 'reasonViolation'),
      opt('Grooming or predatory behavior', 'reasonChildSafetyGroom', 'reasonViolation'),
      opt('Privacy violation of a minor', 'reasonChildSafetyPrivacy', 'reasonViolation'),
      opt('Minor harassment or bullying', 'reasonChildSafetyHarassment', 'reasonViolation'),
      opt('Other child safety issue', 'reasonChildSafetyOther', 'reasonViolation'),
    ],
  },
  {
    key: 'selfHarm',
    title: 'Self-harm or dangerous behaviors',
    description: 'Harmful or high-risk activities',
    options: [
      opt('Content promoting or depicting self-harm', 'reasonSelfHarmContent', 'reasonViolation'),
      opt('Eating disorders', 'reasonSelfHarmED', 'reasonViolation'),
      opt('Dangerous challenges or activities', 'reasonSelfHarmStunts', 'reasonViolation'),
      opt('Dangerous substances or drug abuse', 'reasonSelfHarmSubstances', 'reasonViolation'),
      opt('Other dangerous content', 'reasonSelfHarmOther', 'reasonViolation'),
    ],
  },
  {
    key: 'ruleBreaking',
    title: 'Breaking site rules',
    description: 'Banned activities or security violations',
    options: [
      opt('Hacking or system attacks', 'reasonRuleSiteSecurity', 'reasonViolation'),
      opt('Promoting or selling prohibited items or services', 'reasonRuleProhibitedSales', 'reasonViolation'),
      opt('Banned user returning', 'reasonRuleBanEvasion', 'reasonViolation'),
      opt('Other network rule-breaking', 'reasonRuleOther', 'reasonViolation'),
    ],
  },
  {key: 'other', title: 'Other', description: 'An issue not included in these options', options: [opt('Other', 'reasonOther', 'reasonOther')]},
]

/** Reasons only Bluesky's moderation service takes. */
export const BSKY_ONLY_REASONS = new Set([NEW + 'reasonChildSafetyCSAM', NEW + 'reasonChildSafetyGroom', NEW + 'reasonChildSafetyOther', NEW + 'reasonViolenceExtremistContent'])
/** Subjects only Bluesky's moderation service takes. */
export const BSKY_ONLY_SUBJECTS = new Set<SubjectType>(['convoMessage', 'convo', 'status', 'profileLink'])

export type Labeler = {
  creator: {did: string; handle?: string; displayName?: string; avatar?: string; description?: string}
  subjectTypes?: string[]
  subjectCollections?: string[]
  reasonTypes?: string[]
}

export type Rules = {
  bskyDid: string
  /** horizon/report/kryphocron-report: a kryphocron record goes only to labelers that can read it. */
  isKryphocronNsid: (nsid: string | undefined) => boolean
  canReceiveKryphocron: (input: {did: string; collections: string[] | undefined; nsid: string; bskyModerationDid: string}) => boolean
  /** horizon/umbrae/report: an Umbrae post or repost goes only to a member labeler or cairn's primary labeler. */
  isHiddenNsid?: (nsid: string | undefined) => boolean
  canReceiveHidden?: (did: string) => boolean
}

/** The services that can take this report. */
export function supportedLabelers(subject: ReportSubject, labelers: Labeler[], option: ReportOption | undefined, rules: Rules): Labeler[] {
  if (!option) return []
  const nsid = 'nsid' in subject ? subject.nsid : undefined
  const kryphocron = rules.isKryphocronNsid(nsid) ? nsid : undefined
  const hidden = !!rules.isHiddenNsid?.(nsid)
  const bskyOnly = BSKY_ONLY_REASONS.has(option.reason) || BSKY_ONLY_SUBJECTS.has(subject.type)
  return labelers
    .filter((l) => {
      if (l.subjectTypes === undefined) return true
      return l.subjectTypes.includes(subject.type === 'account' ? 'account' : 'record')
    })
    .filter((l) => {
      if (hidden) return !!rules.canReceiveHidden?.(l.creator.did)
      if (kryphocron) return rules.canReceiveKryphocron({did: l.creator.did, collections: l.subjectCollections, nsid: kryphocron, bskyModerationDid: rules.bskyDid})
      if (l.subjectCollections === undefined || subject.type === 'account') return true
      return l.subjectCollections.includes(nsid!)
    })
    .filter((l) => {
      /* Bluesky can't read a kryphocron record, so those reasons stay with its labelers. */
      if (!kryphocron && !hidden && bskyOnly) return l.creator.did === rules.bskyDid
      if (l.reasonTypes === undefined) return true
      return l.reasonTypes.includes(option.reason) || l.reasonTypes.includes(option.old)
    })
}

/** The reason type to send: the new one unless the service only lists the old one. */
export function reasonFor(labeler: Labeler, option: ReportOption): string {
  const types = labeler.reasonTypes ?? []
  return types.includes(option.old) && !types.includes(option.reason) ? option.old : option.reason
}

export function buildReport(subject: ReportSubject, labeler: Labeler, option: ReportOption, details: string) {
  return {
    reasonType: reasonFor(labeler, option),
    reason: details.trim() || undefined,
    subject:
      subject.type === 'account'
        ? {$type: 'com.atproto.admin.defs#repoRef', did: subject.did}
        : {$type: 'com.atproto.repo.strongRef', uri: subject.uri, cid: subject.cid},
  }
}
