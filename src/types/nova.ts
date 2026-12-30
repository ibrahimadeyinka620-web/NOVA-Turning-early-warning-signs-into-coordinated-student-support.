export type AssessmentDifficulty = 'introductory' | 'standard' | 'elevated';

export interface AttendanceObservation {
  period: string;
  schoolDaysOpen: number; // Days school was open (holidays excluded)
  daysPresent: number | null; // null = attendance register missing/unrecorded (not an absence)
  holidayNote?: string;
}

export interface AssessmentObservation {
  period: string;
  subject: string;
  score: number | null; // null = assessment not taken / missing
  difficulty: AssessmentDifficulty;
  curriculumNote?: string;
}

export interface PeriodMetric {
  period: string;
  value: number | null;
}

export interface StudentRecord {
  id: string;
  name: string;
  className: string;
  guardianName: string;
  enrollmentStatus: 'continuing' | 'newly_enrolled';
  primarySubject: string;
  attendanceObservations: AttendanceObservation[];
  assessmentObservations: AssessmentObservation[];
  // Normalized percentage series for backward-compatible charting & CSV display
  attendanceHistory: PeriodMetric[];
  assessmentHistory: PeriodMetric[];
}

export type TrendPattern =
  | 'stable'
  | 'gradual_decline'
  | 'sudden_change'
  | 'persistent_decline'
  | 'recovery'
  | 'insufficient_data';

export type SignalClassification =
  | 'attendance_changed'
  | 'academic_changed'
  | 'both_changed'
  | 'recovery_observed'
  | 'insufficient_data';

export type ReviewPriority =
  | 'routine_monitoring'
  | 'teacher_review_recommended'
  | 'prompt_review_recommended';

export type TrendSensitivityLevel = 'conservative' | 'balanced' | 'sensitive';

export interface EarlyWarningThresholds {
  recentWindow: number; // Recent periods to evaluate (default 2)
  historicalWindow: number; // Earlier periods for anchored baseline (default 3)
  minimumObservations: number; // Minimum valid observations required (default 4)
  trendSensitivity: TrendSensitivityLevel; // Sensitivity preset affecting slope & MAD scaling
  persistenceRequirement: number; // Consecutive/recent shifts needed for gradual decline (default 2)
  attendanceDropThreshold: number; // Attendance sensitivity in percentage points (default 8)
  academicDropThreshold: number; // Academic sensitivity in score points (default 8)
  passingScoreReference: number; // Informational pass mark only (default 60)
}

export interface SignalAnalysis {
  validCount: number;
  missingCount: number;
  holidayAdjustedPeriods: number;
  historicalMedian: number | null;
  historicalMad: number | null;
  recentMedian: number | null;
  latestValue: number | null;
  deltaFromBaseline: number | null;
  robustSlope: number | null; // Theil-Sen slope per period
  pattern: TrendPattern;
  patternLabel: string;
  isChanged: boolean;
  isRecovering: boolean;
  isSufficient: boolean;
  sufficiencyNote: string;
  evidenceSummary: string;
  recentPeriodRange?: string;
  subjectEvaluated?: string;
  contextNotes: string[];
}

export interface EarlyWarning {
  studentId: string;
  studentName: string;
  className: string;
  classification: SignalClassification;
  signalLabel: string;
  reviewPriority: ReviewPriority;
  priorityLabel: string;
  priorityReason: string;
  observationPeriod: string;
  historicalPatternSummary: string;
  recentMeasurementSummary: string;
  directionOfChange: string;
  evidence: string;
  attendanceEvidence: string;
  academicEvidence: string;
  dataSufficiencyLabel: string;
  isDataSufficient: boolean;
  detectionReason: string;
  suggestedNextStep: string;
  dateDetected: string;
  // Detailed metrics for charts & expandable technical breakdown
  attendanceAnalysis: SignalAnalysis;
  academicAnalysis: SignalAnalysis;
  currentScore: number | null;
  currentAttendance: number | null;
  isPassing: boolean;
  technicalSummary: string[];
}

export type ParentReasonCode = '1' | '2' | '3' | '4' | '5' | '6' | '7';

export interface ParentReasonOption {
  code: ParentReasonCode;
  label: string;
  suggestedSupport: string;
}

export type MeetingChannel =
  | 'in_person'
  | 'phone'
  | 'video'
  | 'no_meeting_needed';

export interface MeetingPreference {
  requested: boolean;
  preferredChannel: MeetingChannel;
  preferredDays: string;
  preferredTimeWindow: string;
  languageOrAccessNote: string;
  selectedOptionId?: string;
  selectedOptionCode?: string;
  selectedOptionLabel?: string;
}

export interface ConfirmedMeeting {
  status: 'confirmed' | 'declined_not_needed';
  channel: MeetingChannel;
  scheduledDate: string;
  scheduledTime: string;
  agendaNote: string;
  confirmedAt: string;
  confirmedBy?: string;
  selectedOptionId?: string;
  selectedOptionLabel?: string;
}

export type ParentResponseStatus = 'awaiting' | 'responded';

export interface ParentOutreachRecord {
  studentId: string;
  sentDate: string;
  responseStatus: ParentResponseStatus;
  selectedChoiceCode: ParentReasonCode | null;
  selectedReasonLabel: string | null;
  parentNote: string;
  respondedDate: string | null;
  meetingPreference?: MeetingPreference;
}

export type FollowUpStatus =
  | 'unreviewed'
  | 'reviewed'
  | 'follow_up_required'
  | 'resolved';

export interface WarningHistoryEntry {
  date: string;
  classificationLabel: string;
  priorityLabel: string;
  summary: string;
}

export interface TeacherSupportCase {
  studentId: string;
  followUpStatus: FollowUpStatus;
  supportAction: string;
  contextualNote: string;
  updatedAt: string;
  history: WarningHistoryEntry[];
}

export type AgentId =
  | 'teacher_support'
  | 'student_support'
  | 'parent_partnership';

export type WorkflowStage =
  | 'detected'
  | 'teacher_brief_ready'
  | 'awaiting_teacher_approval'
  | 'parent_outreach_sent'
  | 'parent_responded'
  | 'student_plan_ready'
  | 'meeting_scheduled'
  | 'follow_up_tracking'
  | 'resolved';

export interface DraftApprovalRecord {
  status: 'pending' | 'approved' | 'needs_edits';
  reviewerName: string;
  approvedAt: string | null;
  note: string;
}

export interface TeacherApprovalRecord {
  status: 'pending' | 'approved' | 'deferred';
  approvedDraftMessage: string;
  approvedAt: string | null;
  reviewerName?: string;
  reviewerNote: string;
}

export interface TeacherSupportAgentOutput {
  briefSummary: string;
  keySignals: string[];
  recommendedClassroomActions: string[];
  parentEngagementRationale: string;
  suggestedOutreachDraft: string;
  checkInPriority: 'routine' | 'soon' | 'prompt';
  generatedAt: string;
  model: string;
}

export interface StudentSupportAgentOutput {
  studentCheckInScript: string;
  strengthsToAffirm: string[];
  learningSupports: string[];
  twoWeekGoal: string;
  studentFriendlyNote: string;
  privacyVerified: boolean;
  isFallbackDraft?: boolean;
  generatedAt: string;
  model: string;
}

export interface ParentPartnershipAgentOutput {
  outreachMessageDraft?: string;
  empatheticAcknowledgment?: string;
  contextSynthesis?: string;
  meetingAgendaSuggestion?: string;
  recommendedFollowUpWindow?: string;
  generatedAt: string;
  model: string;
}

export type FollowUpCheckInOutcome =
  | 'on_track'
  | 'needs_adjustment'
  | 'escalated_to_counselor';

export interface FollowUpCheckInEntry {
  id: string;
  date: string;
  outcome: FollowUpCheckInOutcome;
  note: string;
  nextCheckInDate: string;
}

export interface WorkflowAuditEvent {
  id: string;
  timestamp: string;
  actor:
    | 'warning_engine'
    | 'orchestrator'
    | 'teacher'
    | 'parent_simulated'
    | AgentId;
  summary: string;
}

export interface AgentWorkflowState {
  studentId: string;
  stage: WorkflowStage;
  updatedAt: string;
  teacherBrief: TeacherSupportAgentOutput | null;
  studentPlan: StudentSupportAgentOutput | null;
  parentPartnership: ParentPartnershipAgentOutput | null;
  teacherApproval: TeacherApprovalRecord;
  evidenceReviewed?: boolean;
  evidenceReviewedAt?: string | null;
  studentPlanApproval?: DraftApprovalRecord;
  parentReplyApproval?: DraftApprovalRecord;
  confirmedMeeting: ConfirmedMeeting | null;
  followUps: FollowUpCheckInEntry[];
  nextFollowUpDate: string | null;
  events: WorkflowAuditEvent[];
}

export type NavTab =
  | 'overview'
  | 'records'
  | 'warnings'
  | 'workflow'
  | 'support'
  | 'parent_demo';

export type PrivacyViewRole = 'assigned_teacher' | 'general_staff';

export interface CSVParseIssue {
  rowNumber: number;
  studentId?: string;
  message: string;
}

export interface CSVParseResult {
  validStudents: StudentRecord[];
  errors: CSVParseIssue[];
  headersFound: string[];
  totalDataRows: number;
}
