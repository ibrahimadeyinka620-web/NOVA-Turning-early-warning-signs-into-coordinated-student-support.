import {
  DEFAULT_THRESHOLDS,
  INITIAL_PARENT_OUTREACH,
  INITIAL_STUDENTS,
  INITIAL_TEACHER_CASES,
} from '../data/sampleStudents';
import {
  AgentWorkflowState,
  EarlyWarningThresholds,
  ParentOutreachRecord,
  StudentRecord,
  TeacherSupportCase,
} from '../types/nova';

const STORAGE_KEY = 'nova_early_support_state_v2';

export interface PersistedNovaState {
  students: StudentRecord[];
  thresholds: EarlyWarningThresholds;
  parentOutreach: Record<string, ParentOutreachRecord>;
  teacherCases: Record<string, TeacherSupportCase>;
  agentWorkflows?: Record<string, AgentWorkflowState>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizePersistedNovaState(
  raw: unknown
): PersistedNovaState | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const candidate = raw as Partial<PersistedNovaState>;
  if (
    !Array.isArray(candidate.students) ||
    candidate.students.length === 0 ||
    !Array.isArray(candidate.students[0]?.attendanceObservations) ||
    !Array.isArray(candidate.students[0]?.assessmentObservations) ||
    !isPlainObject(candidate.thresholds) ||
    !isPlainObject(candidate.parentOutreach) ||
    !isPlainObject(candidate.teacherCases)
  ) {
    return null;
  }

  return {
    students: candidate.students,
    thresholds: { ...DEFAULT_THRESHOLDS, ...candidate.thresholds },
    parentOutreach: candidate.parentOutreach,
    teacherCases: candidate.teacherCases,
    agentWorkflows: isPlainObject(candidate.agentWorkflows)
      ? (candidate.agentWorkflows as Record<string, AgentWorkflowState>)
      : {},
  };
}

export function getDefaultNovaState(): PersistedNovaState {
  return {
    students: structuredClone(INITIAL_STUDENTS),
    thresholds: { ...DEFAULT_THRESHOLDS },
    parentOutreach: structuredClone(INITIAL_PARENT_OUTREACH),
    teacherCases: structuredClone(INITIAL_TEACHER_CASES),
    agentWorkflows: {},
  };
}

export function loadNovaState(): PersistedNovaState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return getDefaultNovaState();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return getDefaultNovaState();
    }
    const parsed = JSON.parse(raw) as unknown;
    return normalizePersistedNovaState(parsed) ?? getDefaultNovaState();
  } catch {
    return getDefaultNovaState();
  }
}

export function saveNovaState(state: PersistedNovaState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function resetNovaState(): PersistedNovaState {
  const fresh = getDefaultNovaState();
  saveNovaState(fresh);
  return fresh;
}
