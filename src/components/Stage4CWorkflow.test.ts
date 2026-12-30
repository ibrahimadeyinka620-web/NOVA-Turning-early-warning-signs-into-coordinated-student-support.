import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_THRESHOLDS,
  INITIAL_PARENT_OUTREACH,
  INITIAL_STUDENTS,
  INITIAL_TEACHER_CASES,
  PERIOD_LABELS,
} from '../data/sampleStudents';
import { StudentRecord, TeacherSupportCase } from '../types/nova';
import { detectAllWarnings, evaluateStudentWarning } from '../utils/warningEngine';
import {
  computeDashboardRosterCounts,
  OverviewDashboard,
} from './OverviewDashboard';
import {
  formatLimitedHistoryCell,
  StudentRecordsView,
} from './StudentRecordsView';
import {
  buildActionableSupportCases,
  filterActionableSupportCases,
  TeacherSupportListView,
} from './TeacherSupportListView';

function makeStudent(
  id: string,
  name: string,
  attDays: Array<number | null>,
  scores: Array<number | null>,
  enrollmentStatus: 'continuing' | 'newly_enrolled' = 'continuing'
): StudentRecord {
  return {
    id,
    name,
    className: 'Grade 7B',
    guardianName: `Caregiver of ${name}`,
    enrollmentStatus,
    primarySubject: 'Mathematics',
    attendanceObservations: attDays.map((d, i) => ({
      period: PERIOD_LABELS[i],
      schoolDaysOpen: 10,
      daysPresent: d,
    })),
    assessmentObservations: scores.map((s, i) => ({
      period: PERIOD_LABELS[i],
      subject: 'Mathematics',
      score: s,
      difficulty: 'standard',
    })),
    attendanceHistory: attDays.map((d, i) => ({
      period: PERIOD_LABELS[i],
      value: d === null ? null : d * 10,
    })),
    assessmentHistory: scores.map((s, i) => ({
      period: PERIOD_LABELS[i],
      value: s,
    })),
  };
}

test('4C-1, 4C-2 & 4C-3. OverviewDashboard distinguishes newly enrolled students from continuing students with incomplete records', () => {
  const newStudent = makeStudent(
    'DASH-1',
    'New Student',
    [null, null, null, 9.5, 9.5],
    [null, null, null, 76, 78],
    'newly_enrolled'
  );
  const continuingIncomplete = makeStudent(
    'DASH-2',
    'Continuing Incomplete',
    [null, null, null, 9.5, 9.5],
    [80, 81, 80, 82, 81],
    'continuing'
  );
  const continuingComplete = makeStudent(
    'DASH-3',
    'Continuing Complete',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [85, 86, 85, 87, 86],
    'continuing'
  );

  const students = [newStudent, continuingIncomplete, continuingComplete];
  const warnings = detectAllWarnings(students, DEFAULT_THRESHOLDS, '2026-12-25');
  const counts = computeDashboardRosterCounts(students, warnings);

  assert.equal(counts.totalStudents, 3);
  assert.equal(counts.newlyEnrolledCount, 1);
  assert.equal(counts.incompleteRecordCount, 2);
  assert.equal(counts.continuingIncompleteCount, 1);

  const html = renderToStaticMarkup(
    React.createElement(OverviewDashboard, {
      students,
      warnings,
      parentOutreach: {},
      teacherCases: {},
      onNavigate: () => {},
      onInspectStudent: () => {},
    })
  );

  assert.match(html, /1 newly enrolled/);
  assert.match(html, /1 continuing with incomplete records/);
  assert.ok(!html.includes('2 newly enrolled'));
});

test('4C-4, 4C-5 & 4C-6. StudentRecordsView shows "No records yet" for all-missing domains while preserving genuine 0%', () => {
  assert.equal(formatLimitedHistoryCell(null), 'No records yet');
  assert.equal(formatLimitedHistoryCell(0), 'Latest 0% (limited history)');
  assert.equal(formatLimitedHistoryCell(72), 'Latest 72% (limited history)');

  const noAtt = makeStudent(
    'REC-1',
    'No Attendance Student',
    [null, null, null, null, null],
    [80, 81, 82, 80, 81]
  );
  const noAcad = makeStudent(
    'REC-2',
    'No Academic Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [null, null, null, null, null]
  );
  const genuineZeroLimited = makeStudent(
    'REC-3',
    'Zero Limited Student',
    [null, null, null, null, 0],
    [null, null, null, null, 0]
  );

  const students = [noAtt, noAcad, genuineZeroLimited];
  const warnings = detectAllWarnings(students, DEFAULT_THRESHOLDS, '2026-12-25');
  const warningsByStudent = Object.fromEntries(warnings.map((w) => [w.studentId, w]));

  const html = renderToStaticMarkup(
    React.createElement(StudentRecordsView, {
      students,
      thresholds: DEFAULT_THRESHOLDS,
      warningsByStudent,
      onSelectStudent: () => {},
      onOpenCsvModal: () => {},
    })
  );

  assert.ok(!html.includes('—%'));
  assert.match(html, /No records yet/);
  assert.match(html, /Latest 0% \(limited history\)/);
});

test('4C-7, 4C-8, 4C-9 & 4C-10. TeacherSupportListView does not auto-resolve new recovery warnings while preserving saved resolved cases, filters, and history', () => {
  const newRecoveryStudent = makeStudent(
    'REC-NEW',
    'New Recovery Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [82, 81, 64, 71, 79]
  );
  const decliningStudent = makeStudent(
    'DEC-1',
    'Declining Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [88, 86, 80, 74, 68]
  );
  const samuel = INITIAL_STUDENTS.find((s) => s.id === 'STU-106')!;

  const students = [newRecoveryStudent, decliningStudent, samuel];
  const warnings = detectAllWarnings(students, DEFAULT_THRESHOLDS, '2026-12-25');

  const recWarning = warnings.find((w) => w.studentId === 'REC-NEW')!;
  assert.equal(recWarning.classification, 'recovery_observed');
  assert.equal(recWarning.reviewPriority, 'routine_monitoring');

  // Saved teacher cases include STU-106 (resolved with history), but NOT REC-NEW
  const teacherCases: Record<string, TeacherSupportCase> = {
    'STU-106': INITIAL_TEACHER_CASES['STU-106'],
  };

  const actionable = buildActionableSupportCases(
    warnings,
    INITIAL_PARENT_OUTREACH,
    teacherCases
  );

  const recCase = actionable.find((c) => c.warning.studentId === 'REC-NEW')!;
  assert.equal(
    recCase.teacherCase.followUpStatus,
    'unreviewed',
    'New recovery_observed warning must remain unreviewed until a teacher acts'
  );

  const samuelCase = actionable.find((c) => c.warning.studentId === 'STU-106')!;
  assert.equal(
    samuelCase.teacherCase.followUpStatus,
    'resolved',
    'Previously saved resolved case must stay resolved'
  );
  assert.ok(samuelCase.teacherCase.history.length >= 2);

  // Filters work cleanly: ACTIVE includes new unreviewed recovery & unreviewed decline, excludes saved resolved
  const active = filterActionableSupportCases(actionable, 'ACTIVE');
  assert.deepEqual(
    active.map((a) => a.warning.studentId).sort(),
    ['DEC-1', 'REC-NEW']
  );

  const resolved = filterActionableSupportCases(actionable, 'resolved');
  assert.deepEqual(
    resolved.map((a) => a.warning.studentId),
    ['STU-106']
  );

  // Explicit teacher resolution moves REC-NEW to resolved and preserves history
  const resolvedTeacherCases: Record<string, TeacherSupportCase> = {
    ...teacherCases,
    'REC-NEW': {
      studentId: 'REC-NEW',
      followUpStatus: 'resolved',
      supportAction: 'Checked in with student; progress confirmed.',
      contextualNote: 'Teacher verified stability.',
      updatedAt: '2026-12-25',
      history: [
        {
          date: '2026-12-25',
          classificationLabel: recWarning.signalLabel,
          priorityLabel: recWarning.priorityLabel,
          summary: 'Checked in with student; progress confirmed.',
        },
      ],
    },
  };
  const afterResolve = buildActionableSupportCases(
    warnings,
    INITIAL_PARENT_OUTREACH,
    resolvedTeacherCases
  );
  assert.equal(
    filterActionableSupportCases(afterResolve, 'resolved').length,
    2
  );
  assert.equal(
    filterActionableSupportCases(afterResolve, 'ACTIVE').map((c) => c.warning.studentId).join(','),
    'DEC-1'
  );

  // UI distinguishes Recovery observed / Routine monitoring from Resolved while unreviewed
  const html = renderToStaticMarkup(
    React.createElement(TeacherSupportListView, {
      warnings: [evaluateStudentWarning(newRecoveryStudent, DEFAULT_THRESHOLDS, '2026-12-25')!],
      parentOutreach: {},
      teacherCases: {},
      privacyRole: 'assigned_teacher',
      onChangePrivacyRole: () => {},
      onUpdateTeacherCase: () => {},
      onInspectStudent: () => {},
      onOpenParentDemo: () => {},
    })
  );
  assert.match(html, /Recovery observed/);
  assert.match(html, /Routine monitoring/);
  assert.match(html, /Unreviewed/);
  assert.match(html, /awaiting|mark resolved once teacher follow-up is complete/i);
});
