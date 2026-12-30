import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_THRESHOLDS, PERIOD_LABELS } from '../data/sampleStudents';
import { StudentRecord } from '../types/nova';
import { evaluateStudentWarning } from '../utils/warningEngine';
import { EarlyWarningsView } from './EarlyWarningsView';

test('EarlyWarningsView card renders all explanation fields, exclusions, holiday adjustments, and elevated difficulty context', () => {
  const student: StudentRecord = {
    id: 'UI-4B-1',
    name: 'Zainab Bello',
    className: 'Grade 7B',
    guardianName: 'Mrs. Bello',
    enrollmentStatus: 'continuing',
    primarySubject: 'Mathematics',
    attendanceObservations: [
      { period: PERIOD_LABELS[0], schoolDaysOpen: 10, daysPresent: 10 },
      {
        period: PERIOD_LABELS[1],
        schoolDaysOpen: 9,
        daysPresent: 8.5,
        holidayNote: '1 public holiday excluded',
      },
      { period: PERIOD_LABELS[2], schoolDaysOpen: 10, daysPresent: 8.5 },
      { period: PERIOD_LABELS[3], schoolDaysOpen: 10, daysPresent: 7.5 },
      {
        period: PERIOD_LABELS[4],
        schoolDaysOpen: 10,
        daysPresent: null,
        holidayNote: 'Register unrecorded (NA)',
      },
    ],
    assessmentObservations: [
      { period: PERIOD_LABELS[0], subject: 'Mathematics', score: 88, difficulty: 'standard' },
      { period: PERIOD_LABELS[1], subject: 'Mathematics', score: 86, difficulty: 'standard' },
      {
        period: PERIOD_LABELS[2],
        subject: 'Mathematics',
        score: 76,
        difficulty: 'elevated',
        curriculumNote: 'Mid-term algebra benchmark',
      },
      { period: PERIOD_LABELS[3], subject: 'Mathematics', score: 72, difficulty: 'standard' },
      { period: PERIOD_LABELS[4], subject: 'Mathematics', score: 66, difficulty: 'standard' },
    ],
    attendanceHistory: [
      { period: PERIOD_LABELS[0], value: 100 },
      { period: PERIOD_LABELS[1], value: 94.4 },
      { period: PERIOD_LABELS[2], value: 85 },
      { period: PERIOD_LABELS[3], value: 75 },
      { period: PERIOD_LABELS[4], value: null },
    ],
    assessmentHistory: [
      { period: PERIOD_LABELS[0], value: 88 },
      { period: PERIOD_LABELS[1], value: 86 },
      { period: PERIOD_LABELS[2], value: 76 },
      { period: PERIOD_LABELS[3], value: 72 },
      { period: PERIOD_LABELS[4], value: 66 },
    ],
  };

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);

  const html = renderToStaticMarkup(
    React.createElement(EarlyWarningsView, {
      warnings: [warning],
      totalStudents: 1,
      thresholds: DEFAULT_THRESHOLDS,
      onUpdateThresholds: () => {},
      onInspectStudent: () => {},
      onOpenSupportList: () => {},
      onOpenParentDemo: () => {},
    })
  );

  // Core card labels & values
  assert.match(html, /Zainab Bello \(Grade 7B\)/);
  assert.match(html, /Both attendance and academic trends changed/);
  assert.match(html, /Observation period/);
  assert.match(html, /Attendance: Weeks 5-6 to Weeks 7-8 · Mathematics: Weeks 7-8 to Weeks 9-10/);
  assert.match(html, /Direction of change/);
  assert.match(html, /Historical baseline/);
  assert.match(html, /Recent measurement/);

  // Data sufficiency, exclusions, holidays & elevated assessment difficulty are visibly surfaced in the UI
  assert.match(html, /4 recorded periods; 1 unrecorded excluded \(not counted as zero\); 2 holiday-adjusted calendar window\(s\)/);
  assert.match(html, /Context notes:/);
  assert.match(html, /Attendance: 1 public holiday excluded/);
  assert.match(html, /Register unrecorded \(NA\)/);
  assert.match(html, /Mathematics: Elevated difficulty accounted for \(\+4 pt normalization\): Mid-term algebra benchmark/);
  assert.match(html, /Suggested next step/);
});
