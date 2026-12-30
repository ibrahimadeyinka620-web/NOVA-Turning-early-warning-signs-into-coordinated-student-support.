import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeCaregiverSummaryForStudent,
  getAgentSchema,
  runNovaAgent,
  validateAgentOutput,
  validateAgentRunRequest,
} from './orchestrator.ts';
import {
  CAREGIVER_MEETING_OPTIONS,
  formatMeetingOptionsForMessage,
} from '../../src/data/meetingOptions.ts';

test('SRV-1. validateAgentRunRequest rejects invalid agent IDs, missing context, and missing parent mode', () => {
  assert.equal(validateAgentRunRequest(null).ok, false);
  assert.equal(validateAgentRunRequest({ agentId: 'unknown' }).ok, false);
  assert.equal(
    validateAgentRunRequest({ agentId: 'parent_partnership', student: {}, warning: {} }).ok,
    false
  );
  assert.equal(
    validateAgentRunRequest({
      agentId: 'teacher_support',
      student: { id: 'STU-102', name: 'Chidi Okafor' },
      warning: { signalLabel: 'Both changed' },
    }).ok,
    true
  );
});

test('SRV-2. buildSafeCaregiverSummaryForStudent redacts sensitive family reasons and private notes', () => {
  const result = buildSafeCaregiverSummaryForStudent({
    responseStatus: 'responded',
    selectedChoiceCode: '2',
    selectedReasonLabel: 'School fees or financial difficulty',
    parentNote: 'Delayed salary this month.',
  });
  assert.ok(!/salary|fee|financial/i.test(result));
  assert.match(result, /withheld for privacy/i);
});

test('SRV-3. getAgentSchema defines strict JSON schemas for all 3 specialized agents', () => {
  const teacherSchema = getAgentSchema('teacher_support');
  const studentSchema = getAgentSchema('student_support');
  const parentDraftSchema = getAgentSchema('parent_partnership', 'draft_outreach');
  const parentReplySchema = getAgentSchema('parent_partnership', 'handle_response');

  assert.equal(teacherSchema.type, 'object');
  assert.ok(teacherSchema.required.includes('suggestedOutreachDraft'));
  assert.ok(studentSchema.required.includes('studentCheckInScript'));
  assert.ok(parentDraftSchema.required.includes('outreachMessageDraft'));
  assert.ok(parentReplySchema.required.includes('empatheticAcknowledgment'));
});

test('SRV-4. runNovaAgent surfaces an explicit 503 error when GEMINI_API_KEY is missing (never fakes model output)', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const res = await runNovaAgent({
      agentId: 'teacher_support',
      student: {
        id: 'STU-102',
        name: 'Chidi Okafor',
        className: 'Grade 7B',
        guardianName: 'Mr. Emeka Okafor',
        primarySubject: 'Mathematics',
        enrollmentStatus: 'continuing',
      },
      warning: {
        signalLabel: 'Both changed',
        priorityLabel: 'Prompt review',
        observationPeriod: 'Weeks 7-10',
        directionOfChange: 'Declining',
        attendanceEvidence: 'Attendance down 18 pts',
        academicEvidence: 'Math down 22 pts',
        dataSufficiencyLabel: '5/5 recorded',
        detectionReason: 'Sustained shift',
        isPassing: false,
        currentScore: 58,
        currentAttendance: 70,
      },
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.status, 503);
      assert.equal(res.error.code, 'GEMINI_KEY_MISSING');
    }
  } finally {
    if (previousKey !== undefined) {
      process.env.GEMINI_API_KEY = previousKey;
    }
  }
});

test('SRV-5. validateAgentRunRequest normalizes optional fields, numeric strings, and canonical meetingPreference metadata', () => {
  const third = CAREGIVER_MEETING_OPTIONS[2];
  const res = validateAgentRunRequest({
    agentId: 'student_support',
    student: {
      id: 'STU-101',
      name: 'Amina Yusuf',
    },
    warning: {
      currentScore: '74.5',
      currentAttendance: null,
    },
    caregiverContext: {
      responseStatus: 'responded',
      selectedChoiceCode: '4',
      selectedReasonLabel: 'Difficulty understanding lessons',
      meetingPreference: {
        requested: true,
        preferredChannel: 'invalid_channel',
        preferredDays: third.dayLabel,
        preferredTimeWindow: third.timeWindow,
        languageOrAccessNote: 'English',
        selectedOptionId: third.id,
        selectedOptionCode: third.code,
        selectedOptionLabel: `${third.code}. ${third.label}`,
      },
    },
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.warning.currentScore, 74.5);
    assert.equal(res.value.warning.currentAttendance, null);
    assert.equal(res.value.student.primarySubject, 'Core Subject');
    assert.equal(res.value.caregiverContext?.meetingPreference?.preferredChannel, 'phone');
    assert.equal(res.value.caregiverContext?.meetingPreference?.selectedOptionId, third.id);
    assert.equal(res.value.caregiverContext?.meetingPreference?.selectedOptionCode, '3');
  }
});

test('SRV-6. validateAgentOutput accepts complete student_support output and rejects incomplete output', () => {
  const valid = validateAgentOutput('student_support', undefined, {
    studentCheckInScript: 'Hi Chidi, how has Mathematics felt this week?',
    strengthsToAffirm: ['Strong baseline effort', 'Thoughtful questions'],
    learningSupports: ['Worked examples', 'Brief 1:1 check-in', 'Study checklist'],
    twoWeekGoal: 'Complete two guided practice sets with confidence.',
    studentFriendlyNote: 'We are here to support you step by step.',
  });
  assert.equal(valid.ok, true);

  const invalid = validateAgentOutput('student_support', undefined, {
    studentCheckInScript: 'Hi Chidi',
    strengthsToAffirm: [],
    learningSupports: ['Worked examples'],
    twoWeekGoal: '',
    studentFriendlyNote: 'Keep trying.',
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.error.status, 502);
    assert.equal(invalid.error.code, 'INCOMPLETE_MODEL_OUTPUT');
  }
});

test('SRV-7. validateAgentOutput strips AI-invented 1-7 lists and enforces canonical meeting options on outreach drafts', () => {
  const canonicalMenu = formatMeetingOptionsForMessage();
  const teacherOut = validateAgentOutput('teacher_support', undefined, {
    briefSummary: 'Attendance and Mathematics dipped recently.',
    keySignals: ['Attendance down'],
    recommendedClassroomActions: ['Quiet check-in'],
    parentEngagementRationale: 'Collaborative check-in helps.',
    suggestedOutreachDraft:
      'Hello Mr. Okafor, checking in warmly.\nReply 1-7 for reason:\n1. Illness\n2. Fees\n3. Work schedule',
    checkInPriority: 'prompt',
  });
  assert.equal(teacherOut.ok, true);
  if (teacherOut.ok) {
    const draft = String(teacherOut.value.suggestedOutreachDraft);
    assert.ok(!/Fees/i.test(draft));
    assert.ok(draft.includes(canonicalMenu));
  }

  const parentOut = validateAgentOutput('parent_partnership', 'draft_outreach', {
    outreachMessageDraft:
      'Hello Mrs. Yusuf, we would love to connect.\n1. Sat morning\n2. Sun afternoon',
    recommendedFollowUpWindow: 'Check in 3 school days',
  });
  assert.equal(parentOut.ok, true);
  if (parentOut.ok) {
    const draft = String(parentOut.value.outreachMessageDraft);
    assert.ok(!/Sat morning/i.test(draft));
    assert.ok(draft.includes(canonicalMenu));
  }
});
