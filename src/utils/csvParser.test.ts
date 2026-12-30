import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStudentCSV, SAMPLE_CSV_TEMPLATE } from './csvParser';
import { DEFAULT_THRESHOLDS } from '../data/sampleStudents';
import { analyzeStudentSignals, evaluateStudentWarning } from './warningEngine';
import {
  formatCsvHistoryPreview,
  formatCsvPreviewValue,
} from '../components/CsvImportModal';

test('parseStudentCSV parses the valid sample CSV template cleanly', () => {
  const result = parseStudentCSV(SAMPLE_CSV_TEMPLATE);
  assert.equal(result.errors.length, 0);
  assert.equal(result.validStudents.length, 3);
  assert.equal(result.validStudents[0].id, 'STU-113');
  assert.equal(result.validStudents[0].name, 'Nadia Okonkwo');
  assert.equal(result.validStudents[0].attendanceHistory.length, 5);
  assert.equal(result.validStudents[0].assessmentHistory[4].value, 68);
});

test('parseStudentCSV reports missing required columns clearly', () => {
  const badCsv = 'student_id,student_name,class\nSTU-200,Test Student,Grade 7A';
  const result = parseStudentCSV(badCsv);
  assert.equal(result.validStudents.length, 0);
  assert.equal(result.errors.length, 1);
  assert.ok(result.errors[0].message.includes('Missing required columns'));
});

test('parseStudentCSV validates out-of-range percentages and duplicate IDs', () => {
  const csvWithErrors = [
    'student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5',
    'STU-201,Valid Student,Grade 7A,Guardian One,90,91,92,93,94,80,81,82,83,84',
    'STU-201,Duplicate Student,Grade 7A,Guardian Two,90,91,92,93,94,80,81,82,83,84',
    'STU-202,Bad Score Student,Grade 7B,Guardian Three,90,91,105,93,94,80,81,82,83,84',
  ].join('\n');

  const result = parseStudentCSV(csvWithErrors);
  assert.equal(result.validStudents.length, 1);
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors[0].message.includes('Duplicate student_id'));
  assert.ok(result.errors[1].message.includes('between 0 and 100'));
});

test('parseStudentCSV stores NA attendance and NA assessment values as null rather than zero', () => {
  const csvWithNA = [
    'student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5',
    'STU-301,Amara Obi,Grade 7A,Mrs. Obi,NA,95,94,95,95,80,82,n/a,81,NA',
  ].join('\n');

  const result = parseStudentCSV(csvWithNA);
  assert.equal(result.errors.length, 0);
  assert.equal(result.validStudents.length, 1);

  const student = result.validStudents[0];
  // NA attendance -> null in both observation and history
  assert.equal(student.attendanceObservations[0].daysPresent, null);
  assert.equal(student.attendanceHistory[0].value, null);
  assert.equal(student.attendanceHistory[1].value, 95);

  // NA assessment -> null in both observation and history
  assert.equal(student.assessmentObservations[2].score, null);
  assert.equal(student.assessmentHistory[2].value, null);
  assert.equal(student.assessmentObservations[4].score, null);
  assert.equal(student.assessmentHistory[4].value, null);
});

test('parseStudentCSV preserves genuine 0% attendance and 0 assessment scores as numeric 0', () => {
  const csvWithZeros = [
    'student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5',
    'STU-302,Chinedu Eze,Grade 7B,Mr. Eze,95,94,92,90,0,78,76,74,72,0',
  ].join('\n');

  const result = parseStudentCSV(csvWithZeros);
  assert.equal(result.errors.length, 0);
  assert.equal(result.validStudents.length, 1);

  const student = result.validStudents[0];
  assert.equal(student.attendanceObservations[4].daysPresent, 0);
  assert.equal(student.attendanceHistory[4].value, 0);
  assert.equal(student.assessmentObservations[4].score, 0);
  assert.equal(student.assessmentHistory[4].value, 0);
});

test('CSV preview formatting distinguishes NA (not recorded) from genuine 0% values', () => {
  const csvMixed = [
    'student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5',
    'STU-303,Missing Endpoints,Grade 7A,Caregiver A,NA,95,NA,95,94,0,75,78,80,NA',
  ].join('\n');

  const result = parseStudentCSV(csvMixed);
  assert.equal(result.errors.length, 0);
  const student = result.validStudents[0];

  assert.equal(formatCsvPreviewValue(null), 'NA');
  assert.equal(formatCsvPreviewValue(0), '0%');
  assert.notEqual(formatCsvPreviewValue(null), '0%');

  const attPreview = formatCsvHistoryPreview(student.attendanceHistory);
  assert.equal(attPreview.summary, 'NA → 94%');
  assert.equal(attPreview.missingCount, 2);

  const acadPreview = formatCsvHistoryPreview(student.assessmentHistory);
  assert.equal(acadPreview.summary, '0% → NA');
  assert.equal(acadPreview.missingCount, 1);
});

test('Imported students with NA values do not treat missing periods as 0% or trigger false warnings', () => {
  const csvStableWithNA = [
    'student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5',
    'STU-304,Halima Sani,Grade 7A,Mrs. Sani,95,95,NA,94,95,80,82,NA,81,82',
  ].join('\n');

  const result = parseStudentCSV(csvStableWithNA);
  assert.equal(result.errors.length, 0);
  const student = result.validStudents[0];

  const signals = analyzeStudentSignals(student, DEFAULT_THRESHOLDS);
  assert.equal(signals.attendanceAnalysis.validCount, 4);
  assert.equal(signals.attendanceAnalysis.missingCount, 1);
  assert.equal(signals.academicAnalysis.validCount, 4);
  assert.equal(signals.academicAnalysis.missingCount, 1);

  const warning = evaluateStudentWarning(student, DEFAULT_THRESHOLDS, '2026-12-25');
  assert.equal(warning, null);
});
