export const MEMBER_IDS = ['dublin', 'hongKong'] as const;
export type MemberId = (typeof MEMBER_IDS)[number];

export const MEMBER_TIME_ZONES: Record<MemberId, string> = {
  dublin: 'Europe/Dublin',
  hongKong: 'Asia/Hong_Kong',
};

export interface MemberProfile {
  id: MemberId;
  name: string;
  city: string;
  timeZone: string;
  /** Local minutes from midnight, 0–1440. */
  awakeStart: number;
  awakeEnd: number;
}

export type EvidenceType =
  | 'visit'
  | 'flight'
  | 'photo'
  | 'receipt'
  | 'chat'
  | 'matchmaker'
  | 'milestone'
  | 'other';

export type ManualEvidenceType = Exclude<EvidenceType, 'milestone'>;

export const EVIDENCE_TYPE_OPTIONS: { value: ManualEvidenceType; label: string }[] = [
  { value: 'visit', label: 'Visit' },
  { value: 'flight', label: 'Flight' },
  { value: 'photo', label: 'Photo' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'chat', label: 'Chat export' },
  { value: 'matchmaker', label: 'Matchmaker' },
  { value: 'other', label: 'Other' },
];

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  visit: 'Visit',
  flight: 'Flight',
  photo: 'Photo',
  receipt: 'Receipt',
  chat: 'Chat export',
  matchmaker: 'Matchmaker',
  milestone: 'Hug List',
  other: 'Other',
};

export interface MilestoneDefinition {
  id: string;
  title: string;
  description: string;
}

export interface Milestone extends MilestoneDefinition {
  done: boolean;
  /** Date the plan was ticked off, YYYY-MM-DD. */
  date: string | null;
  note: string;
  completedAt: string | null;
  /** Optional link to a plan document, map or anything you both need. */
  link: string;
  /** Whether a pinned plan shows its timing counter on Our day (opt-in for new plans). */
  showCounter: boolean;
  /** Optional planner start date, YYYY-MM-DD. */
  startDate: string | null;
  /** Optional planner target date, YYYY-MM-DD. */
  targetDate: string | null;
  /** The one plan pinned to Our day (at most one per space). */
  active: boolean;
}

/**
 * Optional quick-add ideas. Real spaces start with an empty task board so
 * nothing about the wedding, visa route or dates is assumed.
 */
export const SUGGESTED_TASKS: MilestoneDefinition[] = [
  {
    id: 'suggested-paperwork-ceremony',
    title: 'Paperwork ceremony in Hong Kong',
    description:
      'A simple civil ceremony for the papers — the proper celebration can come later.',
  },
  {
    id: 'suggested-documents',
    title: 'Gather documents',
    description: 'Passports, CENOMAR, birth certificates and the starter pack in one folder.',
  },
  {
    id: 'suggested-hk-visa',
    title: 'Hong Kong visa application',
    description: 'The visa that unlocks the next trip.',
  },
  {
    id: 'suggested-hug-date',
    title: 'Set our Days to Hug date',
    description: 'Pick the date once the visa or flight is confirmed.',
  },
  {
    id: 'suggested-flight',
    title: 'Book the next flight',
    description: 'A seat across the miles, with a date attached.',
  },
  {
    id: 'suggested-celebration',
    title: 'Plan the proper celebration',
    description: 'The big day — later, on our own terms.',
  },
  {
    id: 'suggested-first-night',
    title: 'First night together',
    description: 'Dinner at the table. Both chairs occupied.',
  },
];

export interface EvidenceItem {
  id: string;
  type: EvidenceType;
  title: string;
  /** Calendar day YYYY-MM-DD. */
  date: string;
  note: string;
  createdAt: string;
  createdBy: MemberId;
  hasImage: boolean;
  source?: 'milestone';
  milestoneId?: string;
}

export interface NextVisit {
  /** YYYY-MM-DD */
  date: string;
  label: string;
}

export interface SpaceState {
  spaceId: string;
  isDemo: boolean;
  inviteCode: string;
  joinedMembers: MemberId[];
  viewer: MemberId;
  members: Record<MemberId, MemberProfile>;
  nextVisit: NextVisit | null;
  /** One photo per partner, shown as two polaroids beside the greeting on Our day. */
  memberPhotos: Record<MemberId, { updatedAt: string } | null>;
  /** One handwritten signature per partner, kept as a transparent PNG. */
  memberSignatures: Record<MemberId, { updatedAt: string } | null>;
  milestones: Milestone[];
  evidence: EvidenceItem[];
}

export interface Session {
  member: MemberId;
  token: string;
  isDemo: boolean;
  demoTokens?: Partial<Record<MemberId, string>>;
}

export interface InviteInfo {
  availableMembers: MemberId[];
  names: Record<MemberId, string>;
}
