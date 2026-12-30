export type MeetingOptionCode = '1' | '2' | '3' | '4' | '5' | '6' | '7';

export type MeetingOptionChannel = 'in_person' | 'phone' | 'video';

export interface MeetingOption {
  code: MeetingOptionCode;
  id: string;
  label: string;
  dayLabel: string;
  weekdayIndex: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  timeWindow: string;
  suggestedTime24h: string;
  defaultChannel: MeetingOptionChannel;
}

/**
 * Single source of truth for caregiver meeting-time options across:
 * - Outreach drafts (default template & AI-refined drafts)
 * - Server-side agent prompts & output normalization
 * - Caregiver reply simulation forms (Step 5 & Parent Simulator)
 * - Teacher meeting scheduling form (Step 7)
 *
 * Kept strictly separate from caregiver concern/reason categories (PARENT_REASON_OPTIONS).
 */
export const CAREGIVER_MEETING_OPTIONS: readonly MeetingOption[] = [
  {
    code: '1',
    id: 'slot_mon_pm_phone',
    label: 'Mon afternoon (3:30–4:30 PM) · Phone call',
    dayLabel: 'Monday',
    weekdayIndex: 1,
    timeWindow: '3:30–4:30 PM',
    suggestedTime24h: '15:30',
    defaultChannel: 'phone',
  },
  {
    code: '2',
    id: 'slot_tue_am_in_person',
    label: 'Tue morning (8:30–9:30 AM) · In-person at school',
    dayLabel: 'Tuesday',
    weekdayIndex: 2,
    timeWindow: '8:30–9:30 AM',
    suggestedTime24h: '08:30',
    defaultChannel: 'in_person',
  },
  {
    code: '3',
    id: 'slot_tue_pm_video',
    label: 'Tue afternoon (3:30–4:30 PM) · Video call',
    dayLabel: 'Tuesday',
    weekdayIndex: 2,
    timeWindow: '3:30–4:30 PM',
    suggestedTime24h: '15:30',
    defaultChannel: 'video',
  },
  {
    code: '4',
    id: 'slot_wed_pm_phone',
    label: 'Wed afternoon (4:00–5:00 PM) · Phone call',
    dayLabel: 'Wednesday',
    weekdayIndex: 3,
    timeWindow: '4:00–5:00 PM',
    suggestedTime24h: '16:00',
    defaultChannel: 'phone',
  },
  {
    code: '5',
    id: 'slot_thu_am_in_person',
    label: 'Thu morning (8:30–9:30 AM) · In-person at school',
    dayLabel: 'Thursday',
    weekdayIndex: 4,
    timeWindow: '8:30–9:30 AM',
    suggestedTime24h: '08:30',
    defaultChannel: 'in_person',
  },
  {
    code: '6',
    id: 'slot_thu_pm_video',
    label: 'Thu afternoon (3:30–4:30 PM) · Video call',
    dayLabel: 'Thursday',
    weekdayIndex: 4,
    timeWindow: '3:30–4:30 PM',
    suggestedTime24h: '15:30',
    defaultChannel: 'video',
  },
  {
    code: '7',
    id: 'slot_fri_am_phone',
    label: 'Fri morning (9:00–10:00 AM) · Phone call',
    dayLabel: 'Friday',
    weekdayIndex: 5,
    timeWindow: '9:00–10:00 AM',
    suggestedTime24h: '09:00',
    defaultChannel: 'phone',
  },
] as const;

export const MEETING_OPTIONS_HEADER =
  'Reply with a number (1–7) to choose a preferred meeting time:';

export function getMeetingOptionById(id?: string | null): MeetingOption | undefined {
  if (!id) return undefined;
  return CAREGIVER_MEETING_OPTIONS.find((opt) => opt.id === id);
}

export function getMeetingOptionByCode(
  code?: string | null
): MeetingOption | undefined {
  if (!code) return undefined;
  return CAREGIVER_MEETING_OPTIONS.find((opt) => opt.code === code.trim());
}

export function formatMeetingOptionsForMessage(): string {
  const lines = CAREGIVER_MEETING_OPTIONS.map((opt) => `${opt.code}. ${opt.label}`);
  return `${MEETING_OPTIONS_HEADER}\n${lines.join('\n')}`;
}

/**
 * Strips any AI-generated or legacy numbered meeting menu (1–7) so outreach
 * drafts can never contradict the canonical CAREGIVER_MEETING_OPTIONS shown
 * in the caregiver reply form. Idempotent when run repeatedly.
 */
export function enforceCanonicalMeetingOptionsInDraft(rawDraft: string): string {
  const cleanedLines = rawDraft
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      // Remove canonical header so we never duplicate it
      if (trimmed.toLowerCase().startsWith('reply with a number (1–7)')) return false;
      if (trimmed.toLowerCase().startsWith('reply with a number (1-7)')) return false;
      // Remove any numbered choice list lines (e.g., "1. Monday..." or "3) Tue...")
      if (/^[1-7][.)]\s+/.test(trimmed)) return false;
      return true;
    });

  let body = cleanedLines
    .join('\n')
    // Remove inline AI-invented "reply 1-7 ..." clauses that might conflict
    .replace(
      /\s*(?:please\s+)?reply\s+(?:with\s+)?(?:a\s+number\s*)?\(?1\s*[–-]\s*7\)?[^.!?]*[.!?]?/gi,
      ''
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!body) {
    body =
      'Hello, we would love to connect warmly to check in on how we can best support your child this term.';
  }

  return `${body}\n\n${formatMeetingOptionsForMessage()}`;
}

/**
 * Resolves the next upcoming calendar date (YYYY-MM-DD) matching a weekday
 * index (0=Sun..6=Sat), always strictly at least 1 day after `fromDateISO`.
 */
export function resolveNextDateForWeekday(
  weekdayIndex: number,
  fromDateISO?: string
): string {
  const base = fromDateISO
    ? new Date(`${fromDateISO}T12:00:00`)
    : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const currentDay = safeBase.getDay();
  let delta = (weekdayIndex - currentDay + 7) % 7;
  if (delta === 0) delta = 7;
  safeBase.setDate(safeBase.getDate() + delta);

  const year = String(safeBase.getFullYear()).padStart(4, '0');
  const month = String(safeBase.getMonth() + 1).padStart(2, '0');
  const day = String(safeBase.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildMeetingPreferenceFromOption(
  option: MeetingOption,
  languageOrAccessNote = ''
) {
  return {
    requested: true,
    preferredChannel: option.defaultChannel,
    preferredDays: option.dayLabel,
    preferredTimeWindow: option.timeWindow,
    languageOrAccessNote: languageOrAccessNote.trim(),
    selectedOptionId: option.id,
    selectedOptionCode: option.code,
    selectedOptionLabel: `${option.code}. ${option.label}`,
  };
}
