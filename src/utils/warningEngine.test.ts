import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THRESHOLDS,
  INITIAL_PARENT_OUTREACH,
  INITIAL_STUDENTS,
  PERIOD_LABELS,
} from '../data/sampleStudents';
import { StudentRecord } from '../types/nova';
import {
  analyzeStudentSignals,
  buildSimulatedOutreachMessage,
  computePeriodTrends,
  detectAllWarnings,
  evaluateStudentWarning,
  getLocalDateISO,
  getSuggestedNextStep,
} from './warningEngine';

function makeCustomStudent(
  id: string,
  name: string,
  attendanceDays: Array<number | null>,
  scores: Array<number | null>,
  opts?: {
    enrollmentStatus?: 'continuing' | 'newly_enrolled';
    subject?: string;
    schoolDays?: number[];
  }
): StudentRecord {
  const subject = opts?.subject ?? 'Mathematics';
  return {
    id,
    name,
    className: 'Grade 7B',
    guardianName: `Parent of ${name}`,
    enrollmentStatus: opts?.enrollmentStatus ?? 'continuing',
    primarySubject: subject,
    attendanceObservations: attendanceDays.map((d, i) => ({
      period: PERIOD_LABELS[i] ?? `Period ${i + 1}`,
      schoolDaysOpen: opts?.schoolDays?.[i] ?? 10,
      daysPresent: d,
    })),
    assessmentObservations: scores.map((s, i) => ({
      period: PERIOD_LABELS[i] ?? `Period ${i + 1}`,
      subject,
      score: s,
      difficulty: 'standard',
    })),
    attendanceHistory: attendanceDays.map((d, i) => ({
      period: PERIOD_LABELS[i] ?? `Period ${i + 1}`,
      value: d === null ? null : (d / (opts?.schoolDays?.[i] ?? 10)) * 100,
    })),
    assessmentHistory: scores.map((s, i) => ({
      period: PERIOD_LABELS[i] ?? `Period ${i + 1}`,
      value: s,
    })),
  };
}

// 1. Student with stable attendance and scores.
test('1. Student with stable attendance and scores produces no warning', () => {
  const grace = INITIAL_STUDENTS.find((s) => s.id === 'STU-107')!;
  const warning = evaluateStudentWarning(grace, DEFAULT_THRESHOLDS);
  assert.equal(warning, null);
});

// 2. Student with gradual academic decline but still passing.
test('2. Student with gradual academic decline while still passing is flagged respectfully', () => {
  const amina = INITIAL_STUDENTS.find((s) => s.id === 'STU-101')!;
  const warning = evaluateStudentWarning(amina, DEFAULT_THRESHOLDS);
  assert.ok(warning);
  assert.equal(warning.classification, 'both_changed');
  assert.equal(warning.isPassing, true);
  assert.ok((warning.currentScore ?? 0) >= DEFAULT_THRESHOLDS.passingScoreReference);
  assert.ok(warning.detectionReason.includes('above the 60% passing mark'));
  assert.ok(!warning.detectionReason.toLowerCase().includes('failure'));
  assert.ok(!warning.detectionReason.toLowerCase().includes('lazy'));
});

// 3. Student with sudden attendance change.
test('3. Student with sudden attendance change is detected cleanly', () => {
  const suddenStudent = makeCustomStudent(
    'TEST-3',
    'Sudden Shift Student',
    [9.5, 9.5, 9.5, 9.0, 6.5],
    [80, 81, 80, 82, 81]
  );
  const warning = evaluateStudentWarning(suddenStudent, DEFAULT_THRESHOLDS);
  assert.ok(warning);
  assert.equal(warning.classification, 'attendance_changed');
  assert.equal(warning.attendanceAnalysis.pattern, 'sudden_change');
  assert.equal(warning.academicAnalysis.isChanged, false);
});

// 4. Student with both academic and attendance changes.
test('4. Student with both academic and attendance changes gets prompt review priority', () => {
  const chidi = INITIAL_STUDENTS.find((s) => s.id === 'STU-102')!;
  const warning = evaluateStudentWarning(chidi, DEFAULT_THRESHOLDS);
  assert.ok(warning);
  assert.equal(warning.classification, 'both_changed');
  assert.equal(warning.reviewPriority, 'prompt_review_recommended');
  assert.ok(warning.attendanceEvidence.includes('Attendance'));
  assert.ok(warning.academicEvidence.includes('Mathematics'));
});

// 5. Student with insufficient historical data.
test('5. Student with insufficient historical data returns insufficient_data notice without false confidence', () => {
  const lucas = INITIAL_STUDENTS.find((s) => s.id === 'STU-112')!;
  const warning = evaluateStudentWarning(lucas, DEFAULT_THRESHOLDS);
  assert.ok(warning);
  assert.equal(warning.classification, 'insufficient_data');
  assert.equal(warning.signalLabel, 'Insufficient data to assess trend');
  assert.equal(warning.isDataSufficient, false);
  assert.equal(warning.reviewPriority, 'routine_monitoring');
  assert.ok(warning.dataSufficiencyLabel.includes('additional recorded period'));
});

// 6. Student whose performance is recovering.
test('6. Student whose performance dipped earlier and is recovering shows recovery_observed', () => {
  const samuel = INITIAL_STUDENTS.find((s) => s.id === 'STU-106')!;
  const warning = evaluateStudentWarning(samuel, DEFAULT_THRESHOLDS);
  assert.ok(warning);
  assert.equal(warning.classification, 'recovery_observed');
  assert.equal(warning.signalLabel, 'Recovery observed');
  assert.equal(warning.reviewPriority, 'routine_monitoring');
});

// 7. Student with missing attendance records.
test('7. Student with missing attendance records excludes unrecorded days rather than treating them as absences', () => {
  const kwame = INITIAL_STUDENTS.find((s) => s.id === 'STU-110')!;
  const { attendanceAnalysis } = analyzeStudentSignals(kwame, DEFAULT_THRESHOLDS);
  assert.equal(attendanceAnalysis.missingCount, 1);
  assert.equal(attendanceAnalysis.validCount, 4);
  assert.equal(attendanceAnalysis.isChanged, false);
  assert.ok(attendanceAnalysis.sufficiencyNote.includes('not counted as zero'));
});

// 8. Student whose scores fluctuate without a sustained decline.
test('8. Student with fluctuating scores without sustained decline is not falsely flagged', () => {
  const kwame = INITIAL_STUDENTS.find((s) => s.id === 'STU-110')!;
  const warning = evaluateStudentWarning(kwame, DEFAULT_THRESHOLDS);
  assert.equal(warning, null);
});

// 9. Student with improving academic performance.
test('9. Student with improving academic performance produces no warning', () => {
  const miriam = INITIAL_STUDENTS.find((s) => s.id === 'STU-109')!;
  const warning = evaluateStudentWarning(miriam, DEFAULT_THRESHOLDS);
  assert.equal(warning, null);
});

// 10. Student with a historically low but stable score pattern.
test('10. Student with historically lower (~65%) but stable score pattern is not flagged', () => {
  const tunde = INITIAL_STUDENTS.find((s) => s.id === 'STU-108')!;
  const warning = evaluateStudentWarning(tunde, DEFAULT_THRESHOLDS);
  assert.equal(warning, null);
});

// Additional checks: sensitivity configurability, outreach, cohort trends
test('Configurable admin sensitivity adjusts warning sensitivity deterministically', () => {
  const defaultWarnings = detectAllWarnings(INITIAL_STUDENTS, DEFAULT_THRESHOLDS);
  const conservativeWarnings = detectAllWarnings(INITIAL_STUDENTS, {
    ...DEFAULT_THRESHOLDS,
    trendSensitivity: 'conservative',
    attendanceDropThreshold: 15,
    academicDropThreshold: 15,
  });
  assert.ok(
    conservativeWarnings.length <= defaultWarnings.length,
    'Conservative thresholds should flag fewer or equal active changes'
  );
});

test('Outreach and period trends remain coherent with missing records excluded', () => {
  const amina = INITIAL_STUDENTS.find((s) => s.id === 'STU-101')!;
  const warning = evaluateStudentWarning(amina, DEFAULT_THRESHOLDS)!;
  const msg = buildSimulatedOutreachMessage(amina, warning);
  assert.ok(msg.includes('Amina'));

  const nextStep = getSuggestedNextStep(warning, INITIAL_PARENT_OUTREACH['STU-101']);
  assert.ok(nextStep.length > 10);

  const trends = computePeriodTrends(INITIAL_STUDENTS);
  assert.equal(trends.length, 5);
  assert.ok(
    trends[2].avgAttendance !== null && trends[2].avgAttendance > 80,
    'Missing register in period 3 must not drag cohort avg down'
  );
});

test('Single-domain insufficient attendance with stable Mathematics produces a low-priority data-coverage notice', () => {
  const student = makeCustomStudent(
    'TEST-SINGLE-INSUFF',
    'Missing Attendance Student',
    [null, null, null, 9.5, 9.5],
    [80, 81, 80, 82, 81],
    { subject: 'Mathematics' }
  );

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS);
  assert.ok(warning, 'Expected a low-priority data-coverage notice rather than null');
  assert.equal(warning.classification, 'insufficient_data');
  assert.equal(warning.reviewPriority, 'routine_monitoring');
  assert.equal(warning.isDataSufficient, false);
  assert.equal(warning.attendanceAnalysis.isSufficient, false);
  assert.equal(warning.academicAnalysis.isSufficient, true);
  assert.match(warning.dataSufficiencyLabel, /attendance/i);
  assert.match(warning.dataSufficiencyLabel, /insufficient/i);
  assert.equal(warning.academicAnalysis.isChanged, false);
  assert.ok(!warning.signalLabel.toLowerCase().includes('declin'));
  assert.ok(!warning.detectionReason.toLowerCase().includes('declin'));
});

test('Continuing academic decline below 60% is not masked by high historical MAD', () => {
  const student = makeCustomStudent(
    'TEST-HIGH-VAR',
    'High Variation Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [95, 80, 65, 60, 58],
    { subject: 'Mathematics' }
  );

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS);
  assert.ok(warning, 'Expected a warning for continuing academic decline rather than null');
  assert.equal(warning.academicAnalysis.isSufficient, true);
  assert.equal(warning.academicAnalysis.isChanged, true);
  assert.equal(warning.currentScore, 58);
  assert.equal(warning.isPassing, false);
});

test('High-variation fluctuating student is not flagged as persistently declining', () => {
  const student = makeCustomStudent(
    'TEST-FLUCTUATING',
    'Fluctuating Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [95, 65, 80, 75, 66],
    { subject: 'Mathematics' }
  );

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS);
  const { academicAnalysis } = analyzeStudentSignals(student, DEFAULT_THRESHOLDS);

  assert.equal(warning, null);
  assert.notEqual(academicAnalysis.pattern, 'persistent_decline');
  assert.equal(academicAnalysis.isChanged, false);
});

test('Student who dipped and rebounded is classified as recovery_observed', () => {
  const student = makeCustomStudent(
    'TEST-RECOVERING',
    'Recovering Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [95, 65, 90, 70, 85],
    { subject: 'Mathematics' }
  );

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS);
  assert.ok(warning, 'Expected a recovery_observed warning object');
  assert.equal(warning.classification, 'recovery_observed');
  assert.equal(warning.academicAnalysis.pattern, 'recovery');
  assert.equal(warning.reviewPriority, 'routine_monitoring');
});

test('getLocalDateISO formats local calendar dates as YYYY-MM-DD without UTC rollover', () => {
  const lateNightLocal = new Date(2026, 11, 25, 23, 55, 0);
  const earlyMorningLocal = new Date(2026, 0, 5, 0, 5, 0);

  assert.equal(getLocalDateISO(lateNightLocal), '2026-12-25');
  assert.equal(getLocalDateISO(earlyMorningLocal), '2026-01-05');
  assert.match(getLocalDateISO(), /^\d{4}-\d{2}-\d{2}$/);
});

test('evaluateStudentWarning and detectAllWarnings accept predictable fixed detectionDate values', () => {
  const chidi = INITIAL_STUDENTS.find((s) => s.id === 'STU-102')!;
  const fixedDate = '2026-11-09';

  const single = evaluateStudentWarning(chidi, DEFAULT_THRESHOLDS, fixedDate);
  const batch = detectAllWarnings(INITIAL_STUDENTS, DEFAULT_THRESHOLDS, fixedDate);

  assert.ok(single);
  assert.equal(single.dateDetected, fixedDate);
  assert.ok(batch.length > 0);
  assert.ok(batch.every((w) => w.dateDetected === fixedDate));
});

// STAGE 4A TESTS
test('4A-1. Unresolved serious decline [95, 95, 60, 62, 67] is not masked as recovery_observed', () => {
  const student = makeCustomStudent(
    'TEST-4A-1',
    'Unresolved Decline Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [95, 95, 60, 62, 67]
  );

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);
  assert.notEqual(warning.classification, 'recovery_observed');
  assert.equal(warning.classification, 'academic_changed');
  assert.equal(warning.academicAnalysis.isRecovering, false);
  assert.equal(warning.academicAnalysis.isChanged, true);
  assert.equal(warning.reviewPriority, 'prompt_review_recommended');
});

test('4A-2. Earlier low first period [55, 90, 90, 65, 78] is not silently ignored', () => {
  const unresolvedAfterLowStart = makeCustomStudent(
    'TEST-4A-2A',
    'Low Start Unresolved Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [55, 90, 90, 65, 78]
  );
  const warning = evaluateStudentWarning(
    unresolvedAfterLowStart,
    DEFAULT_THRESHOLDS,
    '2026-12-25'
  );
  assert.ok(warning, 'Must not silently ignore a substantial drop after an earlier low P1');
  assert.equal(warning.classification, 'academic_changed');
  assert.equal(warning.academicAnalysis.isChanged, true);

  // When the later dip genuinely rebounds near the 90% baseline, recovery_observed still works
  const recoveredAfterLowStart = makeCustomStudent(
    'TEST-4A-2B',
    'Low Start Recovered Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [55, 90, 90, 65, 86]
  );
  const recWarning = evaluateStudentWarning(
    recoveredAfterLowStart,
    DEFAULT_THRESHOLDS,
    '2026-12-25'
  );
  assert.ok(recWarning);
  assert.equal(recWarning.classification, 'recovery_observed');
  assert.equal(recWarning.academicAnalysis.pattern, 'recovery');
});

test('4A-3. Genuine academic and attendance recoveries are still recognised', () => {
  const acadRecovery = makeCustomStudent(
    'TEST-4A-3A',
    'Genuine Academic Recovery',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [82, 81, 64, 71, 79]
  );
  const acadWarning = evaluateStudentWarning(acadRecovery, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(acadWarning);
  assert.equal(acadWarning.classification, 'recovery_observed');
  assert.equal(acadWarning.academicAnalysis.isRecovering, true);

  const attRecovery = makeCustomStudent(
    'TEST-4A-3B',
    'Genuine Attendance Recovery',
    [9.5, 9.5, 6.5, 7.5, 9.0],
    [80, 81, 80, 81, 80]
  );
  const attWarning = evaluateStudentWarning(attRecovery, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(attWarning);
  assert.equal(attWarning.classification, 'recovery_observed');
  assert.equal(attWarning.attendanceAnalysis.isRecovering, true);
});

test('4A-4. Fluctuating students do not generate false recovery or decline warnings', () => {
  const fluctuating = makeCustomStudent(
    'TEST-4A-4',
    'Oscillating Scores Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [84, 77, 85, 78, 83]
  );
  const warning = evaluateStudentWarning(fluctuating, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.equal(warning, null);
});

test('4A-5. Declining academics with recovering attendance flags academic decline', () => {
  const student = makeCustomStudent(
    'TEST-4A-5',
    'Acad Decline Att Recovery',
    [9.5, 9.5, 6.5, 7.5, 9.0],
    [88, 86, 80, 74, 69]
  );
  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);
  assert.equal(warning.classification, 'academic_changed');
  assert.equal(warning.academicAnalysis.isChanged, true);
  assert.equal(warning.attendanceAnalysis.isRecovering, true);
});

test('4A-6. Recovering academics with declining attendance flags attendance decline', () => {
  const student = makeCustomStudent(
    'TEST-4A-6',
    'Acad Recovery Att Decline',
    [10, 9.5, 9.0, 8.0, 7.2],
    [88, 86, 65, 72, 82]
  );
  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);
  assert.equal(warning.classification, 'attendance_changed');
  assert.equal(warning.attendanceAnalysis.isChanged, true);
  assert.equal(warning.academicAnalysis.isRecovering, true);
});

test('4A-7 & 4A-8 & 4A-9. computePeriodTrends returns null for all-missing cohort periods and preserves genuine 0%', () => {
  const students: StudentRecord[] = [
    makeCustomStudent(
      'COHORT-1',
      'Cohort One',
      [10, null, 0, 9, 9],
      [80, 82, 84, null, 0]
    ),
    makeCustomStudent(
      'COHORT-2',
      'Cohort Two',
      [8, null, 0, 9, null],
      [70, 78, 76, null, 0]
    ),
  ];

  const trends = computePeriodTrends(students);
  assert.equal(trends.length, 5);

  // Period 2 (idx 1): all attendance missing -> null, academic uses available records
  assert.equal(trends[1].avgAttendance, null);
  assert.equal(trends[1].avgAcademic, 80);

  // Period 3 (idx 2): genuine 0% attendance -> 0 (not null)
  assert.equal(trends[2].avgAttendance, 0);

  // Period 4 (idx 3): all academic missing -> null, attendance averaged across available
  assert.equal(trends[3].avgAcademic, null);
  assert.equal(trends[3].avgAttendance, 90);

  // Period 5 (idx 4): genuine 0% academic -> 0; partial attendance (90 + null) -> 90
  assert.equal(trends[4].avgAcademic, 0);
  assert.equal(trends[4].avgAttendance, 90);
});

test('4A-10. Attendance recovery outreach refers to attendance, not the primary subject', () => {
  const student = makeCustomStudent(
    'TEST-4A-10',
    'Amaka Nwosu',
    [9.5, 9.5, 6.5, 7.5, 9.0],
    [80, 81, 80, 81, 80],
    { subject: 'Mathematics' }
  );
  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);
  assert.equal(warning.classification, 'recovery_observed');

  const msg = buildSimulatedOutreachMessage(student, warning);
  assert.match(msg, /attendance/i);
  assert.ok(!msg.includes('Mathematics'));

  // Academic recovery still refers to the student's subject
  const acadStudent = makeCustomStudent(
    'TEST-4A-10B',
    'Bola Ade',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [82, 81, 64, 71, 79],
    { subject: 'Mathematics' }
  );
  const acadWarning = evaluateStudentWarning(acadStudent, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(acadWarning);
  const acadMsg = buildSimulatedOutreachMessage(acadStudent, acadWarning);
  assert.match(acadMsg, /Mathematics/);
});

// STAGE 4B TESTS
test('4B-1 & 4B-2. Insufficient-data wording avoids "missing too few" and labels both domains separately', () => {
  const continuingMissingAtt = makeCustomStudent(
    'TEST-4B-1',
    'Adaeze Eze',
    [null, null, null, 9.5, 9.5],
    [80, 81, 80, 82, 81],
    { enrollmentStatus: 'continuing', subject: 'Mathematics' }
  );
  const wAtt = evaluateStudentWarning(continuingMissingAtt, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(wAtt);
  assert.equal(wAtt.classification, 'insufficient_data');
  assert.ok(!wAtt.detectionReason.toLowerCase().includes('missing too few'));
  assert.match(wAtt.detectionReason, /has too few recorded attendance historical observations/i);
  assert.match(wAtt.dataSufficiencyLabel, /Attendance:\s*Insufficient data/i);
  assert.match(wAtt.dataSufficiencyLabel, /Mathematics:\s*Sufficient data/i);

  const singleMathScore = makeCustomStudent(
    'TEST-4B-2',
    'Tobi Balogun',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [null, null, null, null, 72],
    { enrollmentStatus: 'continuing', subject: 'Mathematics' }
  );
  const wMath = evaluateStudentWarning(singleMathScore, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(wMath);
  assert.match(wMath.detectionReason, /has too few recorded Mathematics historical observations/i);
  assert.match(wMath.dataSufficiencyLabel, /Attendance:\s*Sufficient data/i);
  assert.match(wMath.dataSufficiencyLabel, /Mathematics:\s*Insufficient data/i);
});

test('4B-3, 4B-4 & 4B-5. Active warnings preserve missing attendance/assessment counts, exclusions, and holiday adjustments', () => {
  const student: StudentRecord = {
    ...makeCustomStudent(
      'TEST-4B-3',
      'Musa Garba',
      [10, 9.5, 8.5, 7.5, null],
      [88, null, 85, 80, 74],
      { subject: 'Mathematics' }
    ),
    attendanceObservations: [
      { period: PERIOD_LABELS[0], schoolDaysOpen: 10, daysPresent: 10 },
      { period: PERIOD_LABELS[1], schoolDaysOpen: 9, daysPresent: 8.5, holidayNote: '1 public holiday excluded' },
      { period: PERIOD_LABELS[2], schoolDaysOpen: 10, daysPresent: 8.5 },
      { period: PERIOD_LABELS[3], schoolDaysOpen: 10, daysPresent: 7.5 },
      { period: PERIOD_LABELS[4], schoolDaysOpen: 10, daysPresent: null, holidayNote: 'Register unrecorded (NA)' },
    ],
  };

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);
  assert.equal(warning.classification, 'both_changed');
  assert.match(warning.dataSufficiencyLabel, /Attendance:\s*Sufficient data \(4 recorded periods; 1 unrecorded excluded \(not counted as zero\); 2 holiday-adjusted/i);
  assert.match(warning.dataSufficiencyLabel, /Mathematics:\s*Sufficient data \(4 recorded periods; 1 unrecorded excluded \(not counted as zero\)\)/i);
  assert.match(warning.attendanceEvidence, /1 unrecorded excluded/i);
  assert.match(warning.attendanceEvidence, /2 holiday-adjusted/i);
  assert.match(warning.academicEvidence, /1 unrecorded excluded/i);
  assert.ok(warning.attendanceAnalysis.contextNotes.includes('1 public holiday excluded'));
});

test('4B-6. Elevated assessment difficulty context is preserved on academic warnings', () => {
  const student: StudentRecord = {
    ...makeCustomStudent(
      'TEST-4B-6',
      'Kemi Adebayo',
      [9.5, 9.5, 9.5, 9.5, 9.5],
      [88, 86, 76, 72, 66],
      { subject: 'English Language' }
    ),
    assessmentObservations: [
      { period: PERIOD_LABELS[0], subject: 'English Language', score: 88, difficulty: 'standard' },
      { period: PERIOD_LABELS[1], subject: 'English Language', score: 86, difficulty: 'standard' },
      { period: PERIOD_LABELS[2], subject: 'English Language', score: 76, difficulty: 'elevated', curriculumNote: 'Mid-term essay benchmark' },
      { period: PERIOD_LABELS[3], subject: 'English Language', score: 72, difficulty: 'standard' },
      { period: PERIOD_LABELS[4], subject: 'English Language', score: 66, difficulty: 'standard' },
    ],
  };

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(warning);
  assert.equal(warning.classification, 'academic_changed');
  assert.ok(
    warning.academicAnalysis.contextNotes.some((n) =>
      n.includes('Elevated difficulty accounted for (+4 pt normalization): Mid-term essay benchmark')
    )
  );
  assert.match(warning.academicEvidence, /Elevated difficulty accounted for/i);
  assert.match(warning.technicalSummary[1], /Elevated difficulty accounted for/i);
});

test('4B-7 & 4B-8. Observation period reflects actual recorded periods when latest attendance or academic periods differ', () => {
  // Missing latest attendance (Weeks 9-10 is null), academic has all 5
  const missingLatestAtt = makeCustomStudent(
    'TEST-4B-7',
    'Missing Latest Att',
    [10, 9.5, 8.0, 7.0, null],
    [80, 81, 80, 81, 80],
    { subject: 'Mathematics' }
  );
  const w7 = evaluateStudentWarning(missingLatestAtt, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(w7);
  assert.equal(w7.classification, 'attendance_changed');
  assert.match(w7.observationPeriod, /Attendance:\s*Weeks 5-6 to Weeks 7-8/);
  assert.match(w7.observationPeriod, /Mathematics:\s*Weeks 7-8 to Weeks 9-10/);
  assert.match(w7.attendanceEvidence, /Weeks 5-6–Weeks 7-8/);

  // Academic warning where Weeks 9-10 assessment is missing while attendance has Weeks 9-10
  const missingLatestMath = makeCustomStudent(
    'TEST-4B-8',
    'Missing Latest Math',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [88, 86, 75, 68, null],
    { subject: 'Mathematics' }
  );
  const w8 = evaluateStudentWarning(missingLatestMath, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.ok(w8);
  assert.equal(w8.classification, 'academic_changed');
  assert.match(w8.observationPeriod, /Mathematics:\s*Weeks 5-6 to Weeks 7-8/);
  assert.match(w8.observationPeriod, /Attendance:\s*Weeks 7-8 to Weeks 9-10/);
});

test('4B-9. recentWindow = 3 sudden drop [80, 80, 86, 86, 70] explains negative latest drop without contradicting recent median', () => {
  const student = makeCustomStudent(
    'TEST-4B-9',
    'Sudden RW3 Student',
    [9.5, 9.5, 9.5, 9.5, 9.5],
    [80, 80, 86, 86, 70],
    { subject: 'Mathematics' }
  );
  const warning = evaluateStudentWarning(
    student,
    { ...DEFAULT_THRESHOLDS, recentWindow: 3 },
    '2026-12-25'
  );
  assert.ok(warning);
  assert.equal(warning.classification, 'academic_changed');
  assert.match(warning.directionOfChange, /Sudden latest-period drop \(-10 pts from personal Mathematics baseline/);
  assert.match(warning.directionOfChange, /recent window median 86% vs 80% baseline/);
  assert.match(warning.academicEvidence, /latest 70% \(-10 pts from baseline\)/);
});

test('4B-10, 4B-11, 4B-12, 4B-13 & 4B-14. Dual-domain explanations and evidence-matched next steps avoid inventing causes', () => {
  const inventedCausesRegex = /\b(illness|sick|fever|fee|fees|financial|money|lazy|laziness|failure|weak|careless|family problem)\b/i;

  // 4B-10: Attendance decline with insufficient academic data
  const attDeclineAcadInsuff = makeCustomStudent(
    'TEST-4B-10',
    'Att Decline Acad Insuff',
    [10, 9.5, 9.0, 8.0, 7.2],
    [null, null, null, 80, 79],
    { subject: 'Mathematics' }
  );
  const w10 = evaluateStudentWarning(attDeclineAcadInsuff, DEFAULT_THRESHOLDS, '2026-12-25')!;
  assert.equal(w10.classification, 'attendance_changed');
  assert.match(w10.directionOfChange, /Mathematics cannot be assessed reliably yet/);
  assert.match(w10.detectionReason, /Mathematics cannot be assessed reliably yet/);
  assert.match(w10.suggestedNextStep, /attendance records.*check-in/i);
  assert.match(w10.suggestedNextStep, /collect remaining Mathematics/i);
  assert.ok(!inventedCausesRegex.test(w10.suggestedNextStep));

  // 4B-11: Academic decline with recovering attendance
  const acadDeclineAttRecov = makeCustomStudent(
    'TEST-4B-11',
    'Acad Decline Att Recov',
    [9.5, 9.5, 6.5, 7.5, 9.0],
    [88, 86, 80, 74, 69],
    { subject: 'Mathematics' }
  );
  const w11 = evaluateStudentWarning(acadDeclineAttRecov, DEFAULT_THRESHOLDS, '2026-12-25')!;
  assert.equal(w11.classification, 'academic_changed');
  assert.match(w11.directionOfChange, /attendance shows recovery toward personal baseline/i);
  assert.match(w11.detectionReason, /Attendance shows positive recovery/i);
  assert.match(w11.suggestedNextStep, /Review recent Mathematics learning/i);
  assert.ok(!inventedCausesRegex.test(w11.suggestedNextStep));

  // 4B-12: Attendance decline with recovering academics
  const attDeclineAcadRecov = makeCustomStudent(
    'TEST-4B-12',
    'Att Decline Acad Recov',
    [10, 9.5, 9.0, 8.0, 7.2],
    [88, 86, 65, 72, 82],
    { subject: 'Mathematics' }
  );
  const w12 = evaluateStudentWarning(attDeclineAcadRecov, DEFAULT_THRESHOLDS, '2026-12-25')!;
  assert.equal(w12.classification, 'attendance_changed');
  assert.match(w12.directionOfChange, /Mathematics shows recovery toward personal baseline/i);
  assert.match(w12.detectionReason, /Mathematics shows positive recovery/i);
  assert.match(w12.suggestedNextStep, /Acknowledge positive Mathematics recovery/i);
  assert.ok(!inventedCausesRegex.test(w12.suggestedNextStep));

  // 4B-13: Both domains declining
  const bothDeclining = makeCustomStudent(
    'TEST-4B-13',
    'Both Declining',
    [10, 9.5, 8.8, 7.8, 7.0],
    [88, 85, 78, 70, 62],
    { subject: 'Mathematics' }
  );
  const w13 = evaluateStudentWarning(bothDeclining, DEFAULT_THRESHOLDS, '2026-12-25')!;
  assert.equal(w13.classification, 'both_changed');
  assert.match(w13.directionOfChange, /attendance/i);
  assert.match(w13.directionOfChange, /Mathematics/i);
  assert.match(w13.detectionReason, /both Both Declining's attendance and Mathematics trends/i);
  assert.match(w13.suggestedNextStep, /attendance records and Mathematics learning/i);
  assert.ok(!inventedCausesRegex.test(w13.suggestedNextStep));

  // 4B-14: Insufficient data and recovery next steps
  const insuff = evaluateStudentWarning(
    makeCustomStudent('TEST-4B-14A', 'Insufficient Student', [null, null, null, 9.5, 9.5], [80, 81, 80, 82, 81]),
    DEFAULT_THRESHOLDS,
    '2026-12-25'
  )!;
  assert.match(insuff.suggestedNextStep, /completeness/i);
  assert.ok(!inventedCausesRegex.test(insuff.suggestedNextStep));

  const rec = evaluateStudentWarning(
    makeCustomStudent('TEST-4B-14B', 'Recovering Student', [9.5, 9.5, 6.5, 7.5, 9.0], [80, 81, 80, 81, 80]),
    DEFAULT_THRESHOLDS,
    '2026-12-25'
  )!;
  assert.match(rec.suggestedNextStep, /Acknowledge positive attendance progress.*monitoring/i);
  assert.ok(!inventedCausesRegex.test(rec.suggestedNextStep));
});

