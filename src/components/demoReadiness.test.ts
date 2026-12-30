import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_THRESHOLDS,
  INITIAL_PARENT_OUTREACH,
  INITIAL_STUDENTS,
  INITIAL_TEACHER_CASES,
} from '../data/sampleStudents';
import { runServerAgent } from '../utils/agentApi';
import {
  computeGuidedJourneySteps,
  ensureWorkflowState,
} from '../utils/agentWorkflow';
import { detectAllWarnings } from '../utils/warningEngine';
import { GUIDED_WORKFLOW_STAGES, LandingPage } from './LandingPage';
import {
  TEACHER_SUPPORT_LOADING_MESSAGES,
  TeacherSupportWorkspaceSection,
} from './TeacherSupportWorkspaceSection';

const warnings = detectAllWarnings(INITIAL_STUDENTS, DEFAULT_THRESHOLDS);
const chidi = INITIAL_STUDENTS.find((s) => s.id === 'STU-102') ?? INITIAL_STUDENTS[0];
const chidiWarning = warnings.find((w) => w.studentId === chidi.id) ?? warnings[0];

test('DR-1. LandingPage hero communicates identity, core value, CTA, demo notices, and 8 canonical stages', () => {
  const html = renderToStaticMarkup(
    React.createElement(LandingPage, {
      students: INITIAL_STUDENTS,
      warnings,
      onEnterWorkspace: () => {},
      onInspectStudent: () => {},
      onStartGuidedDemo: () => {},
    })
  );

  assert.match(html, /NOVA — Early Student Support/);
  assert.match(
    html,
    /Identify students at risk early\. Coordinate teacher and caregiver support\. Turn warning signs into timely intervention\./
  );
  assert.match(html, /Start Guided Demo/);
  assert.match(html, /Fictional student records/i);
  assert.match(html, /All caregiver communications are simulated/i);
  assert.match(html, /8 guided stages/i);
  assert.ok(!/marks the case resolved/i.test(html));
  assert.ok(!/Follow-Up Tracking/i.test(html));

  // Verify exact 1:1 title alignment with computeGuidedJourneySteps
  const workflow = ensureWorkflowState({
    student: chidi,
    warning: chidiWarning,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });
  const journey = computeGuidedJourneySteps({
    student: chidi,
    warning: chidiWarning,
    workflow,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });

  assert.equal(GUIDED_WORKFLOW_STAGES.length, 8);
  assert.equal(journey.totalSteps, 8);
  assert.deepEqual(
    GUIDED_WORKFLOW_STAGES.map((s) => s.label),
    journey.steps.map((s) => s.title)
  );
});

test('DR-2. TeacherSupportWorkspaceSection displays honest indeterminate loading, rotating status text, and Cancel Request', () => {
  const workflow = ensureWorkflowState({
    student: chidi,
    warning: chidiWarning,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });

  const html = renderToStaticMarkup(
    React.createElement(TeacherSupportWorkspaceSection, {
      student: chidi,
      warning: chidiWarning,
      workflow,
      outreach: INITIAL_PARENT_OUTREACH[chidi.id],
      teacherCase: INITIAL_TEACHER_CASES[chidi.id],
      privacyRole: 'assigned_teacher',
      draftMessage: workflow.teacherApproval.approvedDraftMessage,
      onChangeDraftMessage: () => {},
      reviewerName: '',
      onChangeReviewerName: () => {},
      runningAgent: 'teacher_support',
      onRunAgent: async () => {},
      onInspectStudent: () => {},
      onProceedToApproval: () => {},
      onCancelAgentRun: () => {},
    })
  );

  assert.match(html, /role="status"/);
  assert.match(html, /nova-indeterminate-bar/);
  assert.match(html, /Analyzing student evidence\.\.\./);
  assert.match(html, /Cancel Request/);
  assert.match(html, /no percentage is shown/i);
  assert.deepEqual(TEACHER_SUPPORT_LOADING_MESSAGES, [
    'Analyzing student evidence...',
    'Preparing teacher recommendations...',
    'Organizing caregiver outreach...',
    'Finalizing the briefing...',
  ]);
  // Ensure no fabricated percentage appears in the loading state
  assert.ok(!/\b\d{1,3}% complete/i.test(html));
  assert.ok(!/aria-valuenow=/i.test(html));
});

test('DR-3. TeacherSupportWorkspaceSection displays inline error and Retry Teacher Support Agent button on failure', () => {
  const workflow = ensureWorkflowState({
    student: chidi,
    warning: chidiWarning,
    outreach: INITIAL_PARENT_OUTREACH[chidi.id],
    teacherCase: INITIAL_TEACHER_CASES[chidi.id],
  });

  const html = renderToStaticMarkup(
    React.createElement(TeacherSupportWorkspaceSection, {
      student: chidi,
      warning: chidiWarning,
      workflow,
      outreach: INITIAL_PARENT_OUTREACH[chidi.id],
      teacherCase: INITIAL_TEACHER_CASES[chidi.id],
      privacyRole: 'assigned_teacher',
      draftMessage: workflow.teacherApproval.approvedDraftMessage,
      onChangeDraftMessage: () => {},
      reviewerName: '',
      onChangeReviewerName: () => {},
      runningAgent: null,
      onRunAgent: async () => {},
      onInspectStudent: () => {},
      onProceedToApproval: () => {},
      agentError: {
        status: 504,
        code: 'TIMEOUT',
        error: 'The AI briefing took too long to respond.',
        hint: 'Retry to generate the briefing or continue by saving a Teacher Support Action.',
      },
      isTeacherSupportError: true,
    })
  );

  assert.match(html, /role="alert"/);
  assert.match(html, /The AI briefing took too long to respond\./);
  assert.match(html, /Retry Teacher Support Agent/);
});

test('DR-4. runServerAgent returns REQUEST_CANCELLED cleanly when aborted via AbortSignal', async () => {
  const originalFetch = globalThis.fetch;
  const controller = new AbortController();

  globalThis.fetch = async (_input, init) => {
    const signal = init?.signal;
    assert.ok(signal, 'fetch should receive the AbortSignal');
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
      controller.abort();
    });
  };

  try {
    const res = await runServerAgent({
      agentId: 'teacher_support',
      student: chidi,
      warning: chidiWarning,
      outreach: INITIAL_PARENT_OUTREACH[chidi.id],
      signal: controller.signal,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.code, 'REQUEST_CANCELLED');
      assert.equal(res.error.status, 0);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
