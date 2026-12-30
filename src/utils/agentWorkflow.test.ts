import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_THRESHOLDS,
  INITIAL_PARENT_OUTREACH,
  INITIAL_STUDENTS,
  INITIAL_TEACHER_CASES,
} from '../data/sampleStudents';
import { detectAllWarnings } from './warningEngine';
import {
  CAREGIVER_MEETING_OPTIONS,
  buildMeetingPreferenceFromOption,
  enforceCanonicalMeetingOptionsInDraft,
  formatMeetingOptionsForMessage,
  getMeetingOptionByCode,
  getMeetingOptionById,
  resolveNextDateForWeekday,
} from '../data/meetingOptions';
import {
  acknowledgeWarningEvidence,
  addFollowUpCheckIn,
  applyParentPartnershipOutput,
  applyStudentSupportOutput,
  applyTeacherSupportOutput,
  approveParentReplySummary,
  approveStudentPlan,
  approveTeacherOutreach,
  buildValidatedFallbackStudentPlan,
  canEngageParent,
  computeGuidedJourneySteps,
  confirmTeacherMeeting,
  deferTeacherOutreach,
  ensureWorkflowState,
  isValidScheduledMeeting,
  isValidStudentPlan,
  markWorkflowResolved,
  recordSimulatedParentReplyInWorkflow,
  requestParentReplyEdits,
  requestStudentPlanEdits,
  sanitizeCaregiverContextForStudentAgent,
  splitFeaturedAndRemainingStudents,
} from './agentWorkflow';
import { normalizePersistedNovaState } from './storage';
import { ParentMessagingDemoView } from '../components/ParentMessagingDemoView';
import { AgentWorkflowView } from '../components/AgentWorkflowView';

const warnings = detectAllWarnings(INITIAL_STUDENTS, DEFAULT_THRESHOLDS, '2026-12-25');
const warningsByStudent = Object.fromEntries(warnings.map((w) => [w.studentId, w]));
const chidi = INITIAL_STUDENTS.find((s) => s.id === 'STU-102')!;
const daniel = INITIAL_STUDENTS.find((s) => s.id === 'STU-104')!;

test('AW-1. Newly flagged awaiting case requires teacher approval before parent engagement', () => {
  const wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });

  assert.equal(wf.stage, 'detected');
  assert.equal(wf.teacherApproval.status, 'pending');
  assert.equal(canEngageParent(wf), false);

  assert.throws(
    () =>
      recordSimulatedParentReplyInWorkflow(wf, {
        reasonLabel: 'Difficulty understanding lessons',
        nowDate: '2026-12-25',
      }),
    /Teacher approval is required/
  );
});

test('AW-2. Full orchestrated workflow progresses cleanly through 3 agents, approval gate, reply, meeting, and follow-up', () => {
  let wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });

  // Agent 1: Teacher Support Agent
  wf = applyTeacherSupportOutput(
    wf,
    {
      briefSummary: 'Chidi shows drops in attendance and Mathematics scores.',
      keySignals: ['Attendance down vs median', 'Math score dipped below 60%'],
      recommendedClassroomActions: ['Quiet 1:1 check-in', 'Share lesson summary'],
      parentEngagementRationale: 'Warm check-in may uncover home barriers.',
      suggestedOutreachDraft: 'Hello Mr. Okafor, we would love to check in about Chidi.',
      checkInPriority: 'prompt',
      generatedAt: '2026-12-25T10:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-25'
  );
  assert.equal(wf.stage, 'awaiting_teacher_approval');
  assert.equal(canEngageParent(wf), false);

  // Teacher defers, then approves with edited draft
  wf = deferTeacherOutreach(wf, 'Checking homeroom log first.', '2026-12-25');
  assert.equal(wf.teacherApproval.status, 'deferred');
  assert.equal(canEngageParent(wf), false);

  wf = approveTeacherOutreach(
    wf,
    'Hello Mr. Okafor, checking in warmly regarding Chidi this week.',
    'Approved after attendance verification.',
    '2026-12-25',
    'Ms. Adeyemi'
  );
  assert.equal(wf.stage, 'parent_outreach_sent');
  assert.equal(wf.teacherApproval.reviewerName, 'Ms. Adeyemi');
  assert.equal(canEngageParent(wf), true);

  // Simulated parent reply + meeting preference
  wf = recordSimulatedParentReplyInWorkflow(wf, {
    reasonLabel: 'Difficulty understanding lessons',
    meetingPreference: {
      requested: true,
      preferredChannel: 'video',
      preferredDays: 'Thursday',
      preferredTimeWindow: 'After 4 PM',
      languageOrAccessNote: 'English',
    },
    nowDate: '2026-12-26',
  });
  assert.equal(wf.stage, 'parent_responded');

  // Agent 3: Parent Partnership Agent reply synthesis
  wf = applyParentPartnershipOutput(
    wf,
    {
      empatheticAcknowledgment: 'Thank you for sharing this context, Mr. Okafor.',
      contextSynthesis: 'Caregiver reports concept gaps in Mathematics.',
      meetingAgendaSuggestion: 'Review fraction word problems and study supports.',
      recommendedFollowUpWindow: 'Within 3 school days',
      generatedAt: '2026-12-26T10:00:00.000Z',
      model: 'gemini-helium',
    },
    'handle_response',
    '2026-12-26'
  );
  assert.ok(wf.parentPartnership?.empatheticAcknowledgment);

  // Agent 2: Student Support Agent
  wf = applyStudentSupportOutput(
    wf,
    {
      studentCheckInScript: 'Hi Chidi, let us look together at what felt tricky this week.',
      strengthsToAffirm: ['Strong start earlier this term'],
      learningSupports: ['Small-group review', 'Worked examples'],
      twoWeekGoal: 'Complete two guided practice sets with confidence.',
      studentFriendlyNote: 'You are not alone in learning this topic.',
      privacyVerified: true,
      generatedAt: '2026-12-26T11:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-26'
  );
  assert.equal(wf.stage, 'student_plan_ready');

  // Teacher confirms meeting
  assert.throws(
    () =>
      confirmTeacherMeeting(wf, {
        status: 'confirmed',
        channel: 'video',
        scheduledDate: '',
        scheduledTime: '16:00',
        agendaNote: 'Check in',
      }),
    /date and time/
  );
  wf = confirmTeacherMeeting(
    wf,
    {
      status: 'confirmed',
      channel: 'video',
      scheduledDate: '2026-12-29',
      scheduledTime: '16:15',
      agendaNote: 'Review math practice plan.',
    },
    '2026-12-26'
  );
  assert.equal(wf.stage, 'meeting_scheduled');
  assert.equal(wf.confirmedMeeting?.channel, 'video');

  // Follow-up check-in tracking
  assert.throws(
    () =>
      addFollowUpCheckIn(wf, {
        date: '2027-01-04',
        outcome: 'on_track',
        note: '   ',
        nextCheckInDate: '2027-01-12',
      }),
    /short follow-up note/
  );
  wf = addFollowUpCheckIn(
    wf,
    {
      date: '2027-01-04',
      outcome: 'on_track',
      note: 'Chidi attended both small-group check-ins and improved quiz accuracy.',
      nextCheckInDate: '2027-01-12',
    },
    '2027-01-04'
  );
  assert.equal(wf.stage, 'follow_up_tracking');
  assert.equal(wf.followUps.length, 1);
  assert.equal(wf.nextFollowUpDate, '2027-01-12');

  // Resolution preserves audit trail
  wf = markWorkflowResolved(wf, 'Sustained improvement verified.', '2027-01-12');
  assert.equal(wf.stage, 'resolved');
  assert.ok(wf.events.length >= 7);
});

test('AW-3. Privacy filter strips sensitive caregiver disclosures before Student Support Agent', () => {
  const financialOutreach = INITIAL_PARENT_OUTREACH[daniel.id]; // code '2' (financial difficulty)
  const sanitized = sanitizeCaregiverContextForStudentAgent(financialOutreach);
  assert.ok(sanitized);
  assert.ok(!/salary|fee|financial|delay/i.test(sanitized!));
  assert.match(sanitized!, /withheld/i);
});

test('AW-4. Storage normalization remains backward-compatible with legacy Supabase/localStorage rows missing agentWorkflows', () => {
  const legacyPayload = {
    students: INITIAL_STUDENTS,
    thresholds: DEFAULT_THRESHOLDS,
    parentOutreach: INITIAL_PARENT_OUTREACH,
    teacherCases: INITIAL_TEACHER_CASES,
  };
  const normalized = normalizePersistedNovaState(legacyPayload);
  assert.ok(normalized);
  assert.deepEqual(normalized!.agentWorkflows, {});
});

test('AW-5. ParentMessagingDemoView blocks unapproved simulated engagement and shows meeting preferences when approved', () => {
  const lockedHtml = renderToStaticMarkup(
    React.createElement(ParentMessagingDemoView, {
      students: INITIAL_STUDENTS,
      warningsByStudent,
      parentOutreach: INITIAL_PARENT_OUTREACH,
      agentWorkflows: {},
      selectedStudentId: 'STU-102',
      onSelectStudentId: () => {},
      onSubmitParentResponse: () => {},
      onOpenSupportList: () => {},
      onOpenWorkflowForStudent: () => {},
    })
  );
  assert.match(lockedHtml, /Teacher Approval Required Before Parent Engagement/);
  assert.ok(!lockedHtml.includes('Submit Simulated Parent Response'));

  const approvedWf = approveTeacherOutreach(
    ensureWorkflowState({
      student: chidi,
      warning: warningsByStudent[chidi.id],
      outreach: INITIAL_PARENT_OUTREACH[chidi.id],
      teacherCase: INITIAL_TEACHER_CASES[chidi.id],
      nowDate: '2026-12-25',
    }),
    'Warm teacher-approved check-in message.',
    '',
    '2026-12-25',
    'Ms. Adeyemi'
  );
  const unlockedHtml = renderToStaticMarkup(
    React.createElement(ParentMessagingDemoView, {
      students: INITIAL_STUDENTS,
      warningsByStudent,
      parentOutreach: INITIAL_PARENT_OUTREACH,
      agentWorkflows: { 'STU-102': approvedWf },
      selectedStudentId: 'STU-102',
      onSelectStudentId: () => {},
      onSubmitParentResponse: () => {},
      onOpenSupportList: () => {},
      onOpenWorkflowForStudent: () => {},
    })
  );
  assert.match(unlockedHtml, /Submit Simulated Parent Response/);
  assert.match(unlockedHtml, /Choose Preferred Meeting Time \(1–7\)/i);
  assert.match(unlockedHtml, /Reason for Concern/i);
  assert.match(unlockedHtml, /Tue afternoon \(3:30–4:30 PM\) · Video call/);
});

test('AW-6. AgentWorkflowView masks confidential caregiver details in General Staff view', () => {
  const maskedHtml = renderToStaticMarkup(
    React.createElement(AgentWorkflowView, {
      students: INITIAL_STUDENTS,
      warningsByStudent,
      parentOutreach: INITIAL_PARENT_OUTREACH,
      teacherCases: INITIAL_TEACHER_CASES,
      agentWorkflows: {},
      selectedStudentId: 'STU-104',
      privacyRole: 'general_staff',
      onChangePrivacyRole: () => {},
      onSelectStudentId: () => {},
      onUpdateWorkflow: () => {},
      onResolveTeacherCase: () => {},
      onInspectStudent: () => {},
      onOpenParentDemo: () => {},
    })
  );
  assert.ok(!maskedHtml.includes('delayed salary'));
  assert.match(maskedHtml, /masked in General Staff view/i);
});

test('AW-7. Reviewing teacher name persists across outreach, student plan, and parent-response summary approvals and resets on regeneration', () => {
  let wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });

  // Missing drafts cannot be approved
  assert.throws(
    () => approveStudentPlan(wf, 'Ms. Adeyemi', '', '2026-12-25'),
    /Generate a valid student support plan draft/
  );
  assert.throws(
    () => approveParentReplySummary(wf, 'Ms. Adeyemi', '', '2026-12-25'),
    /Generate a parent-response summary draft/
  );

  // Outreach defer & approve retain reviewerName in state and audit log
  wf = deferTeacherOutreach(wf, 'Need register check', '2026-12-25', 'Ms. Adeyemi');
  assert.equal(wf.teacherApproval.reviewerName, 'Ms. Adeyemi');
  assert.match(wf.events[wf.events.length - 1].summary, /Ms\. Adeyemi/);

  wf = approveTeacherOutreach(
    wf,
    'Hello Mr. Okafor, checking in warmly.',
    'Checked homeroom notes',
    '2026-12-25',
    'Ms. Adeyemi'
  );
  assert.equal(wf.teacherApproval.reviewerName, 'Ms. Adeyemi');
  assert.match(wf.events[wf.events.length - 1].summary, /Ms\. Adeyemi/);

  // Student plan draft approval + needs edits + reset on regeneration
  wf = applyStudentSupportOutput(
    wf,
    {
      studentCheckInScript: 'Hi Chidi, how did this week feel?',
      strengthsToAffirm: ['Consistent curiosity'],
      learningSupports: ['Step-by-step examples'],
      twoWeekGoal: 'Complete two guided reviews.',
      studentFriendlyNote: 'We are here to help.',
      privacyVerified: true,
      generatedAt: '2026-12-25T12:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-25'
  );
  assert.equal(wf.studentPlanApproval?.status, 'pending');

  wf = requestStudentPlanEdits(wf, 'Mr. Bello', 'Soften wording', '2026-12-25');
  assert.equal(wf.studentPlanApproval?.status, 'needs_edits');
  assert.equal(wf.studentPlanApproval?.reviewerName, 'Mr. Bello');

  wf = approveStudentPlan(wf, 'Ms. Adeyemi', 'Ready for check-in', '2026-12-26');
  assert.equal(wf.studentPlanApproval?.status, 'approved');
  assert.equal(wf.studentPlanApproval?.reviewerName, 'Ms. Adeyemi');
  assert.equal(wf.studentPlanApproval?.approvedAt, '2026-12-26');
  assert.match(wf.events[wf.events.length - 1].summary, /Ms\. Adeyemi/);

  // Regenerating student plan resets approval to pending while preserving reviewer name
  wf = applyStudentSupportOutput(
    wf,
    {
      studentCheckInScript: 'Hi Chidi, let us review fractions together.',
      strengthsToAffirm: ['Steady participation'],
      learningSupports: ['Peer practice'],
      twoWeekGoal: 'Finish one practice sheet with confidence.',
      studentFriendlyNote: 'Small steps count.',
      privacyVerified: true,
      generatedAt: '2026-12-26T12:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-26'
  );
  assert.equal(wf.studentPlanApproval?.status, 'pending');
  assert.equal(wf.studentPlanApproval?.approvedAt, null);
  assert.equal(wf.studentPlanApproval?.reviewerName, 'Ms. Adeyemi');

  // Parent-response summary draft approval + needs edits + reset on handle_response
  wf = applyParentPartnershipOutput(
    wf,
    {
      empatheticAcknowledgment: 'Thank you for letting us know.',
      contextSynthesis: 'Caregiver shared study pacing concerns.',
      meetingAgendaSuggestion: 'Review weekly goals together.',
      recommendedFollowUpWindow: 'Within 2 school days',
      generatedAt: '2026-12-26T13:00:00.000Z',
      model: 'gemini-helium',
    },
    'handle_response',
    '2026-12-26'
  );
  assert.equal(wf.parentReplyApproval?.status, 'pending');

  wf = requestParentReplyEdits(wf, 'Ms. Adeyemi', 'Add time option', '2026-12-26');
  assert.equal(wf.parentReplyApproval?.status, 'needs_edits');

  wf = approveParentReplySummary(wf, 'Ms. Adeyemi', 'Approved summary', '2026-12-26');
  assert.equal(wf.parentReplyApproval?.status, 'approved');
  assert.equal(wf.parentReplyApproval?.reviewerName, 'Ms. Adeyemi');
  assert.match(wf.events[wf.events.length - 1].summary, /Ms\. Adeyemi/);

  wf = applyParentPartnershipOutput(
    wf,
    {
      empatheticAcknowledgment: 'Updated thank-you note.',
      contextSynthesis: 'Updated caregiver summary.',
      meetingAgendaSuggestion: 'Updated agenda.',
      recommendedFollowUpWindow: 'Within 3 school days',
      generatedAt: '2026-12-26T14:00:00.000Z',
      model: 'gemini-helium',
    },
    'handle_response',
    '2026-12-26'
  );
  assert.equal(wf.parentReplyApproval?.status, 'pending');
  assert.equal(wf.parentReplyApproval?.approvedAt, null);
});

test('AW-8. AgentWorkflowView renders Reviewing Teacher Name input and separate draft approval controls when drafts exist', () => {
  let wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });
  wf = applyStudentSupportOutput(
    wf,
    {
      studentCheckInScript: 'Hi Chidi, let us chat.',
      strengthsToAffirm: ['Thoughtful questions'],
      learningSupports: ['Visual guides'],
      twoWeekGoal: 'Check in twice weekly.',
      studentFriendlyNote: 'You have got this.',
      privacyVerified: true,
      generatedAt: '2026-12-25T10:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-25'
  );
  wf = applyParentPartnershipOutput(
    wf,
    {
      empatheticAcknowledgment: 'Thank you for your reply.',
      contextSynthesis: 'Parent noted homework timing.',
      meetingAgendaSuggestion: 'Coordinate study slot.',
      recommendedFollowUpWindow: 'Within 3 days',
      generatedAt: '2026-12-25T11:00:00.000Z',
      model: 'gemini-helium',
    },
    'handle_response',
    '2026-12-25'
  );

  // Also ensure legacy workflow objects missing studentPlanApproval/parentReplyApproval render cleanly
  const { studentPlanApproval: _s, parentReplyApproval: _p, ...legacyWf } = wf;
  void _s;
  void _p;

  const html = renderToStaticMarkup(
    React.createElement(AgentWorkflowView, {
      students: INITIAL_STUDENTS,
      warningsByStudent,
      parentOutreach: INITIAL_PARENT_OUTREACH,
      teacherCases: INITIAL_TEACHER_CASES,
      agentWorkflows: { 'STU-102': legacyWf },
      selectedStudentId: 'STU-102',
      privacyRole: 'assigned_teacher',
      onChangePrivacyRole: () => {},
      onSelectStudentId: () => {},
      onUpdateWorkflow: () => {},
      onResolveTeacherCase: () => {},
      onInspectStudent: () => {},
      onOpenParentDemo: () => {},
    })
  );

  assert.match(html, /Approving Teacher Name \(Required\)/);
  assert.match(html, /Approve Student Plan/);
  assert.match(html, /Approve Summary/);
  assert.match(html, /Needs Edits/);
});

test('AW-9. Guided 8-step case journey strictly gates future stages on real workflow state while keeping prior stages unlocked', () => {
  let wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });

  // Step 1 complete, Step 2 unlocked & current, Steps 3-8 locked
  let journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.steps.length, 8);
  assert.equal(journey.currentStepId, 'warning_evidence');
  assert.equal(journey.steps[0].completed, true);
  assert.equal(journey.steps[1].unlocked, true);
  assert.equal(journey.steps[2].unlocked, false);
  assert.equal(journey.steps[3].unlocked, false);
  assert.equal(journey.steps[4].unlocked, false);

  // Acknowledge evidence -> Step 3 unlocks, Steps 4-8 remain locked
  wf = acknowledgeWarningEvidence(wf, '2026-12-25');
  journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.currentStepId, 'teacher_support');
  assert.equal(journey.steps[1].completed, true);
  assert.equal(journey.steps[2].unlocked, true);
  assert.equal(journey.steps[3].unlocked, false);

  // Run Teacher Support -> Step 4 unlocks, Step 5 remains locked until approval
  wf = applyTeacherSupportOutput(
    wf,
    {
      briefSummary: 'Brief summary',
      keySignals: ['Attendance dipped'],
      recommendedClassroomActions: ['1:1 check-in'],
      parentEngagementRationale: 'Warm outreach helps.',
      suggestedOutreachDraft: 'Hello Mr. Okafor, checking in warmly.',
      checkInPriority: 'prompt',
      generatedAt: '2026-12-25T10:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-25'
  );
  journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.currentStepId, 'approve_outreach');
  assert.equal(journey.steps[3].unlocked, true);
  assert.equal(journey.steps[4].unlocked, false);

  // Approve Outreach -> Step 5 unlocks, Step 6 remains locked until caregiver replies
  wf = approveTeacherOutreach(wf, 'Hello Mr. Okafor, checking in warmly.', '', '2026-12-25', 'Ms. Adeyemi');
  journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.currentStepId, 'caregiver_response');
  assert.equal(journey.steps[4].unlocked, true);
  assert.equal(journey.steps[5].unlocked, false);

  // Simulated caregiver response -> Step 6 unlocks, Step 7 remains locked until Student Plan approved
  const respondedOutreach = {
    ...INITIAL_PARENT_OUTREACH[chidi.id],
    responseStatus: 'responded' as const,
    selectedChoiceCode: '4' as const,
    selectedReasonLabel: 'Difficulty understanding lessons',
    respondedDate: '2026-12-26',
  };
  wf = recordSimulatedParentReplyInWorkflow(wf, {
    reasonLabel: 'Difficulty understanding lessons',
    nowDate: '2026-12-26',
  });
  journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: respondedOutreach,
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.currentStepId, 'student_support_plan');
  assert.equal(journey.steps[5].unlocked, true);
  assert.equal(journey.steps[6].unlocked, false);

  // Generate & approve Student Plan -> Step 7 unlocks, Step 8 remains locked until meeting + follow-up
  wf = applyStudentSupportOutput(
    wf,
    {
      studentCheckInScript: 'Hi Chidi!',
      strengthsToAffirm: ['Curiosity'],
      learningSupports: ['Guided examples'],
      twoWeekGoal: 'Finish 2 practice sets.',
      studentFriendlyNote: 'We are here to help.',
      privacyVerified: true,
      generatedAt: '2026-12-26T11:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-26'
  );
  wf = approveStudentPlan(wf, 'Ms. Adeyemi', '', '2026-12-26');
  journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: respondedOutreach,
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.currentStepId, 'schedule_meeting');
  assert.equal(journey.steps[6].unlocked, true);
  assert.equal(journey.steps[7].unlocked, false);

  // Confirming "no meeting needed" does NOT complete the Meeting Scheduled endpoint
  const declinedWf = confirmTeacherMeeting(
    wf,
    {
      status: 'declined_not_needed',
      channel: 'no_meeting_needed',
      scheduledDate: '',
      scheduledTime: '',
      agendaNote: '',
      confirmedBy: 'Ms. Adeyemi',
    },
    '2026-12-26'
  );
  const declinedJourney = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: declinedWf,
    outreach: respondedOutreach,
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(declinedJourney.steps[7].unlocked, false);
  assert.equal(declinedJourney.currentStepId, 'schedule_meeting');

  // Confirming a valid meeting date, time, channel, and teacher unlocks Step 8 (Meeting Scheduled)
  wf = confirmTeacherMeeting(
    wf,
    {
      status: 'confirmed',
      channel: 'video',
      scheduledDate: '2026-12-29',
      scheduledTime: '15:30',
      agendaNote: 'Review math practice plan.',
      confirmedBy: 'Ms. Adeyemi',
      selectedOptionId: 'slot_tue_pm_video',
      selectedOptionLabel: '3. Tue afternoon (3:30–4:30 PM) · Video call',
    },
    '2026-12-26',
    { requireConfirmedBy: true }
  );
  journey = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: wf,
    outreach: respondedOutreach,
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  assert.equal(journey.currentStepId, 'meeting_scheduled_complete');
  assert.equal(journey.steps[7].unlocked, true);
  assert.equal(journey.steps[7].completed, true);
  assert.equal(journey.steps.every((s) => s.unlocked), true);
  assert.equal(journey.steps[7].shortLabel, 'Meeting Scheduled');
});

test('AW-10. splitFeaturedAndRemainingStudents highlights 2 featured demo students while retaining the entire roster', () => {
  const { featured, remaining } = splitFeaturedAndRemainingStudents(INITIAL_STUDENTS);
  assert.equal(featured.length, 2);
  assert.deepEqual(
    featured.map((s) => s.id),
    ['STU-102', 'STU-101']
  );
  assert.equal(featured.length + remaining.length, INITIAL_STUDENTS.length);
});

test('AW-11. Shared meeting options map the 3rd option identically across draft, reply preference, and Step 7 schedule while keeping concern separate', () => {
  const thirdOption = CAREGIVER_MEETING_OPTIONS[2];
  assert.equal(thirdOption.code, '3');
  assert.equal(thirdOption.id, 'slot_tue_pm_video');
  assert.equal(thirdOption.dayLabel, 'Tuesday');
  assert.equal(thirdOption.defaultChannel, 'video');
  assert.equal(getMeetingOptionById(thirdOption.id)?.code, '3');
  assert.equal(getMeetingOptionByCode('3')?.id, thirdOption.id);

  // Idempotent canonical enforcement strips AI-invented numbered lists
  const aiHallucinatedDraft = [
    'Hello Mr. Okafor, we would love to check in about Chidi.',
    'Please reply 1-7 to tell us the reason for absence:',
    '1. Monday morning',
    '2. Illness at home',
    '3. Financial hardship',
  ].join('\n');
  const once = enforceCanonicalMeetingOptionsInDraft(aiHallucinatedDraft);
  const twice = enforceCanonicalMeetingOptionsInDraft(once);
  assert.equal(once, twice);
  assert.ok(!/Financial hardship/i.test(once));
  assert.ok(once.includes(formatMeetingOptionsForMessage()));
  assert.ok(once.includes(`3. ${thirdOption.label}`));

  // Meeting preference stays strictly separate from concern reason code/label
  const meetingPreference = buildMeetingPreferenceFromOption(thirdOption, 'Prefer captions');
  assert.equal(meetingPreference.selectedOptionId, 'slot_tue_pm_video');
  assert.equal(meetingPreference.selectedOptionCode, '3');
  assert.equal(meetingPreference.preferredChannel, 'video');
  assert.equal(meetingPreference.preferredDays, 'Tuesday');
  assert.equal(meetingPreference.languageOrAccessNote, 'Prefer captions');

  const resolvedDate = resolveNextDateForWeekday(thirdOption.weekdayIndex, '2026-12-25');
  assert.equal(new Date(`${resolvedDate}T12:00:00`).getDay(), 2); // Tuesday

  // Concern reason '4' (Difficulty understanding lessons) must not overwrite meeting option '3'
  const combinedOutreach = {
    ...INITIAL_PARENT_OUTREACH[chidi.id],
    responseStatus: 'responded' as const,
    selectedChoiceCode: '4' as const,
    selectedReasonLabel: 'Difficulty understanding lessons',
    meetingPreference,
    respondedDate: '2026-12-26',
  };
  assert.equal(combinedOutreach.selectedChoiceCode, '4');
  assert.equal(combinedOutreach.meetingPreference.selectedOptionCode, '3');
});

test('AW-12. Blank or whitespace-only approving teacher name is rejected across outreach, student plan, parent summary, and meeting confirmation', () => {
  let wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });

  assert.throws(
    () => approveTeacherOutreach(wf, 'Hello caregiver.', '', '2026-12-25', ''),
    /approving teacher's name/i
  );
  assert.throws(
    () => approveTeacherOutreach(wf, 'Hello caregiver.', '', '2026-12-25', '   '),
    /approving teacher's name/i
  );

  // Valid approval trims whitespace and writes exact identity to audit trail
  wf = approveTeacherOutreach(wf, 'Hello caregiver.', 'Checked register', '2026-12-25', '  Ms. Adeyemi  ');
  assert.equal(wf.teacherApproval.reviewerName, 'Ms. Adeyemi');
  assert.match(wf.events[wf.events.length - 1].summary, /Ms\. Adeyemi/);

  // Student plan blank reviewer rejected
  wf = applyStudentSupportOutput(
    wf,
    {
      studentCheckInScript: 'Hi Chidi, let us review together.',
      strengthsToAffirm: ['Strong effort'],
      learningSupports: ['Guided practice'],
      twoWeekGoal: 'Finish two practice sets.',
      studentFriendlyNote: 'You are supported.',
      privacyVerified: true,
      generatedAt: '2026-12-26T10:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-26'
  );
  assert.throws(
    () => approveStudentPlan(wf, '   ', '', '2026-12-26'),
    /approving teacher's name/i
  );

  // Parent reply summary blank reviewer rejected
  wf = applyParentPartnershipOutput(
    wf,
    {
      empatheticAcknowledgment: 'Thank you for sharing.',
      contextSynthesis: 'Caregiver shared pacing context.',
      meetingAgendaSuggestion: 'Review study steps.',
      recommendedFollowUpWindow: 'Within 2 school days',
      generatedAt: '2026-12-26T11:00:00.000Z',
      model: 'gemini-helium',
    },
    'handle_response',
    '2026-12-26'
  );
  assert.throws(
    () => approveParentReplySummary(wf, '', '', '2026-12-26'),
    /approving teacher's name/i
  );

  // Meeting confirmation with requireConfirmedBy rejects empty/whitespace teacher
  assert.throws(
    () =>
      confirmTeacherMeeting(
        wf,
        {
          status: 'confirmed',
          channel: 'video',
          scheduledDate: '2026-12-29',
          scheduledTime: '15:30',
          agendaNote: 'Check in',
          confirmedBy: '   ',
        },
        '2026-12-26',
        { requireConfirmedBy: true }
      ),
    /confirming teacher's name/i
  );
});

test('AW-13. Incomplete student support plans are rejected, and validated fallback draft is honestly labeled non-AI', () => {
  const wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });

  // Incomplete plan fails validation and cannot be approved
  const incompletePlan = {
    studentCheckInScript: 'Hi Chidi',
    strengthsToAffirm: [],
    learningSupports: ['Check-in'],
    twoWeekGoal: '',
    studentFriendlyNote: 'Keep going',
    privacyVerified: true,
    generatedAt: '2026-12-26T10:00:00.000Z',
    model: 'gemini-helium',
  };
  assert.equal(isValidStudentPlan(incompletePlan), false);
  assert.throws(
    () =>
      approveStudentPlan(
        { ...wf, studentPlan: incompletePlan },
        'Ms. Adeyemi',
        '',
        '2026-12-26'
      ),
    /valid student support plan/i
  );

  // Fallback draft is valid, clearly flagged non-AI, and records honest audit entry on approval
  const fallback = buildValidatedFallbackStudentPlan({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowISO: '2026-12-26T12:00:00.000Z',
  });
  assert.equal(fallback.isFallbackDraft, true);
  assert.equal(fallback.model, 'Fallback Draft (Not AI-Generated)');
  assert.equal(isValidStudentPlan(fallback), true);

  let updated = applyStudentSupportOutput(wf, fallback, '2026-12-26');
  updated = approveStudentPlan(updated, 'Mr. Bello', 'Reviewed fallback draft', '2026-12-26');
  assert.equal(updated.studentPlanApproval?.status, 'approved');
  assert.match(updated.events[updated.events.length - 1].summary, /non-AI fallback draft/i);
  assert.match(updated.events[updated.events.length - 1].summary, /Mr\. Bello/);
});

test('AW-14. Amina Yusuf (STU-101) complete guided journey carries pre-seeded Option 3 preference to Meeting Scheduled and persists across storage normalization', () => {
  const amina = INITIAL_STUDENTS.find((s) => s.id === 'STU-101')!;
  const aminaOutreach = INITIAL_PARENT_OUTREACH[amina.id];
  assert.equal(aminaOutreach.responseStatus, 'responded');
  assert.equal(aminaOutreach.meetingPreference?.selectedOptionCode, '3');
  assert.equal(aminaOutreach.meetingPreference?.selectedOptionId, 'slot_tue_pm_video');

  let wf = ensureWorkflowState({
    student: amina,
    warning: warningsByStudent[amina.id],
    outreach: aminaOutreach,
    teacherCase: INITIAL_TEACHER_CASES[amina.id],
    nowDate: '2026-12-26',
  });
  wf = acknowledgeWarningEvidence(wf, '2026-12-26');
  wf = applyTeacherSupportOutput(
    wf,
    {
      briefSummary: 'Amina shows a recent attendance dip while maintaining passing work.',
      keySignals: ['Attendance down vs baseline'],
      recommendedClassroomActions: ['Warm check-in and share notes'],
      parentEngagementRationale: 'Coordinate attendance support.',
      suggestedOutreachDraft: 'Hello Mrs. Yusuf, checking in warmly.',
      checkInPriority: 'soon',
      generatedAt: '2026-12-26T10:00:00.000Z',
      model: 'gemini-helium',
    },
    '2026-12-26'
  );
  wf = approveTeacherOutreach(
    wf,
    'Hello Mrs. Yusuf, checking in warmly about Amina.',
    'Verified attendance log.',
    '2026-12-26',
    'Mrs. Osei'
  );

  const fallbackPlan = buildValidatedFallbackStudentPlan({
    student: amina,
    warning: warningsByStudent[amina.id],
    outreach: aminaOutreach,
    teacherCase: INITIAL_TEACHER_CASES[amina.id],
  });
  wf = applyStudentSupportOutput(wf, fallbackPlan, '2026-12-26');
  wf = approveStudentPlan(wf, 'Mrs. Osei', 'Looks supportive', '2026-12-26');

  // Schedule meeting carrying Option 3 preference
  const tuesdayDate = resolveNextDateForWeekday(
    CAREGIVER_MEETING_OPTIONS[2].weekdayIndex,
    '2026-12-26'
  );
  wf = confirmTeacherMeeting(
    wf,
    {
      status: 'confirmed',
      channel: CAREGIVER_MEETING_OPTIONS[2].defaultChannel,
      scheduledDate: tuesdayDate,
      scheduledTime: CAREGIVER_MEETING_OPTIONS[2].suggestedTime24h,
      agendaNote: 'Coordinate calm return routine.',
      confirmedBy: 'Mrs. Osei',
      selectedOptionId: aminaOutreach.meetingPreference!.selectedOptionId,
      selectedOptionLabel: aminaOutreach.meetingPreference!.selectedOptionLabel,
    },
    '2026-12-26',
    { requireConfirmedBy: true }
  );

  assert.equal(isValidScheduledMeeting(wf.confirmedMeeting), true);
  assert.equal(wf.stage, 'meeting_scheduled');
  assert.equal(wf.confirmedMeeting?.confirmedBy, 'Mrs. Osei');
  assert.equal(wf.confirmedMeeting?.selectedOptionId, 'slot_tue_pm_video');

  // Verify persistence normalization retains new fields intact
  const normalized = normalizePersistedNovaState({
    students: INITIAL_STUDENTS,
    thresholds: DEFAULT_THRESHOLDS,
    parentOutreach: INITIAL_PARENT_OUTREACH,
    teacherCases: INITIAL_TEACHER_CASES,
    agentWorkflows: { [amina.id]: wf },
  });
  assert.ok(normalized?.agentWorkflows);
  const persistedWf = normalized.agentWorkflows[amina.id];
  assert.ok(persistedWf);
  assert.equal(persistedWf.confirmedMeeting?.confirmedBy, 'Mrs. Osei');
  assert.equal(persistedWf.confirmedMeeting?.selectedOptionId, 'slot_tue_pm_video');
  assert.equal(persistedWf.confirmedMeeting?.scheduledDate, tuesdayDate);
  assert.equal(persistedWf.studentPlan?.isFallbackDraft, true);

  // Render Step 8 confirmation screen and assert exact copy & absence of "Resolved" / "On Track / Improving"
  const finalJourney = computeGuidedJourneySteps({
    student: amina,
    warning: warningsByStudent[amina.id],
    workflow: persistedWf,
    outreach: aminaOutreach,
    teacherCase: INITIAL_TEACHER_CASES[amina.id],
  });
  assert.equal(finalJourney.currentStepId, 'meeting_scheduled_complete');
  assert.equal(finalJourney.steps[7].completed, true);

  const html = renderToStaticMarkup(
    React.createElement(AgentWorkflowView, {
      students: INITIAL_STUDENTS,
      warningsByStudent,
      parentOutreach: INITIAL_PARENT_OUTREACH,
      teacherCases: INITIAL_TEACHER_CASES,
      agentWorkflows: { [amina.id]: persistedWf },
      selectedStudentId: amina.id,
      privacyRole: 'assigned_teacher',
      onChangePrivacyRole: () => {},
      onSelectStudentId: () => {},
      onUpdateWorkflow: () => {},
      onResolveTeacherCase: () => {},
      onInspectStudent: () => {},
      onOpenParentDemo: () => {},
      onRestartDemo: () => {},
    })
  );
  assert.match(html, /Meeting Scheduled for Amina Yusuf/);
  assert.match(html, /Mrs\. Osei/);
  assert.match(html, /Tue afternoon \(3:30–4:30 PM\) · Video call/);
  assert.match(html, /Restart Demo/);
  assert.ok(!/Mark Case Resolved/i.test(html));
  assert.ok(!/On Track \/ Improving/i.test(html));
});

test('AW-15. Restart Demo state returns cleanly to Step 1 and audit trail records exact approver and meeting details', () => {
  // Simulate completing Chidi then resetting workflow state cleanly
  let wf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
    nowDate: '2026-12-25',
  });
  wf = approveTeacherOutreach(wf, 'Hello Mr. Okafor.', '', '2026-12-25', 'Ms. Adeyemi');
  wf = confirmTeacherMeeting(
    wf,
    {
      status: 'confirmed',
      channel: 'phone',
      scheduledDate: '2026-12-30',
      scheduledTime: '16:00',
      agendaNote: 'Check-in call',
      confirmedBy: 'Mr. Bello',
      selectedOptionId: 'slot_wed_pm_phone',
      selectedOptionLabel: '4. Wed afternoon (4:00–5:00 PM) · Phone call',
    },
    '2026-12-26',
    { requireConfirmedBy: true }
  );

  // Audit trail captures exact approver and meeting details without overwriting prior history
  const summaries = wf.events.map((e) => e.summary).join(' | ');
  assert.match(summaries, /Ms\. Adeyemi/);
  assert.match(summaries, /Meeting Scheduled: Phone Call on 2026-12-30 at 16:00/);
  assert.match(summaries, /Mr\. Bello/);

  // Fresh reset state represents Restart Demo (no approved outreach, no scheduled meeting)
  const freshWf = ensureWorkflowState({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: undefined,
    nowDate: '2026-12-27',
  });
  const freshJourney = computeGuidedJourneySteps({
    student: chidi,
    warning: warningsByStudent[chidi.id],
    workflow: freshWf,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: undefined,
  });
  assert.equal(freshWf.stage, 'detected');
  assert.equal(freshWf.teacherApproval.status, 'pending');
  assert.equal(freshWf.confirmedMeeting, null);
  assert.equal(freshJourney.steps[0].unlocked, true);
  assert.equal(freshJourney.steps[2].unlocked, false);
  assert.equal(freshJourney.steps[7].unlocked, false);
});

