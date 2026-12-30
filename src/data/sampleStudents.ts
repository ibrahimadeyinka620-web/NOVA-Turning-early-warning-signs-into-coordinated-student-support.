import {
  AssessmentObservation,
  AttendanceObservation,
  EarlyWarningThresholds,
  ParentOutreachRecord,
  ParentReasonOption,
  PeriodMetric,
  StudentRecord,
  TeacherSupportCase,
} from '../types/nova';
import {
  buildMeetingPreferenceFromOption,
  CAREGIVER_MEETING_OPTIONS,
} from './meetingOptions';

export const PERIOD_LABELS = [
  'Weeks 1-2',
  'Weeks 3-4',
  'Weeks 5-6',
  'Weeks 7-8',
  'Weeks 9-10',
] as const;

export const DEFAULT_THRESHOLDS: EarlyWarningThresholds = {
  recentWindow: 2,
  historicalWindow: 3,
  minimumObservations: 4,
  trendSensitivity: 'balanced',
  persistenceRequirement: 2,
  attendanceDropThreshold: 8,
  academicDropThreshold: 8,
  passingScoreReference: 60,
};

export const PARENT_REASON_OPTIONS: ParentReasonOption[] = [
  {
    code: '1',
    label: 'Illness',
    suggestedSupport:
      'Share missed class summaries and offer flexible catch-up timing upon return.',
  },
  {
    code: '2',
    label: 'School fees or financial difficulty',
    suggestedSupport:
      'Refer confidentially to the school counselor or bursar for term support options.',
  },
  {
    code: '3',
    label: 'Family responsibilities',
    suggestedSupport:
      'Coordinate in-school study time or structured homework check-ins.',
  },
  {
    code: '4',
    label: 'Difficulty understanding lessons',
    suggestedSupport:
      'Consider a supportive check-in and review recent lessons in small-group support.',
  },
  {
    code: '5',
    label: 'Problem at school',
    suggestedSupport:
      'Arrange a calm, private check-in with the student and pastoral coordinator.',
  },
  {
    code: '6',
    label: 'Other',
    suggestedSupport:
      'Follow up gently with the caregiver to clarify helpful classroom adjustments.',
  },
  {
    code: '7',
    label: 'Prefer not to say',
    suggestedSupport:
      'Respect family privacy and offer low-pressure classroom check-ins and lesson notes.',
  },
];

function buildStudent(params: {
  id: string;
  name: string;
  className: string;
  guardianName: string;
  enrollmentStatus?: 'continuing' | 'newly_enrolled';
  primarySubject: string;
  attendance: Array<{
    daysOpen?: number;
    daysPresent: number | null;
    holidayNote?: string;
  }>;
  assessments: Array<{
    score: number | null;
    subject?: string;
    difficulty?: 'introductory' | 'standard' | 'elevated';
    curriculumNote?: string;
  }>;
}): StudentRecord {
  const attendanceObservations: AttendanceObservation[] = params.attendance.map(
    (a, idx) => ({
      period: PERIOD_LABELS[idx] ?? `Period ${idx + 1}`,
      schoolDaysOpen: a.daysOpen ?? 10,
      daysPresent: a.daysPresent,
      holidayNote: a.holidayNote,
    })
  );

  const assessmentObservations: AssessmentObservation[] = params.assessments.map(
    (s, idx) => ({
      period: PERIOD_LABELS[idx] ?? `Period ${idx + 1}`,
      subject: s.subject ?? params.primarySubject,
      score: s.score,
      difficulty: s.difficulty ?? 'standard',
      curriculumNote: s.curriculumNote,
    })
  );

  const attendanceHistory: PeriodMetric[] = attendanceObservations.map((a) => ({
    period: a.period,
    value:
      a.daysPresent !== null && a.schoolDaysOpen > 0
        ? Math.round((a.daysPresent / a.schoolDaysOpen) * 1000) / 10
        : null,
  }));

  const assessmentHistory: PeriodMetric[] = assessmentObservations.map((s) => ({
    period: s.period,
    value: s.score,
  }));

  return {
    id: params.id,
    name: params.name,
    className: params.className,
    guardianName: params.guardianName,
    enrollmentStatus: params.enrollmentStatus ?? 'continuing',
    primarySubject: params.primarySubject,
    attendanceObservations,
    assessmentObservations,
    attendanceHistory,
    assessmentHistory,
  };
}

export const INITIAL_STUDENTS: StudentRecord[] = [
  // 1. Amina Yusuf: Still passing (69%), gradual academic decline in Mathematics + attendance change
  buildStudent({
    id: 'STU-101',
    name: 'Amina Yusuf',
    className: 'Grade 7B',
    guardianName: 'Mrs. Halima Yusuf',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: 10 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: 8, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 8 },
      { daysOpen: 10, daysPresent: 7.5 },
    ],
    assessments: [
      { score: 88, difficulty: 'standard' },
      { score: 85, difficulty: 'standard' },
      { score: 79, difficulty: 'standard' },
      { score: 74, difficulty: 'standard' },
      { score: 69, difficulty: 'standard' },
    ],
  }),

  // 2. Chidi Okafor: Combined persistent decline, awaiting parent reply
  buildStudent({
    id: 'STU-102',
    name: 'Chidi Okafor',
    className: 'Grade 7B',
    guardianName: 'Mr. Emeka Okafor',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 9, daysPresent: 7.5, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 7.5 },
      { daysOpen: 10, daysPresent: 7 },
    ],
    assessments: [
      { score: 82, difficulty: 'standard' },
      { score: 80, difficulty: 'standard' },
      { score: 72, difficulty: 'standard' },
      { score: 64, difficulty: 'standard' },
      { score: 58, difficulty: 'standard' },
    ],
  }),

  // 3. Fatima Bello: Sudden attendance pattern change, steady academics, parent reports Illness
  buildStudent({
    id: 'STU-103',
    name: 'Fatima Bello',
    className: 'Grade 7B',
    guardianName: 'Mrs. Aishatu Bello',
    primarySubject: 'Integrated Science',
    attendance: [
      { daysOpen: 10, daysPresent: 10 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: 8.5, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 8 },
      { daysOpen: 10, daysPresent: 7.5 },
    ],
    assessments: [
      { score: 81, difficulty: 'standard' },
      { score: 82, difficulty: 'standard' },
      { score: 80, difficulty: 'standard' },
      { score: 83, difficulty: 'standard' },
      { score: 81, difficulty: 'standard' },
    ],
  }),

  // 4. Daniel Mensah: Attendance decline, steady scores, parent reports financial difficulty
  buildStudent({
    id: 'STU-104',
    name: 'Daniel Mensah',
    className: 'Grade 7B',
    guardianName: 'Mr. Kofi Mensah',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 9, daysPresent: 8, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 7.5 },
      { daysOpen: 10, daysPresent: 7 },
    ],
    assessments: [
      { score: 76, difficulty: 'standard' },
      { score: 75, difficulty: 'standard' },
      { score: 74, difficulty: 'standard' },
      { score: 77, difficulty: 'standard' },
      { score: 75, difficulty: 'standard' },
    ],
  }),

  // 5. Zainab Musa: Gradual academic decline (still passing at 73%), no parent response yet
  buildStudent({
    id: 'STU-105',
    name: 'Zainab Musa',
    className: 'Grade 7B',
    guardianName: 'Mrs. Mariam Musa',
    primarySubject: 'English Language',
    attendance: [
      { daysOpen: 10, daysPresent: 10 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: 9, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
    ],
    assessments: [
      { score: 91, difficulty: 'standard' },
      { score: 89, difficulty: 'standard' },
      { score: 83, difficulty: 'standard' },
      { score: 78, difficulty: 'standard' },
      { score: 73, difficulty: 'standard' },
    ],
  }),

  // 6. Samuel Adeyemi: Recovery observed after earlier decline; case resolved with history preserved
  buildStudent({
    id: 'STU-106',
    name: 'Samuel Adeyemi',
    className: 'Grade 7B',
    guardianName: 'Mrs. Funke Adeyemi',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: 8, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 10, daysPresent: 9.5 },
    ],
    assessments: [
      { score: 78, difficulty: 'standard' },
      { score: 77, difficulty: 'standard' },
      { score: 63, difficulty: 'standard' },
      { score: 69, difficulty: 'standard' },
      { score: 76, difficulty: 'standard' },
    ],
  }),

  // 7. Grace Ndlovu: Stable high performance
  buildStudent({
    id: 'STU-107',
    name: 'Grace Ndlovu',
    className: 'Grade 7A',
    guardianName: 'Mrs. Thandi Ndlovu',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: 10 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: 9, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 10 },
      { daysOpen: 10, daysPresent: 10 },
    ],
    assessments: [
      { score: 90, difficulty: 'standard' },
      { score: 91, difficulty: 'standard' },
      { score: 92, difficulty: 'standard' },
      { score: 91, difficulty: 'standard' },
      { score: 93, difficulty: 'standard' },
    ],
  }),

  // 8. Tunde Balogun: Historically lower (~65%) but stable pattern (must NOT be flagged!)
  buildStudent({
    id: 'STU-108',
    name: 'Tunde Balogun',
    className: 'Grade 7A',
    guardianName: 'Mr. Segun Balogun',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 9, daysPresent: 8, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 10, daysPresent: 9 },
    ],
    assessments: [
      { score: 64, difficulty: 'standard' },
      { score: 65, difficulty: 'standard' },
      { score: 64, difficulty: 'standard' },
      { score: 66, difficulty: 'standard' },
      { score: 65, difficulty: 'standard' },
    ],
  }),

  // 9. Miriam Karanja: Steady improving performance
  buildStudent({
    id: 'STU-109',
    name: 'Miriam Karanja',
    className: 'Grade 7A',
    guardianName: 'Mr. Peter Karanja',
    primarySubject: 'Integrated Science',
    attendance: [
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 9, daysPresent: 8.5, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
    ],
    assessments: [
      { score: 66, difficulty: 'standard' },
      { score: 69, difficulty: 'standard' },
      { score: 72, difficulty: 'standard' },
      { score: 75, difficulty: 'standard' },
      { score: 79, difficulty: 'standard' },
    ],
  }),

  // 10. Kwame Boateng: Fluctuating scores + missing attendance register in period 3 (not treated as absence!)
  buildStudent({
    id: 'STU-110',
    name: 'Kwame Boateng',
    className: 'Grade 7A',
    guardianName: 'Mrs. Akosua Boateng',
    primarySubject: 'English Language',
    attendance: [
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: null, holidayNote: 'Register unrecorded · 1 holiday' },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
    ],
    assessments: [
      { score: 83, difficulty: 'standard' },
      { score: 76, difficulty: 'elevated', curriculumNote: 'Mid-term essay benchmark' },
      { score: 84, difficulty: 'standard' },
      { score: 77, difficulty: 'elevated', curriculumNote: 'Comprehension rubric shift' },
      { score: 83, difficulty: 'standard' },
    ],
  }),

  // 11. Aisha Ibrahim: Gradual academic decline (passing at 71%), parent reports Problem at school
  buildStudent({
    id: 'STU-111',
    name: 'Aisha Ibrahim',
    className: 'Grade 7A',
    guardianName: 'Mrs. Zainab Ibrahim',
    primarySubject: 'Integrated Science',
    attendance: [
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 9, daysPresent: 8.5, holidayNote: '1 public holiday excluded' },
      { daysOpen: 10, daysPresent: 9.5 },
      { daysOpen: 10, daysPresent: 9.5 },
    ],
    assessments: [
      { score: 85, difficulty: 'standard' },
      { score: 84, difficulty: 'standard' },
      { score: 79, difficulty: 'standard' },
      { score: 75, difficulty: 'standard' },
      { score: 71, difficulty: 'standard' },
    ],
  }),

  // 12. Lucas Mwangi: Newly enrolled student (only 2 periods recorded -> Insufficient historical data)
  buildStudent({
    id: 'STU-112',
    name: 'Lucas Mwangi',
    className: 'Grade 7A',
    guardianName: 'Mr. David Mwangi',
    enrollmentStatus: 'newly_enrolled',
    primarySubject: 'Mathematics',
    attendance: [
      { daysOpen: 10, daysPresent: null },
      { daysOpen: 10, daysPresent: null },
      { daysOpen: 9, daysPresent: null },
      { daysOpen: 10, daysPresent: 9 },
      { daysOpen: 10, daysPresent: 9 },
    ],
    assessments: [
      { score: null },
      { score: null },
      { score: null },
      { score: 74, difficulty: 'standard' },
      { score: 72, difficulty: 'standard' },
    ],
  }),
];

export const INITIAL_PARENT_OUTREACH: Record<string, ParentOutreachRecord> = {
  'STU-101': {
    studentId: 'STU-101',
    sentDate: '2026-12-18',
    responseStatus: 'responded',
    selectedChoiceCode: '4',
    selectedReasonLabel: 'Difficulty understanding lessons',
    parentNote:
      'Amina mentioned she gets lost when moving quickly through fraction word problems and felt hesitant to ask in class.',
    respondedDate: '2026-12-19',
    meetingPreference: buildMeetingPreferenceFromOption(
      CAREGIVER_MEETING_OPTIONS[2]
    ),
  },
  'STU-102': {
    studentId: 'STU-102',
    sentDate: '2026-12-20',
    responseStatus: 'awaiting',
    selectedChoiceCode: null,
    selectedReasonLabel: null,
    parentNote: '',
    respondedDate: null,
  },
  'STU-103': {
    studentId: 'STU-103',
    sentDate: '2026-12-17',
    responseStatus: 'responded',
    selectedChoiceCode: '1',
    selectedReasonLabel: 'Illness',
    parentNote:
      'Fatima had two weeks of recurring fever and clinic visits. She is recovering well now.',
    respondedDate: '2026-12-18',
  },
  'STU-104': {
    studentId: 'STU-104',
    sentDate: '2026-12-19',
    responseStatus: 'responded',
    selectedChoiceCode: '2',
    selectedReasonLabel: 'School fees or financial difficulty',
    parentNote:
      'Our household faced a delayed salary this month; we wanted to speak quietly with the school office.',
    respondedDate: '2026-12-20',
  },
  'STU-105': {
    studentId: 'STU-105',
    sentDate: '2026-12-21',
    responseStatus: 'awaiting',
    selectedChoiceCode: null,
    selectedReasonLabel: null,
    parentNote: '',
    respondedDate: null,
  },
  'STU-106': {
    studentId: 'STU-106',
    sentDate: '2026-12-15',
    responseStatus: 'responded',
    selectedChoiceCode: '3',
    selectedReasonLabel: 'Family responsibilities',
    parentNote:
      'Samuel has been helping look after his younger sister in the afternoons while his mother works late.',
    respondedDate: '2026-12-16',
  },
  'STU-111': {
    studentId: 'STU-111',
    sentDate: '2026-12-20',
    responseStatus: 'responded',
    selectedChoiceCode: '5',
    selectedReasonLabel: 'Problem at school',
    parentNote:
      'Aisha shared that seating changes in her lab group have made her anxious during afternoon lessons.',
    respondedDate: '2026-12-21',
  },
};

export const INITIAL_TEACHER_CASES: Record<string, TeacherSupportCase> = {
  'STU-101': {
    studentId: 'STU-101',
    followUpStatus: 'follow_up_required',
    supportAction:
      'Additional academic support planned: scheduled Tuesday/Thursday small-group numeracy check-ins.',
    contextualNote:
      'Amina participates well one-on-one; focusing on multi-step fraction word problems.',
    updatedAt: '2026-12-22',
    history: [
      {
        date: '2026-12-18',
        classificationLabel: 'Both attendance and academic trends changed',
        priorityLabel: 'Prompt teacher review recommended',
        summary: 'Caregiver contacted after gradual shifts in attendance and Mathematics scores.',
      },
    ],
  },
  'STU-102': {
    studentId: 'STU-102',
    followUpStatus: 'unreviewed',
    supportAction: '',
    contextualNote: '',
    updatedAt: '2026-12-20',
    history: [],
  },
  'STU-103': {
    studentId: 'STU-103',
    followUpStatus: 'follow_up_required',
    supportAction:
      'Provided summarized lesson handouts and extended assignment window by 5 days.',
    contextualNote: 'Parent confirmed clinic recovery; monitoring return to normal attendance.',
    updatedAt: '2026-12-21',
    history: [],
  },
  'STU-104': {
    studentId: 'STU-104',
    followUpStatus: 'unreviewed',
    supportAction: '',
    contextualNote: '',
    updatedAt: '2026-12-20',
    history: [],
  },
  'STU-105': {
    studentId: 'STU-105',
    followUpStatus: 'unreviewed',
    supportAction: '',
    contextualNote: '',
    updatedAt: '2026-12-21',
    history: [],
  },
  'STU-106': {
    studentId: 'STU-106',
    followUpStatus: 'resolved',
    supportAction:
      'Allocated quiet lunch-hour study space for homework completion; recent Mathematics scores rebounded.',
    contextualNote: 'Recovery observed in Weeks 7-10.',
    updatedAt: '2026-12-23',
    history: [
      {
        date: '2026-12-15',
        classificationLabel: 'Academic trend requires review',
        priorityLabel: 'Teacher review recommended',
        summary: 'Mid-term Mathematics score dipped to 63%; caregiver shared afternoon responsibilities.',
      },
      {
        date: '2026-12-23',
        classificationLabel: 'Recovery observed',
        priorityLabel: 'Routine monitoring',
        summary: 'Scores recovered to 76% after quiet study support; marked resolved.',
      },
    ],
  },
  'STU-111': {
    studentId: 'STU-111',
    followUpStatus: 'unreviewed',
    supportAction: '',
    contextualNote: '',
    updatedAt: '2026-12-21',
    history: [],
  },
};
