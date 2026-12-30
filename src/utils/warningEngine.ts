import {
  EarlyWarning,
  EarlyWarningThresholds,
  ParentOutreachRecord,
  ReviewPriority,
  SignalAnalysis,
  SignalClassification,
  StudentRecord,
  TrendPattern,
  TrendSensitivityLevel,
} from '../types/nova';
import { PARENT_REASON_OPTIONS } from '../data/sampleStudents';

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function getLocalDateISO(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return roundOneDecimal((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return roundOneDecimal(sorted[mid]);
}

export function computeMad(values: number[], medianValue?: number): number {
  if (values.length === 0) return 0;
  const med = medianValue ?? computeMedian(values);
  const absDeviations = values.map((v) => Math.abs(v - med));
  return roundOneDecimal(computeMedian(absDeviations));
}

export function computeTheilSenSlope(
  points: Array<{ x: number; y: number }>
): number {
  if (points.length < 2) return 0;
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[j].x - points[i].x;
      if (dx !== 0) {
        slopes.push((points[j].y - points[i].y) / dx);
      }
    }
  }
  if (slopes.length === 0) return 0;
  return roundOneDecimal(computeMedian(slopes));
}

function getSensitivityMultiplier(level: TrendSensitivityLevel): number {
  if (level === 'sensitive') return 0.8;
  if (level === 'conservative') return 1.25;
  return 1.0;
}

function countTrailingDeclines(values: number[]): number {
  let count = 0;
  for (let i = values.length - 1; i > 0; i--) {
    if (values[i] < values[i - 1]) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

function formatPeriodSpan(
  points: Array<{ x: number; period: string }>,
  separator: 'to' | 'dash' = 'to'
): string {
  if (points.length === 0) return 'No recorded periods';
  if (points.length === 1) return points[0].period;

  let contiguous = true;
  for (let i = 1; i < points.length; i++) {
    if (points[i].x !== points[i - 1].x + 1) {
      contiguous = false;
      break;
    }
  }

  if (!contiguous) {
    return points.map((p) => p.period).join(', ');
  }

  return separator === 'dash'
    ? `${points[0].period}–${points[points.length - 1].period}`
    : `${points[0].period} to ${points[points.length - 1].period}`;
}

function analyzeSeries(params: {
  observations: Array<{ period: string; value: number | null; note?: string }>;
  dropThreshold: number;
  thresholds: EarlyWarningThresholds;
  domain: 'attendance' | 'academic';
  subjectEvaluated?: string;
  holidayAdjustedPeriods?: number;
}): SignalAnalysis {
  const {
    observations,
    dropThreshold,
    thresholds,
    domain,
    subjectEvaluated,
    holidayAdjustedPeriods = 0,
  } = params;

  const validPoints = observations
    .map((obs, idx) => ({
      x: idx,
      period: obs.period,
      value: obs.value,
      note: obs.note,
    }))
    .filter(
      (
        p
      ): p is {
        x: number;
        period: string;
        value: number;
        note: string | undefined;
      } => p.value !== null && !Number.isNaN(p.value)
    );

  const validCount = validPoints.length;
  const missingCount = observations.length - validCount;
  const contextNotes = Array.from(
    new Set(
      observations
        .map((o) => o.note)
        .filter((n): n is string => Boolean(n && n.trim().length > 0))
    )
  );

  const domainPrefix =
    domain === 'attendance' ? 'Attendance' : subjectEvaluated ?? 'Academic';
  const requiredMin = Math.max(2, thresholds.minimumObservations);

  if (validCount < requiredMin) {
    const needed = requiredMin - validCount;
    const recentSlice = validPoints.slice(-thresholds.recentWindow);
    const recentPeriodRange = formatPeriodSpan(recentSlice, 'to');
    const insuffParts = [
      `${validCount} of ${requiredMin} required ${
        domain === 'attendance'
          ? 'attendance windows'
          : `${subjectEvaluated ?? 'subject'} assessments`
      } recorded`,
    ];
    if (missingCount > 0) {
      insuffParts.push(`${missingCount} unrecorded excluded (not counted as zero)`);
    }
    if (holidayAdjustedPeriods > 0) {
      insuffParts.push(`${holidayAdjustedPeriods} holiday-adjusted calendar window(s)`);
    }
    insuffParts.push(`${needed} additional recorded period${needed === 1 ? '' : 's'} needed`);

    const evidenceQualifiers: string[] = [];
    if (missingCount > 0) {
      evidenceQualifiers.push(`${missingCount} unrecorded excluded`);
    }
    if (holidayAdjustedPeriods > 0) {
      evidenceQualifiers.push(`${holidayAdjustedPeriods} holiday-adjusted`);
    }
    const qualifierSuffix =
      evidenceQualifiers.length > 0 ? ` (${evidenceQualifiers.join('; ')})` : '';

    return {
      validCount,
      missingCount,
      holidayAdjustedPeriods,
      historicalMedian: null,
      historicalMad: null,
      recentMedian:
        validCount > 0
          ? computeMedian(recentSlice.map((p) => p.value))
          : null,
      latestValue: validCount > 0 ? roundOneDecimal(validPoints[validCount - 1].value) : null,
      deltaFromBaseline: null,
      robustSlope: null,
      pattern: 'insufficient_data',
      patternLabel: 'Insufficient historical data',
      isChanged: false,
      isRecovering: false,
      isSufficient: false,
      sufficiencyNote: `${domainPrefix}: Insufficient data (${insuffParts.join('; ')}).`,
      evidenceSummary:
        validCount === 0
          ? `${domainPrefix}: No recorded observations available yet${qualifierSuffix}.`
          : `${domainPrefix}: Only ${validCount} recorded period${
              validCount === 1 ? '' : 's'
            } (${validPoints
              .map((p) => `${p.period}: ${roundOneDecimal(p.value)}%`)
              .join(', ')})${
              evidenceQualifiers.length > 0 ? ` · ${evidenceQualifiers.join('; ')}` : ''
            }.`,
      recentPeriodRange,
      subjectEvaluated,
      contextNotes,
    };
  }

  // Anchor historical baseline on earlier periods so a sustained decline never becomes the new normal
  const recentCount = Math.min(
    Math.max(1, thresholds.recentWindow),
    Math.max(1, validCount - 2)
  );
  const availableForHistory = validPoints.slice(0, validCount - recentCount);
  const historicalSlice = availableForHistory.slice(
    Math.max(0, availableForHistory.length - Math.max(2, thresholds.historicalWindow))
  );
  const recentSlice = validPoints.slice(validCount - recentCount);

  const historicalValues = historicalSlice.map((p) => p.value);
  const recentValues = recentSlice.map((p) => p.value);
  const allValues = validPoints.map((p) => p.value);

  const historicalMedian = computeMedian(historicalValues);
  const historicalMad = computeMad(historicalValues, historicalMedian);
  const recentMedian = computeMedian(recentValues);
  const latestValue = roundOneDecimal(allValues[allValues.length - 1]);
  const deltaFromBaseline = roundOneDecimal(recentMedian - historicalMedian);
  const robustSlope = computeTheilSenSlope(
    validPoints.map((p) => ({ x: p.x, y: p.value }))
  );

  const sensitivityMult = getSensitivityMultiplier(thresholds.trendSensitivity);
  const baseDropThreshold = roundOneDecimal(dropThreshold * sensitivityMult);
  const effectiveDropThreshold = roundOneDecimal(
    Math.max(dropThreshold * sensitivityMult, historicalMad * 1.5 + 3)
  );

  const latestDrop = roundOneDecimal(historicalMedian - latestValue);
  const recentDrop = roundOneDecimal(-deltaFromBaseline);

  // Detect recovery: earlier dip below baseline (excluding the very first point) followed by meaningful rebound toward baseline
  const middleValues = allValues.slice(1, allValues.length - 1);
  const minAfterStart = middleValues.length > 0 ? Math.min(...middleValues) : null;
  const dipMagnitude =
    minAfterStart !== null ? roundOneDecimal(historicalMedian - minAfterStart) : 0;
  const reboundAmount =
    minAfterStart !== null ? roundOneDecimal(latestValue - minAfterStart) : 0;
  const dippedBeforeEnd =
    minAfterStart !== null && dipMagnitude >= Math.max(8, effectiveDropThreshold);
  const reboundedFromDip =
    dippedBeforeEnd &&
    allValues[allValues.length - 1] > allValues[allValues.length - 2] &&
    reboundAmount >= Math.max(6, roundOneDecimal(dipMagnitude * 0.5)) &&
    latestDrop < effectiveDropThreshold;

  const trailingDeclines = countTrailingDeclines(allValues);

  // If the first observation was markedly below the established baseline, also evaluate slope from index 1 onward
  // so an isolated low starting point does not hide a subsequent decline.
  const postStartSlope =
    validPoints.length >= 4 && allValues[0] < historicalMedian - effectiveDropThreshold
      ? computeTheilSenSlope(validPoints.slice(1).map((p) => ({ x: p.x, y: p.value })))
      : robustSlope;
  const effectiveSlope = Math.min(robustSlope, postStartSlope);

  let pattern: TrendPattern = 'stable';
  let patternLabel = 'Stable performance';
  let isChanged = false;
  let isRecovering = false;

  const lastStepDrop =
    allValues.length >= 2
      ? roundOneDecimal(allValues[allValues.length - 2] - allValues[allValues.length - 1])
      : 0;
  const previousPeriodNearBaseline =
    allValues.length >= 2 &&
    Math.abs(allValues[allValues.length - 2] - historicalMedian) <= 6;

  if (reboundedFromDip) {
    pattern = 'recovery';
    patternLabel = 'Recovery observed';
    isRecovering = true;
  } else if (
    latestDrop >= effectiveDropThreshold * 1.25 &&
    lastStepDrop >= effectiveDropThreshold * 1.25 &&
    previousPeriodNearBaseline
  ) {
    pattern = 'sudden_change';
    patternLabel = 'Sudden change';
    isChanged = true;
  } else if (
    recentDrop >= baseDropThreshold + 5 &&
    trailingDeclines >= thresholds.persistenceRequirement &&
    effectiveSlope <= -2.0
  ) {
    pattern = 'persistent_decline';
    patternLabel = 'Persistent decline';
    isChanged = true;
  } else if (
    recentDrop >= effectiveDropThreshold &&
    trailingDeclines >= thresholds.persistenceRequirement &&
    effectiveSlope <= -2.0
  ) {
    if (recentDrop >= effectiveDropThreshold + 5) {
      pattern = 'persistent_decline';
      patternLabel = 'Persistent decline';
    } else {
      pattern = 'gradual_decline';
      patternLabel = 'Gradual decline';
    }
    isChanged = true;
  } else if (
    latestDrop >= effectiveDropThreshold * 1.25 &&
    trailingDeclines >= 1 &&
    recentDrop >= effectiveDropThreshold * 0.7
  ) {
    pattern = 'sudden_change';
    patternLabel = 'Sudden change';
    isChanged = true;
  } else if (
    recentDrop >= effectiveDropThreshold &&
    effectiveSlope <= -1.5
  ) {
    pattern = 'gradual_decline';
    patternLabel = 'Gradual decline';
    isChanged = true;
  }

  const domainLabel =
    domain === 'attendance'
      ? 'Attendance'
      : subjectEvaluated
        ? `${subjectEvaluated} assessments`
        : 'Assessments';

  const histRange = formatPeriodSpan(historicalSlice, 'dash');
  const recentPeriodRange = formatPeriodSpan(recentSlice, 'to');
  const recentRangeDash = formatPeriodSpan(recentSlice, 'dash');
  const latestDelta = roundOneDecimal(latestValue - historicalMedian);

  const evidenceDetails: string[] = [];
  if (missingCount > 0) {
    evidenceDetails.push(`${missingCount} unrecorded excluded (not counted as zero)`);
  }
  if (holidayAdjustedPeriods > 0) {
    evidenceDetails.push(`${holidayAdjustedPeriods} holiday-adjusted calendar window(s)`);
  }
  if (domain === 'academic' && contextNotes.length > 0) {
    evidenceDetails.push(contextNotes.join('; '));
  }
  const detailSuffix =
    evidenceDetails.length > 0 ? ` · ${evidenceDetails.join('; ')}.` : '.';

  const evidenceSummary =
    pattern === 'sudden_change' && deltaFromBaseline >= 0
      ? `${domainLabel}: historical median ${historicalMedian}% (${histRange}) compared with ${recentMedian}% recent median (${recentRangeDash}, ${
          deltaFromBaseline > 0 ? `+${deltaFromBaseline}` : deltaFromBaseline
        } pts) and latest ${latestValue}% (${latestDelta} pts from baseline)${detailSuffix}`
      : `${domainLabel}: historical median ${historicalMedian}% (${histRange}) compared with ${recentMedian}% recent (${recentRangeDash}, latest ${latestValue}%, ${
          deltaFromBaseline > 0 ? `+${deltaFromBaseline}` : deltaFromBaseline
        } pts)${detailSuffix}`;

  const sufficiencyParts = [`${validCount} recorded periods`];
  if (missingCount > 0) {
    sufficiencyParts.push(`${missingCount} unrecorded excluded (not counted as zero)`);
  }
  if (holidayAdjustedPeriods > 0) {
    sufficiencyParts.push(`${holidayAdjustedPeriods} holiday-adjusted calendar window(s)`);
  }

  return {
    validCount,
    missingCount,
    holidayAdjustedPeriods,
    historicalMedian,
    historicalMad,
    recentMedian,
    latestValue,
    deltaFromBaseline,
    robustSlope,
    pattern,
    patternLabel,
    isChanged,
    isRecovering,
    isSufficient: true,
    sufficiencyNote: `${domainPrefix}: Sufficient data (${sufficiencyParts.join('; ')}).`,
    evidenceSummary,
    recentPeriodRange,
    subjectEvaluated,
    contextNotes,
  };
}

export function analyzeStudentSignals(
  student: StudentRecord,
  thresholds: EarlyWarningThresholds
): {
  attendanceAnalysis: SignalAnalysis;
  academicAnalysis: SignalAnalysis;
} {
  const attendanceObs = student.attendanceObservations.map((a) => ({
    period: a.period,
    value:
      a.daysPresent !== null && a.schoolDaysOpen > 0
        ? roundOneDecimal((a.daysPresent / a.schoolDaysOpen) * 100)
        : null,
    note: a.holidayNote,
  }));

  const holidayAdjustedPeriods = student.attendanceObservations.filter((a) =>
    Boolean(a.holidayNote)
  ).length;

  const attendanceAnalysis = analyzeSeries({
    observations: attendanceObs,
    dropThreshold: thresholds.attendanceDropThreshold,
    thresholds,
    domain: 'attendance',
    holidayAdjustedPeriods,
  });

  // Same-subject comparison: filter to student's primarySubject so unrelated subjects aren't mixed
  const sameSubjectAssessments = student.assessmentObservations.filter(
    (s) => s.subject === student.primarySubject
  );
  const sourceAssessments =
    sameSubjectAssessments.length > 0
      ? sameSubjectAssessments
      : student.assessmentObservations;

  const academicObs = sourceAssessments.map((s) => {
    // Account gently for elevated-difficulty benchmark assessments (+4 pts normalization for trend stability)
    const adjustedScore =
      s.score === null
        ? null
        : s.difficulty === 'elevated'
          ? Math.min(100, s.score + 4)
          : s.score;
    return {
      period: s.period,
      value: adjustedScore,
      note:
        s.score !== null && s.difficulty === 'elevated'
          ? s.curriculumNote
            ? `Elevated difficulty accounted for (+4 pt normalization): ${s.curriculumNote}`
            : 'Elevated assessment difficulty accounted for (+4 pt normalization)'
          : s.curriculumNote,
    };
  });

  const academicAnalysis = analyzeSeries({
    observations: academicObs,
    dropThreshold: thresholds.academicDropThreshold,
    thresholds,
    domain: 'academic',
    subjectEvaluated: student.primarySubject,
  });

  return { attendanceAnalysis, academicAnalysis };
}

function determineReviewPriority(
  attendanceAnalysis: SignalAnalysis,
  academicAnalysis: SignalAnalysis,
  thresholds: EarlyWarningThresholds
): {
  priority: ReviewPriority;
  label: string;
  reason: string;
} {
  const attChanged = attendanceAnalysis.isChanged;
  const acadChanged = academicAnalysis.isChanged;
  const attDrop = Math.abs(Math.min(0, attendanceAnalysis.deltaFromBaseline ?? 0));
  const acadDrop = Math.abs(Math.min(0, academicAnalysis.deltaFromBaseline ?? 0));
  const maxDrop = Math.max(attDrop, acadDrop);

  const highMagnitudeCutoff =
    Math.max(thresholds.attendanceDropThreshold, thresholds.academicDropThreshold) + 6;

  if (attChanged && acadChanged) {
    return {
      priority: 'prompt_review_recommended',
      label: 'Prompt teacher review recommended',
      reason:
        'Both attendance and academic trends shifted independently relative to the student’s own historical baseline.',
    };
  }

  if (
    (attChanged || acadChanged) &&
    (maxDrop >= highMagnitudeCutoff ||
      attendanceAnalysis.pattern === 'persistent_decline' ||
      academicAnalysis.pattern === 'persistent_decline')
  ) {
    return {
      priority: 'prompt_review_recommended',
      label: 'Prompt teacher review recommended',
      reason: `Observed a persistent or substantial shift (-${roundOneDecimal(
        maxDrop
      )} pts relative to personal median baseline) with sufficient recorded history.`,
    };
  }

  if (attChanged || acadChanged) {
    return {
      priority: 'teacher_review_recommended',
      label: 'Teacher review recommended',
      reason:
        'A sustained or notable shift from the student’s historical baseline was detected across sufficient observations.',
    };
  }

  return {
    priority: 'routine_monitoring',
    label: 'Routine monitoring',
    reason:
      attendanceAnalysis.isRecovering || academicAnalysis.isRecovering
        ? 'Positive recovery trend observed following an earlier dip; continue routine check-ins.'
        : 'Insufficient historical observations to establish a confident trend; continue collecting routine records.',
  };
}

export function evaluateStudentWarning(
  student: StudentRecord,
  thresholds: EarlyWarningThresholds,
  detectionDate = getLocalDateISO()
): EarlyWarning | null {
  const { attendanceAnalysis, academicAnalysis } = analyzeStudentSignals(
    student,
    thresholds
  );

  const anyInsufficient =
    !attendanceAnalysis.isSufficient || !academicAnalysis.isSufficient;
  const anyChanged = attendanceAnalysis.isChanged || academicAnalysis.isChanged;
  const anyRecovering =
    !anyChanged && (attendanceAnalysis.isRecovering || academicAnalysis.isRecovering);

  if (!anyInsufficient && !anyChanged && !anyRecovering) {
    return null;
  }

  let classification: SignalClassification;
  let signalLabel: string;

  if (attendanceAnalysis.isChanged && academicAnalysis.isChanged) {
    classification = 'both_changed';
    signalLabel = 'Both attendance and academic trends changed';
  } else if (attendanceAnalysis.isChanged) {
    classification = 'attendance_changed';
    signalLabel = 'Attendance pattern has changed';
  } else if (academicAnalysis.isChanged) {
    classification = 'academic_changed';
    signalLabel = 'Academic trend requires review';
  } else if (anyRecovering) {
    classification = 'recovery_observed';
    signalLabel = 'Recovery observed';
  } else {
    classification = 'insufficient_data';
    signalLabel = 'Insufficient data to assess trend';
  }

  const priorityInfo = determineReviewPriority(
    attendanceAnalysis,
    academicAnalysis,
    thresholds
  );

  const currentScore = academicAnalysis.latestValue;
  const currentAttendance = attendanceAnalysis.latestValue;
  const isPassing =
    currentScore !== null && currentScore >= thresholds.passingScoreReference;

  const attRange = attendanceAnalysis.recentPeriodRange ?? 'No recorded periods';
  const acadRange = academicAnalysis.recentPeriodRange ?? 'No recorded periods';

  let observationPeriod = attRange;
  if (
    attendanceAnalysis.validCount > 0 &&
    academicAnalysis.validCount > 0 &&
    attRange === acadRange
  ) {
    observationPeriod = attRange;
  } else if (classification === 'attendance_changed') {
    observationPeriod =
      academicAnalysis.validCount === 0
        ? `Attendance: ${attRange} (${student.primarySubject}: no recorded periods)`
        : `Attendance: ${attRange} · ${student.primarySubject}: ${acadRange}`;
  } else if (classification === 'academic_changed') {
    observationPeriod =
      attendanceAnalysis.validCount === 0
        ? `${student.primarySubject}: ${acadRange} (Attendance: no recorded periods)`
        : `${student.primarySubject}: ${acadRange} · Attendance: ${attRange}`;
  } else {
    observationPeriod = `Attendance: ${attRange} · ${student.primarySubject}: ${acadRange}`;
  }

  const historicalPatternParts: string[] = [];
  if (attendanceAnalysis.historicalMedian !== null) {
    historicalPatternParts.push(
      `Attendance median was ${attendanceAnalysis.historicalMedian}%`
    );
  }
  if (academicAnalysis.historicalMedian !== null) {
    historicalPatternParts.push(
      `${student.primarySubject} median was ${academicAnalysis.historicalMedian}%`
    );
  }
  const historicalPatternSummary =
    historicalPatternParts.length > 0
      ? historicalPatternParts.join(' · ')
      : 'Earlier baseline still being established.';

  const recentParts: string[] = [];
  if (attendanceAnalysis.recentMedian !== null) {
    recentParts.push(
      `Attendance recent ${attendanceAnalysis.recentMedian}% (latest ${attendanceAnalysis.latestValue}%)`
    );
  }
  if (academicAnalysis.recentMedian !== null) {
    recentParts.push(
      `${student.primarySubject} recent ${academicAnalysis.recentMedian}% (latest ${academicAnalysis.latestValue}%)`
    );
  }
  const recentMeasurementSummary =
    recentParts.length > 0 ? recentParts.join(' · ') : 'Awaiting recent records.';

  const describeChangedDomain = (analysis: SignalAnalysis, label: string): string => {
    const latestDelta =
      analysis.latestValue !== null && analysis.historicalMedian !== null
        ? roundOneDecimal(analysis.latestValue - analysis.historicalMedian)
        : null;
    if (
      analysis.pattern === 'sudden_change' &&
      (analysis.deltaFromBaseline ?? 0) >= 0 &&
      latestDelta !== null
    ) {
      return `Sudden latest-period drop (${latestDelta} pts from personal ${label} baseline; recent window median ${analysis.recentMedian}% vs ${analysis.historicalMedian}% baseline)`;
    }
    return `${analysis.patternLabel} in ${label} (${analysis.deltaFromBaseline} pts from personal baseline)`;
  };

  const requiredMinObs = Math.max(2, thresholds.minimumObservations);
  let directionOfChange = 'No sustained shift';
  if (classification === 'insufficient_data') {
    if (!attendanceAnalysis.isSufficient && !academicAnalysis.isSufficient) {
      directionOfChange =
        'Cannot assess direction yet (insufficient history in attendance and academics)';
    } else if (!attendanceAnalysis.isSufficient) {
      directionOfChange = `Cannot assess attendance direction yet (insufficient history); ${student.primarySubject} shows no downward shift`;
    } else {
      directionOfChange = `Cannot assess ${student.primarySubject} direction yet (insufficient history); attendance shows no downward shift`;
    }
  } else if (classification === 'recovery_observed') {
    if (attendanceAnalysis.isRecovering && academicAnalysis.isRecovering) {
      directionOfChange = `Upward rebound toward personal baseline in attendance and ${student.primarySubject}`;
    } else if (attendanceAnalysis.isRecovering) {
      directionOfChange = `Upward rebound in attendance toward personal baseline${
        !academicAnalysis.isSufficient
          ? `; ${student.primarySubject} cannot be assessed reliably yet`
          : ''
      }`;
    } else {
      directionOfChange = `Upward rebound in ${student.primarySubject} toward personal baseline${
        !attendanceAnalysis.isSufficient
          ? '; attendance cannot be assessed reliably yet'
          : ''
      }`;
    }
  } else if (classification === 'both_changed') {
    directionOfChange = `${describeChangedDomain(
      attendanceAnalysis,
      'attendance'
    )} and ${describeChangedDomain(academicAnalysis, student.primarySubject)}`;
  } else if (classification === 'attendance_changed') {
    const baseDir = describeChangedDomain(attendanceAnalysis, 'attendance');
    if (!academicAnalysis.isSufficient) {
      directionOfChange = `${baseDir}; ${student.primarySubject} cannot be assessed reliably yet (${academicAnalysis.validCount} of ${requiredMinObs} recorded)`;
    } else if (academicAnalysis.isRecovering) {
      directionOfChange = `${baseDir}; ${student.primarySubject} shows recovery toward personal baseline`;
    } else {
      directionOfChange = baseDir;
    }
  } else {
    const baseDir = describeChangedDomain(academicAnalysis, student.primarySubject);
    if (!attendanceAnalysis.isSufficient) {
      directionOfChange = `${baseDir}; attendance cannot be assessed reliably yet (${attendanceAnalysis.validCount} of ${requiredMinObs} recorded)`;
    } else if (attendanceAnalysis.isRecovering) {
      directionOfChange = `${baseDir}; attendance shows recovery toward personal baseline`;
    } else {
      directionOfChange = baseDir;
    }
  }

  const passingContext =
    academicAnalysis.isChanged && isPassing && currentScore !== null
      ? ` Note: ${student.name} remains above the ${thresholds.passingScoreReference}% passing mark (${currentScore}%), yet shows a personal downward shift.`
      : '';

  const missingDomainText =
    !attendanceAnalysis.isSufficient && !academicAnalysis.isSufficient
      ? 'attendance and academic'
      : !attendanceAnalysis.isSufficient
        ? 'attendance'
        : student.primarySubject;

  let detectionReason = '';
  if (classification === 'insufficient_data') {
    detectionReason = `${student.name} ${
      student.enrollmentStatus === 'newly_enrolled' ? 'is newly enrolled and ' : ''
    }has too few recorded ${missingDomainText} historical observations to establish a reliable personal baseline.`;
  } else if (classification === 'recovery_observed') {
    const recoveredNames =
      attendanceAnalysis.isRecovering && academicAnalysis.isRecovering
        ? `attendance and ${student.primarySubject}`
        : attendanceAnalysis.isRecovering
          ? 'attendance'
          : student.primarySubject;
    const missingOtherNote =
      !attendanceAnalysis.isSufficient
        ? ' Attendance cannot be assessed reliably yet due to insufficient records.'
        : !academicAnalysis.isSufficient
          ? ` ${student.primarySubject} cannot be assessed reliably yet due to insufficient records.`
          : '';
    detectionReason = `Following an earlier dip, ${student.name}'s recent ${recoveredNames} observations show positive recovery toward their personal baseline.${missingOtherNote}`;
  } else if (classification === 'both_changed') {
    detectionReason = `May need support: both ${student.name}'s attendance and ${student.primarySubject} trends differ from their own historical performance.${passingContext}`;
  } else if (classification === 'attendance_changed') {
    const otherContext = !academicAnalysis.isSufficient
      ? ` ${student.primarySubject} cannot be assessed reliably yet due to insufficient recorded assessments.`
      : academicAnalysis.isRecovering
        ? ` ${student.primarySubject} shows positive recovery toward their personal baseline.`
        : '';
    detectionReason = `May need support: ${student.name}'s attendance pattern differs from their own historical performance.${otherContext}`;
  } else {
    const otherContext = !attendanceAnalysis.isSufficient
      ? ' Attendance cannot be assessed reliably yet due to insufficient recorded windows.'
      : attendanceAnalysis.isRecovering
        ? ' Attendance shows positive recovery toward their personal baseline.'
        : '';
    detectionReason = `May need support: ${student.name}'s ${student.primarySubject} pattern differs from their own historical performance.${passingContext}${otherContext}`;
  }

  const dataSufficiencyLabel = `${attendanceAnalysis.sufficiencyNote} · ${academicAnalysis.sufficiencyNote}`;

  let suggestedNextStep =
    'Improve record completeness before drawing a stronger trend conclusion.';
  if (classification === 'insufficient_data') {
    if (!attendanceAnalysis.isSufficient && !academicAnalysis.isSufficient) {
      suggestedNextStep = `Collect additional attendance and ${student.primarySubject} records to improve completeness before drawing a stronger trend conclusion.`;
    } else if (!attendanceAnalysis.isSufficient) {
      suggestedNextStep =
        'Collect remaining attendance records to improve data completeness before drawing a stronger trend conclusion.';
    } else {
      suggestedNextStep = `Collect remaining ${student.primarySubject} assessment records to improve data completeness before drawing a stronger trend conclusion.`;
    }
  } else if (classification === 'both_changed') {
    suggestedNextStep = `Review recent attendance records and ${student.primarySubject} learning together, and arrange a supportive check-in to explore where additional support may help.`;
  } else if (classification === 'attendance_changed') {
    suggestedNextStep = `Review recent attendance records and notes, and arrange a supportive check-in with the student.${
      !academicAnalysis.isSufficient
        ? ` Also collect remaining ${student.primarySubject} assessment records for completeness.`
        : academicAnalysis.isRecovering
          ? ` Acknowledge positive ${student.primarySubject} recovery during the check-in.`
          : ''
    }`;
  } else if (classification === 'academic_changed') {
    suggestedNextStep = `Review recent ${student.primarySubject} learning, identify where additional support may help, and arrange a supportive check-in.${
      !attendanceAnalysis.isSufficient
        ? ' Also collect remaining attendance records for completeness.'
        : attendanceAnalysis.isRecovering
          ? ' Acknowledge positive attendance recovery during the check-in.'
          : ''
    }`;
  } else if (classification === 'recovery_observed') {
    const recoveredLabel =
      attendanceAnalysis.isRecovering && academicAnalysis.isRecovering
        ? `attendance and ${student.primarySubject}`
        : attendanceAnalysis.isRecovering
          ? 'attendance'
          : student.primarySubject;
    suggestedNextStep = `Acknowledge positive ${recoveredLabel} progress while continuing appropriate monitoring and keeping supports available.${
      !attendanceAnalysis.isSufficient
        ? ' Continue collecting missing attendance records.'
        : !academicAnalysis.isSufficient
          ? ` Continue collecting missing ${student.primarySubject} records.`
          : ''
    }`;
  }

  const technicalSummary = [
    `Attendance: ${attendanceAnalysis.validCount} recorded, ${attendanceAnalysis.missingCount} unrecorded excluded${
      attendanceAnalysis.holidayAdjustedPeriods > 0
        ? `, ${attendanceAnalysis.holidayAdjustedPeriods} holiday-adjusted`
        : ''
    } · Median ${attendanceAnalysis.historicalMedian ?? 'N/A'}% · MAD ${
      attendanceAnalysis.historicalMad ?? 'N/A'
    } pts · Theil-Sen slope ${
      attendanceAnalysis.robustSlope ?? 'N/A'
    } pts/period · Pattern: ${attendanceAnalysis.patternLabel}${
      attendanceAnalysis.contextNotes.length > 0
        ? ` · Notes: ${attendanceAnalysis.contextNotes.join('; ')}`
        : ''
    }`,
    `Academic (${student.primarySubject}): ${academicAnalysis.validCount} recorded, ${academicAnalysis.missingCount} unrecorded excluded · Median ${
      academicAnalysis.historicalMedian ?? 'N/A'
    }% · MAD ${academicAnalysis.historicalMad ?? 'N/A'} pts · Theil-Sen slope ${
      academicAnalysis.robustSlope ?? 'N/A'
    } pts/period · Pattern: ${academicAnalysis.patternLabel}${
      academicAnalysis.contextNotes.length > 0
        ? ` · Notes: ${academicAnalysis.contextNotes.join('; ')}`
        : ''
    }`,
    `Sensitivity settings: ${thresholds.trendSensitivity} · Recent window: ${thresholds.recentWindow} · Baseline window: ${thresholds.historicalWindow} · Min observations: ${thresholds.minimumObservations}`,
  ];

  return {
    studentId: student.id,
    studentName: student.name,
    className: student.className,
    classification,
    signalLabel,
    reviewPriority: priorityInfo.priority,
    priorityLabel: priorityInfo.label,
    priorityReason: priorityInfo.reason,
    observationPeriod,
    historicalPatternSummary,
    recentMeasurementSummary,
    directionOfChange,
    evidence: `${attendanceAnalysis.evidenceSummary} · ${academicAnalysis.evidenceSummary}`,
    attendanceEvidence: attendanceAnalysis.evidenceSummary,
    academicEvidence: academicAnalysis.evidenceSummary,
    dataSufficiencyLabel,
    isDataSufficient:
      attendanceAnalysis.isSufficient && academicAnalysis.isSufficient,
    detectionReason,
    suggestedNextStep,
    dateDetected: detectionDate,
    attendanceAnalysis,
    academicAnalysis,
    currentScore,
    currentAttendance,
    isPassing,
    technicalSummary,
  };
}

export function detectAllWarnings(
  students: StudentRecord[],
  thresholds: EarlyWarningThresholds,
  detectionDate = getLocalDateISO()
): EarlyWarning[] {
  const warnings: EarlyWarning[] = [];
  for (const student of students) {
    const warning = evaluateStudentWarning(student, thresholds, detectionDate);
    if (warning) {
      warnings.push(warning);
    }
  }

  const priorityRank: Record<ReviewPriority, number> = {
    prompt_review_recommended: 0,
    teacher_review_recommended: 1,
    routine_monitoring: 2,
  };

  return warnings.sort((a, b) => {
    const rankDiff = priorityRank[a.reviewPriority] - priorityRank[b.reviewPriority];
    if (rankDiff !== 0) return rankDiff;
    const dropA =
      Math.abs(Math.min(0, a.attendanceAnalysis.deltaFromBaseline ?? 0)) +
      Math.abs(Math.min(0, a.academicAnalysis.deltaFromBaseline ?? 0));
    const dropB =
      Math.abs(Math.min(0, b.attendanceAnalysis.deltaFromBaseline ?? 0)) +
      Math.abs(Math.min(0, b.academicAnalysis.deltaFromBaseline ?? 0));
    return dropB - dropA;
  });
}

export function buildSimulatedOutreachMessage(
  student: StudentRecord,
  warning: EarlyWarning | null
): string {
  const firstName = student.name.split(' ')[0];
  if (!warning || warning.classification === 'insufficient_data') {
    return `Hello ${student.guardianName}, this is a gentle check-in from ${student.name}'s school regarding ${firstName}'s learning progress in ${student.className}. Please let us know if there is any way we can support ${firstName}.`;
  }

  if (warning.classification === 'attendance_changed') {
    return `Hello, ${firstName}'s attendance has recently declined. We would like to understand if there is anything affecting ${firstName}'s school attendance or learning. How can we support ${firstName}?`;
  }
  if (warning.classification === 'academic_changed') {
    return `Hello, we noticed ${firstName}'s recent ${student.primarySubject} scores have changed compared with earlier in the term. We would like to understand if anything is affecting ${firstName}'s learning. How can we support ${firstName}?`;
  }
  if (warning.classification === 'recovery_observed') {
    const attRecovering = warning.attendanceAnalysis.isRecovering;
    const acadRecovering = warning.academicAnalysis.isRecovering;

    if (attRecovering && acadRecovering) {
      return `Hello ${student.guardianName}, we wanted to share an encouraging update that ${firstName}'s recent attendance and ${student.primarySubject} progress are rebounding well. Please let us know if there is anything else we can support.`;
    }
    if (attRecovering) {
      return `Hello ${student.guardianName}, we wanted to share an encouraging update that ${firstName}'s recent attendance is rebounding well. Please let us know if there is anything else we can support.`;
    }
    return `Hello ${student.guardianName}, we wanted to share an encouraging update that ${firstName}'s recent ${student.primarySubject} progress is rebounding well. Please let us know if there is anything else we can support.`;
  }
  return `Hello, ${firstName}'s attendance and recent ${student.primarySubject} scores have shifted compared with earlier in the term. We would like to understand if there is anything affecting ${firstName}'s school attendance or learning. How can we support ${firstName}?`;
}

export function getSuggestedNextStep(
  warning: EarlyWarning,
  outreach?: ParentOutreachRecord
): string {
  if (outreach?.responseStatus === 'responded' && outreach.selectedChoiceCode) {
    const matched = PARENT_REASON_OPTIONS.find(
      (opt) => opt.code === outreach.selectedChoiceCode
    );
    if (matched) {
      return matched.suggestedSupport;
    }
  }
  return warning.suggestedNextStep;
}

export function computePeriodTrends(students: StudentRecord[]): {
  period: string;
  avgAttendance: number | null;
  avgAcademic: number | null;
}[] {
  if (students.length === 0) return [];
  const periodCount = students[0].attendanceObservations.length;
  const trends: {
    period: string;
    avgAttendance: number | null;
    avgAcademic: number | null;
  }[] = [];

  for (let i = 0; i < periodCount; i++) {
    const periodLabel =
      students[0].attendanceObservations[i]?.period ?? `Period ${i + 1}`;
    const attValues: number[] = [];
    const acadValues: number[] = [];

    for (const s of students) {
      const attObs = s.attendanceObservations[i];
      if (attObs && attObs.daysPresent !== null && attObs.schoolDaysOpen > 0) {
        attValues.push((attObs.daysPresent / attObs.schoolDaysOpen) * 100);
      }
      const acadObs = s.assessmentObservations[i];
      if (acadObs && acadObs.score !== null) {
        acadValues.push(acadObs.score);
      }
    }

    const avgAtt =
      attValues.length > 0
        ? roundOneDecimal(attValues.reduce((a, b) => a + b, 0) / attValues.length)
        : null;
    const avgAcad =
      acadValues.length > 0
        ? roundOneDecimal(acadValues.reduce((a, b) => a + b, 0) / acadValues.length)
        : null;

    trends.push({
      period: periodLabel,
      avgAttendance: avgAtt,
      avgAcademic: avgAcad,
    });
  }

  return trends;
}

export function computeWindowComparisonForDisplay(
  student: StudentRecord,
  thresholds: EarlyWarningThresholds
): {
  attendanceBaseline: number | null;
  attendanceRecent: number | null;
  attendanceDelta: number | null;
  attendanceLatest: number | null;
  academicBaseline: number | null;
  academicRecent: number | null;
  academicDelta: number | null;
  academicLatest: number | null;
} {
  const { attendanceAnalysis, academicAnalysis } = analyzeStudentSignals(
    student,
    thresholds
  );
  return {
    attendanceBaseline: attendanceAnalysis.historicalMedian,
    attendanceRecent: attendanceAnalysis.recentMedian,
    attendanceDelta: attendanceAnalysis.deltaFromBaseline,
    attendanceLatest: attendanceAnalysis.latestValue,
    academicBaseline: academicAnalysis.historicalMedian,
    academicRecent: academicAnalysis.recentMedian,
    academicDelta: academicAnalysis.deltaFromBaseline,
    academicLatest: academicAnalysis.latestValue,
  };
}
