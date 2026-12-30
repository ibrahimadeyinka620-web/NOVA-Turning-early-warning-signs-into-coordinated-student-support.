import type {
  AgentId,
  AgentWorkflowState,
  ConfirmedMeeting,
  EarlyWarning,
  FollowUpCheckInOutcome,
  MeetingChannel,
  MeetingPreference,
  ParentOutreachRecord,
  ParentPartnershipAgentOutput,
  StudentRecord,
  StudentSupportAgentOutput,
  TeacherSupportAgentOutput,
  TeacherSupportCase,
  WorkflowAuditEvent,
  WorkflowStage,
} from '../types/nova';
import {
  buildSimulatedOutreachMessage,
  getLocalDateISO,
  getSuggestedNextStep,
} from './warningEngine';
import { enforceCanonicalMeetingOptionsInDraft } from '../data/meetingOptions';

export const WORKFLOW_STAGE_ORDER: WorkflowStage[] = [
  'detected',
  'teacher_brief_ready',
  'awaiting_teacher_approval',
  'parent_outreach_sent',
  'parent_responded',
  'student_plan_ready',
  'meeting_scheduled',
  'follow_up_tracking',
  'resolved',
];

export const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  detected: 'Signal Detected',
  teacher_brief_ready: 'Teacher Brief Ready',
  awaiting_teacher_approval: 'Awaiting Teacher Approval',
  parent_outreach_sent: 'Outreach Approved (Simulated)',
  parent_responded: 'Parent Responded',
  student_plan_ready: 'Student Plan Ready',
  meeting_scheduled: 'Meeting Scheduled',
  follow_up_tracking: 'Follow-Up Tracking',
  resolved: 'Resolved',
};

export const MEETING_CHANNEL_LABELS: Record<MeetingChannel, string> = {
  in_person: 'In-Person at School',
  phone: 'Phone Call',
  video: 'Video Call',
  no_meeting_needed: 'No Meeting Needed',
};

export const FOLLOW_UP_OUTCOME_LABELS: Record<FollowUpCheckInOutcome, string> = {
  on_track: 'On Track / Improving',
  needs_adjustment: 'Needs Support Adjustment',
  escalated_to_counselor: 'Referred to Counselor',
};

export const AGENT_METADATA: Record<
  AgentId,
  { name: string; role: string; boundary: string }
> = {
  teacher_support: {
    name: 'Teacher Support Agent',
    role: 'Synthesizes early warning evidence into educator briefings and classroom actions.',
    boundary: 'Never alters statistical baselines or sends parent messages automatically.',
  },
  student_support: {
    name: 'Student Support Agent',
    role: 'Creates shame-free check-in scripts, learning supports, and achievable 2-week goals.',
    boundary: 'Privacy-filtered: never receives confidential financial or sensitive caregiver notes.',
  },
  parent_partnership: {
    name: 'Parent Partnership Agent',
    role: 'Drafts warm, simulated outreach messages and summarizes caregiver replies & meeting requests.',
    boundary: 'Simulated communication only — requires teacher approval before parent engagement.',
  },
};

function makeEventId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function appendEvent(
  events: WorkflowAuditEvent[],
  actor: WorkflowAuditEvent['actor'],
  summary: string,
  timestamp: string
): WorkflowAuditEvent[] {
  return [
    ...events,
    {
      id: makeEventId('evt'),
      timestamp,
      actor,
      summary,
    },
  ];
}

export function getStageIndex(stage: WorkflowStage): number {
  const idx = WORKFLOW_STAGE_ORDER.indexOf(stage);
  return idx === -1 ? 0 : idx;
}

export function isStageAtLeast(
  current: WorkflowStage,
  target: WorkflowStage
): boolean {
  return getStageIndex(current) >= getStageIndex(target);
}

/**
 * Privacy filter applied before any caregiver context is passed to the
 * Student Support Agent. Prevents sensitive family reasons (financial
 * hardship, private notes, or "prefer not to say") from leaking into
 * student-facing scripts or goals.
 */
export function sanitizeCaregiverContextForStudentAgent(
  outreach?: ParentOutreachRecord
): string | null {
  if (!outreach || outreach.responseStatus !== 'responded') {
    return null;
  }
  switch (outreach.selectedChoiceCode) {
    case '1':
      return 'Student may be returning after recent illness; prioritize gentle catch-up pacing.';
    case '4':
      return 'Caregiver noted the student could benefit from clearer concept walkthroughs and practice.';
    case '3':
      return 'Student may benefit from structured in-school study time for assignments.';
    case '5':
      return 'Prioritize a calm, reassuring classroom environment and check-in comfort.';
    case '2':
    case '6':
    case '7':
    default:
      return 'Focus purely on supportive academic pacing and welcoming classroom check-ins (sensitive family context withheld).';
  }
}

/**
 * Ensures every flagged student has an initialized workflow state derived
 * cleanly from existing statistical warnings, outreach records, and teacher cases.
 */
export function ensureWorkflowState(params: {
  existing?: AgentWorkflowState;
  student: StudentRecord;
  warning: EarlyWarning | null;
  outreach?: ParentOutreachRecord;
  teacherCase?: TeacherSupportCase;
  nowDate?: string;
}): AgentWorkflowState {
  const { existing, student, warning, outreach, teacherCase } = params;
  const nowDate = params.nowDate ?? getLocalDateISO();

  if (existing) {
    // Keep resolved teacher case aligned with workflow state if resolved outside the workflow tab
    if (teacherCase?.followUpStatus === 'resolved' && existing.stage !== 'resolved') {
      return {
        ...existing,
        stage: 'resolved',
        updatedAt: nowDate,
        events: appendEvent(
          existing.events,
          'teacher',
          'Case marked resolved in Teacher Support.',
          nowDate
        ),
      };
    }
    // Keep parent response aligned if submitted via Parent Communication simulator
    if (
      outreach?.responseStatus === 'responded' &&
      !isStageAtLeast(existing.stage, 'parent_responded')
    ) {
      return {
        ...existing,
        stage: 'parent_responded',
        updatedAt: nowDate,
        teacherApproval:
          existing.teacherApproval.status === 'pending'
            ? {
                ...existing.teacherApproval,
                status: 'approved',
                approvedAt: outreach.respondedDate ?? nowDate,
                approvedDraftMessage:
                  existing.teacherApproval.approvedDraftMessage ||
                  enforceCanonicalMeetingOptionsInDraft(
                    buildSimulatedOutreachMessage(student, warning)
                  ),
              }
            : existing.teacherApproval,
        events: appendEvent(
          existing.events,
          'parent_simulated',
          'Simulated caregiver reply recorded and routed to workflow.',
          outreach.respondedDate ?? nowDate
        ),
      };
    }
    return existing;
  }

  const defaultDraft = enforceCanonicalMeetingOptionsInDraft(
    buildSimulatedOutreachMessage(student, warning)
  );
  const hasResponded = outreach?.responseStatus === 'responded';
  const isResolved = teacherCase?.followUpStatus === 'resolved';
  const isSentDemo = Boolean(outreach?.sentDate && outreach.responseStatus === 'awaiting');

  let initialStage: WorkflowStage = 'detected';
  let approvalStatus: AgentWorkflowState['teacherApproval']['status'] = 'pending';
  let approvedAt: string | null = null;

  if (isResolved) {
    initialStage = 'resolved';
    approvalStatus = 'approved';
    approvedAt = outreach?.sentDate ?? teacherCase?.updatedAt ?? nowDate;
  } else if (hasResponded) {
    initialStage = 'parent_responded';
    approvalStatus = 'approved';
    approvedAt = outreach?.sentDate ?? nowDate;
  } else if (isSentDemo) {
    // Existing seed cases awaiting parent reply remain explicitly gated until a teacher approves,
    // except if the teacher already recorded a support action.
    initialStage = teacherCase?.supportAction
      ? 'awaiting_teacher_approval'
      : 'detected';
    approvalStatus = 'pending';
  }

  const events: WorkflowAuditEvent[] = [
    {
      id: makeEventId('evt'),
      timestamp: warning?.dateDetected ?? nowDate,
      actor: 'warning_engine',
      summary: warning
        ? `${warning.signalLabel} (${warning.priorityLabel}).`
        : 'Routine monitoring active.',
    },
  ];

  if (hasResponded) {
    events.push({
      id: makeEventId('evt'),
      timestamp: outreach?.respondedDate ?? nowDate,
      actor: 'parent_simulated',
      summary: 'Caregiver shared simulated context via outreach channel.',
    });
  }
  if (isResolved) {
    events.push({
      id: makeEventId('evt'),
      timestamp: teacherCase?.updatedAt ?? nowDate,
      actor: 'teacher',
      summary: 'Support case previously marked resolved.',
    });
  }

  return {
    studentId: student.id,
    stage: initialStage,
    updatedAt: nowDate,
    teacherBrief: null,
    studentPlan: null,
    parentPartnership: null,
    teacherApproval: {
      status: approvalStatus,
      approvedDraftMessage: defaultDraft,
      approvedAt,
      reviewerName: '',
      reviewerNote: '',
    },
    studentPlanApproval: {
      status: 'pending',
      reviewerName: '',
      approvedAt: null,
      note: '',
    },
    parentReplyApproval: {
      status: 'pending',
      reviewerName: '',
      approvedAt: null,
      note: '',
    },
    confirmedMeeting: null,
    followUps: [],
    nextFollowUpDate: null,
    events,
  };
}

export function canEngageParent(workflow: AgentWorkflowState | undefined): boolean {
  return workflow?.teacherApproval.status === 'approved';
}

export function applyTeacherSupportOutput(
  workflow: AgentWorkflowState,
  output: TeacherSupportAgentOutput,
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  const nextStage: WorkflowStage = isStageAtLeast(
    workflow.stage,
    'awaiting_teacher_approval'
  )
    ? workflow.stage
    : 'awaiting_teacher_approval';

  return {
    ...workflow,
    stage: nextStage,
    updatedAt: nowDate,
    teacherBrief: output,
    teacherApproval:
      workflow.teacherApproval.status === 'approved'
        ? workflow.teacherApproval
        : {
            ...workflow.teacherApproval,
            status: 'pending',
            approvedDraftMessage: enforceCanonicalMeetingOptionsInDraft(
              output.suggestedOutreachDraft
            ),
          },
    events: appendEvent(
      workflow.events,
      'teacher_support',
      'Generated educator briefing, classroom actions, and outreach draft for teacher review.',
      nowDate
    ),
  };
}

export function applyStudentSupportOutput(
  workflow: AgentWorkflowState,
  output: StudentSupportAgentOutput,
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  const nextStage: WorkflowStage = isStageAtLeast(
    workflow.stage,
    'student_plan_ready'
  )
    ? workflow.stage
    : isStageAtLeast(workflow.stage, 'parent_responded')
      ? 'student_plan_ready'
      : workflow.stage;

  return {
    ...workflow,
    stage: nextStage,
    updatedAt: nowDate,
    studentPlan: output,
    studentPlanApproval: {
      status: 'pending',
      reviewerName: workflow.studentPlanApproval?.reviewerName ?? workflow.teacherApproval.reviewerName ?? '',
      approvedAt: null,
      note: '',
    },
    events: appendEvent(
      workflow.events,
      'student_support',
      'Generated privacy-filtered student check-in script, supports, and 2-week goal (awaiting teacher approval).',
      nowDate
    ),
  };
}

export function applyParentPartnershipOutput(
  workflow: AgentWorkflowState,
  output: ParentPartnershipAgentOutput,
  mode: 'draft_outreach' | 'handle_response',
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  const merged: ParentPartnershipAgentOutput = {
    ...(workflow.parentPartnership ?? {}),
    ...output,
  };

  return {
    ...workflow,
    updatedAt: nowDate,
    parentPartnership: merged,
    parentReplyApproval:
      mode === 'handle_response'
        ? {
            status: 'pending',
            reviewerName:
              workflow.parentReplyApproval?.reviewerName ??
              workflow.teacherApproval.reviewerName ??
              '',
            approvedAt: null,
            note: '',
          }
        : workflow.parentReplyApproval,
    teacherApproval:
      mode === 'draft_outreach' &&
      output.outreachMessageDraft &&
      workflow.teacherApproval.status !== 'approved'
        ? {
            ...workflow.teacherApproval,
            approvedDraftMessage: enforceCanonicalMeetingOptionsInDraft(
              output.outreachMessageDraft
            ),
          }
        : workflow.teacherApproval,
    events: appendEvent(
      workflow.events,
      'parent_partnership',
      mode === 'draft_outreach'
        ? 'Drafted respectful simulated parent outreach message for teacher approval.'
        : 'Synthesized simulated caregiver reply and drafted empathetic acknowledgment (awaiting teacher approval).',
      nowDate
    ),
  };
}

export function approveTeacherOutreach(
  workflow: AgentWorkflowState,
  approvedDraftMessage: string,
  reviewerNote: string,
  nowDate: string = getLocalDateISO(),
  reviewerName: string = ''
): AgentWorkflowState {
  const trimmedDraft = approvedDraftMessage.trim();
  if (!trimmedDraft) {
    throw new Error('An outreach message draft is required before approving parent engagement.');
  }
  const trimmedReviewer = reviewerName.trim();
  if (!trimmedReviewer) {
    throw new Error(
      'Please enter the approving teacher\'s name before approving caregiver outreach.'
    );
  }

  const canonicalDraft = enforceCanonicalMeetingOptionsInDraft(trimmedDraft);
  const nextStage: WorkflowStage = isStageAtLeast(
    workflow.stage,
    'parent_outreach_sent'
  )
    ? workflow.stage
    : 'parent_outreach_sent';

  return {
    ...workflow,
    stage: nextStage,
    updatedAt: nowDate,
    teacherApproval: {
      status: 'approved',
      approvedDraftMessage: canonicalDraft,
      approvedAt: nowDate,
      reviewerName: trimmedReviewer,
      reviewerNote: reviewerNote.trim(),
    },
    events: appendEvent(
      workflow.events,
      'teacher',
      `Approved simulated parent outreach message (${trimmedReviewer}); caregiver simulator unlocked.`,
      nowDate
    ),
  };
}

export function deferTeacherOutreach(
  workflow: AgentWorkflowState,
  reviewerNote: string,
  nowDate: string = getLocalDateISO(),
  reviewerName: string = ''
): AgentWorkflowState {
  const trimmedReviewer = reviewerName.trim();
  const actorLabel = trimmedReviewer ? ` (${trimmedReviewer})` : '';
  return {
    ...workflow,
    stage: 'awaiting_teacher_approval',
    updatedAt: nowDate,
    teacherApproval: {
      ...workflow.teacherApproval,
      status: 'deferred',
      approvedAt: null,
      reviewerName: trimmedReviewer,
      reviewerNote: reviewerNote.trim(),
    },
    events: appendEvent(
      workflow.events,
      'teacher',
      `Paused parent outreach pending additional classroom observation${actorLabel}.`,
      nowDate
    ),
  };
}

export function isValidStudentPlan(
  plan: StudentSupportAgentOutput | null | undefined
): plan is StudentSupportAgentOutput {
  if (!plan) return false;
  return Boolean(
    plan.studentCheckInScript?.trim() &&
      Array.isArray(plan.strengthsToAffirm) &&
      plan.strengthsToAffirm.some((s) => s.trim().length > 0) &&
      Array.isArray(plan.learningSupports) &&
      plan.learningSupports.some((s) => s.trim().length > 0) &&
      plan.twoWeekGoal?.trim() &&
      plan.studentFriendlyNote?.trim()
  );
}

/**
 * Builds an honest, validated non-AI fallback draft strictly from existing
 * statistical recommendations, teacher notes, and privacy-filtered caregiver
 * context. Never presented as AI-generated.
 */
export function buildValidatedFallbackStudentPlan(params: {
  student: StudentRecord;
  warning: EarlyWarning;
  outreach?: ParentOutreachRecord;
  teacherCase?: TeacherSupportCase;
  nowISO?: string;
}): StudentSupportAgentOutput {
  const { student, warning, outreach, teacherCase } = params;
  const firstName = student.name.split(' ')[0] || student.name;
  const safeCaregiver = sanitizeCaregiverContextForStudentAgent(outreach);
  const recommended =
    teacherCase?.supportAction?.trim() || getSuggestedNextStep(warning, outreach);

  const supports: string[] = [recommended];
  if (warning.attendanceAnalysis.isChanged) {
    supports.push(
      'Share concise catch-up summaries for any missed lessons so returning feels calm and manageable.'
    );
  }
  if (warning.academicAnalysis.isChanged) {
    supports.push(
      `Offer guided worked examples and a short check-in during ${student.primarySubject} practice.`
    );
  }
  if (supports.length < 3) {
    supports.push(
      'Schedule two brief, low-pressure 5-minute check-ins during class over the next two weeks.'
    );
  }

  return {
    studentCheckInScript: `Hi ${firstName}, thanks for taking a quick moment to check in with me. I noticed a recent shift in ${student.primarySubject} and wanted to ask what feels most manageable right now and where extra support would help. We will take things step by step together.`,
    strengthsToAffirm: [
      `Established baseline effort earlier in the term in ${student.primarySubject}.`,
      'Willingness to collaborate in a calm, supportive classroom check-in.',
    ],
    learningSupports: supports.slice(0, 3),
    twoWeekGoal: safeCaregiver
      ? `Complete weekly check-in supports tailored to pacing in ${student.primarySubject} and celebrate one concrete step forward.`
      : `Reconnect smoothly with upcoming ${student.primarySubject} lessons through two brief teacher check-ins over the next two weeks.`,
    studentFriendlyNote: `${firstName}, I am glad you are in our ${student.className} class. You can always ask for a quick walkthrough whenever a topic feels tricky.`,
    privacyVerified: true,
    isFallbackDraft: true,
    generatedAt: params.nowISO ?? new Date().toISOString(),
    model: 'Fallback Draft (Not AI-Generated)',
  };
}

export function approveStudentPlan(
  workflow: AgentWorkflowState,
  reviewerName: string,
  note: string = '',
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  if (!isValidStudentPlan(workflow.studentPlan)) {
    throw new Error('Generate a valid student support plan draft before approving it.');
  }
  const trimmedReviewer = reviewerName.trim();
  if (!trimmedReviewer) {
    throw new Error(
      'Please enter the approving teacher\'s name before approving the Student Support Plan.'
    );
  }
  const fallbackNote = workflow.studentPlan.isFallbackDraft
    ? ' (validated non-AI fallback draft)'
    : '';
  return {
    ...workflow,
    updatedAt: nowDate,
    studentPlanApproval: {
      status: 'approved',
      reviewerName: trimmedReviewer,
      approvedAt: nowDate,
      note: note.trim(),
    },
    events: appendEvent(
      workflow.events,
      'teacher',
      `Approved student support plan draft${fallbackNote} (${trimmedReviewer}).`,
      nowDate
    ),
  };
}

export function requestStudentPlanEdits(
  workflow: AgentWorkflowState,
  reviewerName: string,
  note: string = '',
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  const trimmedReviewer = reviewerName.trim();
  const actorLabel = trimmedReviewer ? ` (${trimmedReviewer})` : '';
  return {
    ...workflow,
    updatedAt: nowDate,
    studentPlanApproval: {
      status: 'needs_edits',
      reviewerName: trimmedReviewer,
      approvedAt: null,
      note: note.trim(),
    },
    events: appendEvent(
      workflow.events,
      'teacher',
      `Marked student support plan draft as needing edits${actorLabel}.`,
      nowDate
    ),
  };
}

export function approveParentReplySummary(
  workflow: AgentWorkflowState,
  reviewerName: string,
  note: string = '',
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  if (
    !workflow.parentPartnership?.empatheticAcknowledgment &&
    !workflow.parentPartnership?.contextSynthesis
  ) {
    throw new Error('Generate a parent-response summary draft before approving it.');
  }
  const trimmedReviewer = reviewerName.trim();
  if (!trimmedReviewer) {
    throw new Error(
      'Please enter the approving teacher\'s name before approving the parent-response summary.'
    );
  }
  return {
    ...workflow,
    updatedAt: nowDate,
    parentReplyApproval: {
      status: 'approved',
      reviewerName: trimmedReviewer,
      approvedAt: nowDate,
      note: note.trim(),
    },
    events: appendEvent(
      workflow.events,
      'teacher',
      `Approved parent-response summary and simulated acknowledgment draft (${trimmedReviewer}).`,
      nowDate
    ),
  };
}

export function requestParentReplyEdits(
  workflow: AgentWorkflowState,
  reviewerName: string,
  note: string = '',
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  const trimmedReviewer = reviewerName.trim();
  const actorLabel = trimmedReviewer ? ` (${trimmedReviewer})` : '';
  return {
    ...workflow,
    updatedAt: nowDate,
    parentReplyApproval: {
      status: 'needs_edits',
      reviewerName: trimmedReviewer,
      approvedAt: null,
      note: note.trim(),
    },
    events: appendEvent(
      workflow.events,
      'teacher',
      `Marked parent-response summary draft as needing edits${actorLabel}.`,
      nowDate
    ),
  };
}

export function recordSimulatedParentReplyInWorkflow(
  workflow: AgentWorkflowState,
  params: {
    reasonLabel: string;
    meetingPreference?: MeetingPreference;
    nowDate?: string;
  }
): AgentWorkflowState {
  if (!canEngageParent(workflow)) {
    throw new Error(
      'Teacher approval is required before recording a simulated parent response.'
    );
  }
  const nowDate = params.nowDate ?? getLocalDateISO();
  const nextStage: WorkflowStage = isStageAtLeast(
    workflow.stage,
    'parent_responded'
  )
    ? workflow.stage
    : 'parent_responded';

  const meetingSummary = params.meetingPreference?.requested
    ? ` Meeting requested (${MEETING_CHANNEL_LABELS[params.meetingPreference.preferredChannel]}).`
    : ' No meeting requested.';

  return {
    ...workflow,
    stage: nextStage,
    updatedAt: nowDate,
    events: appendEvent(
      workflow.events,
      'parent_simulated',
      `Simulated caregiver reply received.${meetingSummary}`,
      nowDate
    ),
  };
}

export function isValidScheduledMeeting(
  meeting: ConfirmedMeeting | null | undefined
): meeting is ConfirmedMeeting {
  if (!meeting || meeting.status !== 'confirmed') return false;
  if (
    meeting.channel !== 'in_person' &&
    meeting.channel !== 'phone' &&
    meeting.channel !== 'video'
  ) {
    return false;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meeting.scheduledDate.trim())) return false;
  if (!/^\d{2}:\d{2}$/.test(meeting.scheduledTime.trim())) return false;
  return true;
}

export function confirmTeacherMeeting(
  workflow: AgentWorkflowState,
  meeting: Omit<ConfirmedMeeting, 'confirmedAt'>,
  nowDate: string = getLocalDateISO(),
  options?: { requireConfirmedBy?: boolean }
): AgentWorkflowState {
  const trimmedConfirmedBy = meeting.confirmedBy?.trim() ?? '';

  if (meeting.status === 'confirmed') {
    if (
      meeting.channel !== 'in_person' &&
      meeting.channel !== 'phone' &&
      meeting.channel !== 'video'
    ) {
      throw new Error('Please choose a valid meeting format (In-Person, Phone, or Video).');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meeting.scheduledDate.trim())) {
      throw new Error('Please choose a valid date and time to schedule the meeting.');
    }
    if (!/^\d{2}:\d{2}$/.test(meeting.scheduledTime.trim())) {
      throw new Error('Please choose a valid date and time to schedule the meeting.');
    }
    if (options?.requireConfirmedBy && !trimmedConfirmedBy) {
      throw new Error(
        'Please enter the confirming teacher\'s name before scheduling the meeting.'
      );
    }
  }

  const nextStage: WorkflowStage = isStageAtLeast(
    workflow.stage,
    'meeting_scheduled'
  )
    ? workflow.stage
    : 'meeting_scheduled';

  const actorSuffix = trimmedConfirmedBy ? ` (${trimmedConfirmedBy})` : '';
  const optionSuffix = meeting.selectedOptionLabel?.trim()
    ? ` [Preference: ${meeting.selectedOptionLabel.trim()}]`
    : '';
  const summary =
    meeting.status === 'confirmed'
      ? `Meeting Scheduled: ${MEETING_CHANNEL_LABELS[meeting.channel]} on ${meeting.scheduledDate.trim()} at ${meeting.scheduledTime.trim()}${optionSuffix}${actorSuffix}.`
      : `Teacher recorded that no parent meeting is currently needed${actorSuffix}.`;

  return {
    ...workflow,
    stage: nextStage,
    updatedAt: nowDate,
    confirmedMeeting: {
      ...meeting,
      scheduledDate: meeting.scheduledDate.trim(),
      scheduledTime: meeting.scheduledTime.trim(),
      agendaNote: meeting.agendaNote.trim(),
      confirmedBy: trimmedConfirmedBy || undefined,
      selectedOptionId: meeting.selectedOptionId?.trim() || undefined,
      selectedOptionLabel: meeting.selectedOptionLabel?.trim() || undefined,
      confirmedAt: nowDate,
    },
    events: appendEvent(workflow.events, 'teacher', summary, nowDate),
  };
}

export function addFollowUpCheckIn(
  workflow: AgentWorkflowState,
  params: {
    date: string;
    outcome: FollowUpCheckInOutcome;
    note: string;
    nextCheckInDate: string;
  },
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  const trimmedNote = params.note.trim();
  if (!trimmedNote) {
    throw new Error('Please enter a short follow-up note before saving.');
  }

  const entry = {
    id: makeEventId('fup'),
    date: params.date || nowDate,
    outcome: params.outcome,
    note: trimmedNote,
    nextCheckInDate: params.nextCheckInDate.trim(),
  };

  return {
    ...workflow,
    stage: workflow.stage === 'resolved' ? 'resolved' : 'follow_up_tracking',
    updatedAt: nowDate,
    followUps: [entry, ...workflow.followUps],
    nextFollowUpDate: params.nextCheckInDate.trim() || workflow.nextFollowUpDate,
    events: appendEvent(
      workflow.events,
      'teacher',
      `Logged follow-up check-in (${FOLLOW_UP_OUTCOME_LABELS[params.outcome]}).`,
      nowDate
    ),
  };
}

export function markWorkflowResolved(
  workflow: AgentWorkflowState,
  resolutionNote: string,
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  return {
    ...workflow,
    stage: 'resolved',
    updatedAt: nowDate,
    events: appendEvent(
      workflow.events,
      'teacher',
      resolutionNote.trim()
        ? `Case marked resolved: ${resolutionNote.trim()}`
        : 'Case marked resolved.',
      nowDate
    ),
  };
}

export function getOrchestratorNextAction(
  workflow: AgentWorkflowState
): { label: string; description: string; targetAgent: AgentId | null } {
  switch (workflow.stage) {
    case 'detected':
      return {
        label: 'Run Teacher Support Agent',
        description:
          'Generate a concise educator briefing, recommended classroom supports, and a draft parent check-in message.',
        targetAgent: 'teacher_support',
      };
    case 'teacher_brief_ready':
    case 'awaiting_teacher_approval':
      return {
        label: 'Review & Approve Parent Outreach',
        description:
          'Teacher review is required before parent engagement. You can also refine the draft with the Parent Partnership Agent.',
        targetAgent: 'parent_partnership',
      };
    case 'parent_outreach_sent':
      return {
        label: 'Await / Simulate Caregiver Reply',
        description:
          'Outreach is approved and simulated. Open Parent Communication to simulate a caregiver reply and meeting preference.',
        targetAgent: null,
      };
    case 'parent_responded':
      return {
        label: 'Generate Student Plan & Acknowledgment',
        description:
          'Caregiver context is available. Run the Student Support Agent for a privacy-filtered plan and Parent Partnership Agent for an acknowledgment.',
        targetAgent: 'student_support',
      };
    case 'student_plan_ready':
      return {
        label: 'Confirm Meeting Preference',
        description:
          'Review the caregiver meeting preference and confirm a meeting slot (or mark no meeting needed).',
        targetAgent: null,
      };
    case 'meeting_scheduled':
      return {
        label: 'Log Follow-Up Check-In',
        description:
          'Track student progress after the check-in and schedule the next review date.',
        targetAgent: null,
      };
    case 'follow_up_tracking':
      return {
        label: 'Continue Tracking or Mark Resolved',
        description:
          'Log another check-in or resolve the case once recovery is sustained.',
        targetAgent: null,
      };
    case 'resolved':
    default:
      return {
        label: 'Case Resolved',
        description: 'Full workflow audit trail is preserved for assigned educators.',
        targetAgent: null,
      };
  }
}

export function getAgentNextRecommendedStep(
  agent: AgentId,
  workflow: AgentWorkflowState
): boolean {
  if (agent === 'teacher_support') return !workflow.teacherBrief;
  if (agent === 'student_support') return !workflow.studentPlan;
  return (
    workflow.stage === 'awaiting_teacher_approval' ||
    (workflow.stage === 'parent_responded' &&
      !workflow.parentPartnership?.empatheticAcknowledgment)
  );
}

export const FEATURED_DEMO_STUDENT_IDS = ['STU-102', 'STU-101'] as const;

export type GuidedStepId =
  | 'select_student'
  | 'warning_evidence'
  | 'teacher_support'
  | 'approve_outreach'
  | 'caregiver_response'
  | 'student_support_plan'
  | 'schedule_meeting'
  | 'meeting_scheduled_complete';

export interface GuidedStepState {
  stepNumber: number;
  id: GuidedStepId;
  title: string;
  shortLabel: string;
  whyItMatters: string;
  whatToReview: string;
  primaryActionLabel: string;
  nextStageSummary: string;
  unlocked: boolean;
  completed: boolean;
  lockReason: string | null;
}

export interface GuidedJourneySummary {
  steps: GuidedStepState[];
  currentStepId: GuidedStepId;
  completedCount: number;
  totalSteps: number;
}

export function acknowledgeWarningEvidence(
  workflow: AgentWorkflowState,
  nowDate: string = getLocalDateISO()
): AgentWorkflowState {
  if (workflow.evidenceReviewed) {
    return workflow;
  }
  return {
    ...workflow,
    evidenceReviewed: true,
    evidenceReviewedAt: nowDate,
    updatedAt: nowDate,
    events: appendEvent(
      workflow.events,
      'teacher',
      'Reviewed early-warning baseline vs. recent window evidence.',
      nowDate
    ),
  };
}

export function splitFeaturedAndRemainingStudents(
  students: StudentRecord[],
  featuredIds: readonly string[] = FEATURED_DEMO_STUDENT_IDS
): {
  featured: StudentRecord[];
  remaining: StudentRecord[];
} {
  const featuredSet = new Set(featuredIds);
  const featured: StudentRecord[] = [];
  for (const id of featuredIds) {
    const match = students.find((s) => s.id === id);
    if (match) featured.push(match);
  }
  if (featured.length < 2) {
    for (const s of students) {
      if (!featuredSet.has(s.id) && featured.length < 2) {
        featured.push(s);
        featuredSet.add(s.id);
      }
    }
  }
  const remaining = students.filter((s) => !featuredSet.has(s.id));
  return { featured, remaining };
}

export function computeGuidedJourneySteps(params: {
  student: StudentRecord | null;
  warning: EarlyWarning | null;
  workflow: AgentWorkflowState;
  outreach?: ParentOutreachRecord;
  teacherCase?: TeacherSupportCase;
}): GuidedJourneySummary {
  const { student, warning, workflow, outreach, teacherCase } = params;

  const hasEligibleStudent = Boolean(
    student && warning && warning.classification !== 'insufficient_data'
  );
  const hasReviewedEvidence = Boolean(
    workflow.evidenceReviewed ||
      workflow.teacherBrief ||
      isStageAtLeast(workflow.stage, 'awaiting_teacher_approval') ||
      teacherCase?.supportAction?.trim()
  );
  const hasTeacherSupportReady = Boolean(
    workflow.teacherBrief ||
      teacherCase?.supportAction?.trim() ||
      isStageAtLeast(workflow.stage, 'parent_outreach_sent')
  );
  const hasApprovedOutreach =
    workflow.teacherApproval.status === 'approved' ||
    outreach?.responseStatus === 'responded';
  const hasCaregiverResponse =
    outreach?.responseStatus === 'responded' &&
    isStageAtLeast(workflow.stage, 'parent_responded');
  const hasApprovedStudentPlan = Boolean(
    (isValidStudentPlan(workflow.studentPlan) &&
      workflow.studentPlanApproval?.status === 'approved') ||
      isValidScheduledMeeting(workflow.confirmedMeeting)
  );
  const hasMeetingScheduled = isValidScheduledMeeting(workflow.confirmedMeeting);

  const steps: GuidedStepState[] = [
    {
      stepNumber: 1,
      id: 'select_student',
      title: 'Select Student',
      shortLabel: 'Select Student',
      whyItMatters:
        'Start with one fictional learner case to see their baseline, approvals, and meeting plan.',
      whatToReview:
        'Pick one of the featured demo students below, or browse all eligible students.',
      primaryActionLabel: 'Review Warning Evidence',
      nextStageSummary:
        'Compare the student’s personal baseline with their recent window.',
      unlocked: true,
      completed: hasEligibleStudent,
      lockReason: null,
    },
    {
      stepNumber: 2,
      id: 'warning_evidence',
      title: 'Understand Early-Warning Evidence',
      shortLabel: 'Warning Evidence',
      whyItMatters:
        'Spots personal declines early—even when a student is still passing—excluding holidays and blank registers.',
      whatToReview:
        'Check the baseline-vs-recent attendance and assessment evidence below, then confirm review.',
      primaryActionLabel: 'Continue to Teacher Support',
      nextStageSummary:
        'Open Teacher Support to generate an educator briefing and prepare outreach.',
      unlocked: hasEligibleStudent,
      completed: hasReviewedEvidence,
      lockReason: 'Select a student with sufficient history in Step 1 first.',
    },
    {
      stepNumber: 3,
      id: 'teacher_support',
      title: 'Review Teacher Support',
      shortLabel: 'Teacher Support',
      whyItMatters:
        'Brings student context, warning evidence, AI briefing, and draft outreach into one workspace.',
      whatToReview:
        'Run the Teacher Support Agent (or save a support action) and inspect the draft message.',
      primaryActionLabel: hasTeacherSupportReady
        ? 'Continue to Approve Caregiver Outreach'
        : 'Run Teacher Support Agent',
      nextStageSummary:
        'Review and explicitly approve simulated caregiver outreach before parent engagement unlocks.',
      unlocked: hasEligibleStudent && hasReviewedEvidence,
      completed: hasTeacherSupportReady,
      lockReason: 'Review the early-warning evidence in Step 2 first.',
    },
    {
      stepNumber: 4,
      id: 'approve_outreach',
      title: 'Approve Caregiver Outreach',
      shortLabel: 'Approve Outreach',
      whyItMatters:
        'Keeps educators in control—simulated parent outreach stays locked until a teacher approves it.',
      whatToReview:
        'Check the draft greeting (the 1–7 meeting menu stays synced), enter your name, and approve.',
      primaryActionLabel: hasApprovedOutreach
        ? 'Review Caregiver Response'
        : 'Approve Caregiver Outreach',
      nextStageSummary:
        'Record or inspect the caregiver’s chosen meeting time (1–7) in the simulator.',
      unlocked: hasEligibleStudent && hasTeacherSupportReady,
      completed: hasApprovedOutreach,
      lockReason:
        'Run Teacher Support Agent or save a Teacher Support Action in Step 3 before approving outreach.',
    },
    {
      stepNumber: 5,
      id: 'caregiver_response',
      title: 'Review Caregiver Response',
      shortLabel: 'Caregiver Response',
      whyItMatters:
        'Lets caregivers choose a meeting time and share context in a simulation—no real SMS or calls are sent.',
      whatToReview:
        'Select one of the matching 1–7 meeting options, add an optional concern note, and save the reply.',
      primaryActionLabel: hasCaregiverResponse
        ? 'Continue to Approve Support Plan'
        : 'Submit Simulated Parent Response',
      nextStageSummary:
        'Generate and approve a privacy-filtered Student Support Plan.',
      unlocked: hasEligibleStudent && hasApprovedOutreach,
      completed: hasCaregiverResponse,
      lockReason:
        'Teacher approval in Step 4 is required before simulated parent engagement is unlocked.',
    },
    {
      stepNumber: 6,
      id: 'student_support_plan',
      title: 'Approve Student Support Plan',
      shortLabel: 'Student Plan',
      whyItMatters:
        'Withholds sensitive caregiver disclosures before drafting student-facing strengths and supports.',
      whatToReview:
        'Generate the 1:1 check-in script and 2-week goal, enter your name, and approve the plan.',
      primaryActionLabel: !workflow.studentPlan
        ? 'Generate Student Support Plan'
        : hasApprovedStudentPlan
          ? 'Continue to Schedule Meeting'
          : 'Approve Support Plan',
      nextStageSummary:
        'Carry the caregiver’s preferred time into the meeting form and confirm the date and channel.',
      unlocked: hasEligibleStudent && hasCaregiverResponse,
      completed: hasApprovedStudentPlan,
      lockReason:
        'Record a simulated caregiver response in Step 5 before creating the Student Support Plan.',
    },
    {
      stepNumber: 7,
      id: 'schedule_meeting',
      title: 'Schedule Meeting',
      shortLabel: 'Schedule Meeting',
      whyItMatters:
        'Turns early detection and caregiver preferences into a concrete, persisted meeting plan.',
      whatToReview:
        'Verify the caregiver’s chosen slot, date, time, channel, and approving teacher name, then confirm.',
      primaryActionLabel: hasMeetingScheduled
        ? 'View Meeting Confirmation'
        : 'Confirm Scheduled Meeting',
      nextStageSummary:
        'Finish on the Meeting Scheduled confirmation screen with full audit trail access.',
      unlocked: hasEligibleStudent && hasApprovedStudentPlan,
      completed: hasMeetingScheduled,
      lockReason:
        'Approve the Student Support Plan in Step 6 before scheduling the meeting.',
    },
    {
      stepNumber: 8,
      id: 'meeting_scheduled_complete',
      title: 'Meeting Scheduled',
      shortLabel: 'Meeting Scheduled',
      whyItMatters:
        'Confirms the upcoming meeting is saved with accountable approvals and a complete audit trail.',
      whatToReview:
        'Review the scheduled date, time, caregiver preference, approving teacher, and audit trail.',
      primaryActionLabel: 'Restart Demo',
      nextStageSummary:
        'Journey complete. Ongoing family support continues offline; the underlying case is not marked resolved here.',
      unlocked: hasEligibleStudent && hasMeetingScheduled,
      completed: hasMeetingScheduled,
      lockReason:
        'Schedule and save a confirmed meeting date, time, and format in Step 7 first.',
    },
  ];

  const firstIncompleteUnlocked =
    steps.find((s) => s.unlocked && !s.completed) ??
    steps[steps.length - 1];

  return {
    steps,
    currentStepId: firstIncompleteUnlocked.id,
    completedCount: steps.filter((s) => s.completed).length,
    totalSteps: steps.length,
  };
}

