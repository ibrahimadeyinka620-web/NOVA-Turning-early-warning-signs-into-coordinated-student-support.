import {
  AssessmentObservation,
  AttendanceObservation,
  CSVParseIssue,
  CSVParseResult,
  PeriodMetric,
  StudentRecord,
} from '../types/nova';
import { PERIOD_LABELS } from '../data/sampleStudents';

export const REQUIRED_CSV_COLUMNS = [
  'student_id',
  'student_name',
  'class',
  'guardian_name',
  'att_p1',
  'att_p2',
  'att_p3',
  'att_p4',
  'att_p5',
  'score_p1',
  'score_p2',
  'score_p3',
  'score_p4',
  'score_p5',
] as const;

export const SAMPLE_CSV_TEMPLATE = `student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5
STU-113,Nadia Okonkwo,Grade 7B,Mrs. Ngozi Okonkwo,96,95,88,80,75,86,84,79,73,68
STU-114,Ibrahim Danjuma,Grade 7A,Mr. Sani Danjuma,94,95,94,96,95,77,78,80,81,82
STU-115,Kendra Asante,Grade 7B,Mrs. Abena Asante,95,92,84,77,71,79,78,79,77,78`;

function splitCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function parsePercentageField(
  raw: string,
  fieldName: string,
  rowNumber: number,
  studentId: string,
  allowNA = false
): { value: number | null; isMissing: boolean; error: CSVParseIssue | null } {
  if (!raw || raw.trim() === '') {
    return {
      value: null,
      isMissing: false,
      error: {
        rowNumber,
        studentId,
        message: `Missing numeric value for "${fieldName}". Expected a number between 0 and 100${
          allowNA ? ' (or NA if unrecorded)' : ''
        }.`,
      },
    };
  }
  const normalized = raw.trim().toUpperCase();
  if (allowNA && (normalized === 'NA' || normalized === 'N/A')) {
    return { value: null, isMissing: true, error: null };
  }
  const num = Number(raw);
  if (Number.isNaN(num) || num < 0 || num > 100) {
    return {
      value: null,
      isMissing: false,
      error: {
        rowNumber,
        studentId,
        message: `Invalid "${fieldName}" value "${raw}". Must be a percentage between 0 and 100.`,
      },
    };
  }
  return { value: Math.round(num * 10) / 10, isMissing: false, error: null };
}

export function parseStudentCSV(csvText: string): CSVParseResult {
  const cleanedLines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (cleanedLines.length === 0) {
    return {
      validStudents: [],
      errors: [
        {
          rowNumber: 1,
          message: 'CSV file is empty. Please upload a CSV with a header row and student rows.',
        },
      ],
      headersFound: [],
      totalDataRows: 0,
    };
  }

  const headers = splitCSVLine(cleanedLines[0]).map((h) => h.toLowerCase());
  const missingColumns = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));

  if (missingColumns.length > 0) {
    return {
      validStudents: [],
      errors: [
        {
          rowNumber: 1,
          message: `Missing required columns: ${missingColumns.join(', ')}. Download the sample CSV template to see the expected format.`,
        },
      ],
      headersFound: headers,
      totalDataRows: Math.max(0, cleanedLines.length - 1),
    };
  }

  if (cleanedLines.length === 1) {
    return {
      validStudents: [],
      errors: [
        {
          rowNumber: 2,
          message: 'CSV contains headers only and no student data rows.',
        },
      ],
      headersFound: headers,
      totalDataRows: 0,
    };
  }

  const idx = (name: string) => headers.indexOf(name);
  const subjectIdx = idx('subject');
  const validStudents: StudentRecord[] = [];
  const errors: CSVParseIssue[] = [];
  const seenIds = new Set<string>();

  for (let i = 1; i < cleanedLines.length; i++) {
    const rowNumber = i + 1;
    const cells = splitCSVLine(cleanedLines[i]);

    if (cells.length < headers.length) {
      errors.push({
        rowNumber,
        message: `Row has ${cells.length} columns, expected ${headers.length}. Check for missing commas or blank fields.`,
      });
      continue;
    }

    const studentId = cells[idx('student_id')]?.trim() ?? '';
    const studentName = cells[idx('student_name')]?.trim() ?? '';
    const className = cells[idx('class')]?.trim() ?? '';
    const guardianName = cells[idx('guardian_name')]?.trim() ?? '';
    const primarySubject =
      subjectIdx >= 0 && cells[subjectIdx]?.trim()
        ? cells[subjectIdx].trim()
        : 'Mathematics';

    if (!studentId) {
      errors.push({ rowNumber, message: 'Missing required field "student_id".' });
      continue;
    }
    if (seenIds.has(studentId)) {
      errors.push({
        rowNumber,
        studentId,
        message: `Duplicate student_id "${studentId}" found in uploaded CSV.`,
      });
      continue;
    }
    seenIds.add(studentId);

    if (!studentName) {
      errors.push({
        rowNumber,
        studentId,
        message: 'Missing required field "student_name".',
      });
      continue;
    }
    if (!className) {
      errors.push({
        rowNumber,
        studentId,
        message: 'Missing required field "class".',
      });
      continue;
    }

    const attKeys = ['att_p1', 'att_p2', 'att_p3', 'att_p4', 'att_p5'] as const;
    const scoreKeys = ['score_p1', 'score_p2', 'score_p3', 'score_p4', 'score_p5'] as const;

    const attendanceHistory: PeriodMetric[] = [];
    const assessmentHistory: PeriodMetric[] = [];
    const attendanceObservations: AttendanceObservation[] = [];
    const assessmentObservations: AssessmentObservation[] = [];
    let rowHasNumericError = false;
    let validCount = 0;

    for (let p = 0; p < 5; p++) {
      const attParsed = parsePercentageField(
        cells[idx(attKeys[p])] ?? '',
        attKeys[p],
        rowNumber,
        studentId,
        true
      );
      if (attParsed.error) {
        errors.push(attParsed.error);
        rowHasNumericError = true;
        break;
      }

      const periodLabel = PERIOD_LABELS[p];
      if (attParsed.isMissing || attParsed.value === null) {
        attendanceObservations.push({
          period: periodLabel,
          schoolDaysOpen: 10,
          daysPresent: null,
          holidayNote: 'Register unrecorded (NA)',
        });
        attendanceHistory.push({ period: periodLabel, value: null });
      } else {
        attendanceObservations.push({
          period: periodLabel,
          schoolDaysOpen: 10,
          daysPresent: Math.round((attParsed.value / 100) * 10 * 10) / 10,
        });
        attendanceHistory.push({ period: periodLabel, value: attParsed.value });
        validCount++;
      }

      const scoreParsed = parsePercentageField(
        cells[idx(scoreKeys[p])] ?? '',
        scoreKeys[p],
        rowNumber,
        studentId,
        true
      );
      if (scoreParsed.error) {
        errors.push(scoreParsed.error);
        rowHasNumericError = true;
        break;
      }
      if (scoreParsed.isMissing || scoreParsed.value === null) {
        assessmentObservations.push({
          period: periodLabel,
          subject: primarySubject,
          score: null,
          difficulty: 'standard',
        });
        assessmentHistory.push({ period: periodLabel, value: null });
      } else {
        assessmentObservations.push({
          period: periodLabel,
          subject: primarySubject,
          score: scoreParsed.value,
          difficulty: 'standard',
        });
        assessmentHistory.push({ period: periodLabel, value: scoreParsed.value });
      }
    }

    if (rowHasNumericError) {
      continue;
    }

    validStudents.push({
      id: studentId,
      name: studentName,
      className,
      guardianName: guardianName || 'Parent / Caregiver',
      enrollmentStatus: validCount < 3 ? 'newly_enrolled' : 'continuing',
      primarySubject,
      attendanceObservations,
      assessmentObservations,
      attendanceHistory,
      assessmentHistory,
    });
  }

  return {
    validStudents,
    errors,
    headersFound: headers,
    totalDataRows: cleanedLines.length - 1,
  };
}
