import type {
  AgentId,
  EarlyWarning,
  ParentOutreachRecord,
  ParentPartnershipAgentOutput,
  StudentRecord,
  StudentSupportAgentOutput,
  TeacherSupportAgentOutput,
} from '../types/nova';
import { enforceCanonicalMeetingOptionsInDraft } from '../data/meetingOptions';

export interface AgentServerStatus {
  configured: boolean;
  model: string;
  agents: AgentId[];
  orchestrator: string;
  simulatedOutreachOnly: boolean;
}

export interface AgentApiError {
  status: number;
  code: string;
  error: string;
  hint?: string;
}

export async function fetchAgentServerStatus(): Promise<AgentServerStatus | null> {
  try {
    const res = await fetch('/api/agents/status');
    if (!res.ok) return null;
    return (await res.json()) as AgentServerStatus;
  } catch {
    return null;
  }
}

export interface RunAgentClientParams {
  agentId: AgentId;
  mode?: 'draft_outreach' | 'handle_response';
  student: StudentRecord;
  warning: EarlyWarning;
  outreach?: ParentOutreachRecord;
  teacherContextNote?: string;
  teacherDraftOverride?: string;
  signal?: AbortSignal;
}

type RunAgentSuccess<T> = {
  ok: true;
  model: string;
  generatedAt: string;
  output: T;
};

type RunAgentFailure = {
  ok: false;
  error: AgentApiError;
};

export async function runServerAgent(
  params: RunAgentClientParams & { agentId: 'teacher_support' }
): Promise<RunAgentSuccess<TeacherSupportAgentOutput> | RunAgentFailure>;
export async function runServerAgent(
  params: RunAgentClientParams & { agentId: 'student_support' }
): Promise<RunAgentSuccess<StudentSupportAgentOutput> | RunAgentFailure>;
export async function runServerAgent(
  params: RunAgentClientParams & {
    agentId: 'parent_partnership';
    mode: 'draft_outreach' | 'handle_response';
  }
): Promise<RunAgentSuccess<ParentPartnershipAgentOutput> | RunAgentFailure>;
export async function runServerAgent(
  params: RunAgentClientParams
): Promise<
  | RunAgentSuccess<
      | TeacherSupportAgentOutput
      | StudentSupportAgentOutput
      | ParentPartnershipAgentOutput
    >
  | RunAgentFailure
> {
  const {
    student,
    warning,
    outreach,
    agentId,
    mode,
    teacherContextNote,
    teacherDraftOverride,
    signal,
  } = params;

  const safeText = (value: unknown, fallback = ''): string =>
    typeof value === 'string' ? value.trim() : fallback;
  const safeNum = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;

  const payload = {
    agentId,
    mode,
    student: {
      id: safeText(student.id),
      name: safeText(student.name),
      className: safeText(student.className),
      guardianName: safeText(student.guardianName, 'Caregiver'),
      primarySubject: safeText(student.primarySubject, 'Core Subject'),
      enrollmentStatus:
        student.enrollmentStatus === 'newly_enrolled'
          ? 'newly_enrolled'
          : 'continuing',
    },
    warning: {
      signalLabel: safeText(warning.signalLabel, 'Early-warning signal'),
      priorityLabel: safeText(warning.priorityLabel, 'Teacher review recommended'),
      observationPeriod: safeText(warning.observationPeriod),
      directionOfChange: safeText(warning.directionOfChange),
      attendanceEvidence: safeText(warning.attendanceEvidence),
      academicEvidence: safeText(warning.academicEvidence),
      dataSufficiencyLabel: safeText(warning.dataSufficiencyLabel),
      detectionReason: safeText(warning.detectionReason),
      isPassing: Boolean(warning.isPassing),
      currentScore: safeNum(warning.currentScore),
      currentAttendance: safeNum(warning.currentAttendance),
    },
    caregiverContext:
      agentId === 'student_support'
        ? outreach
          ? {
              responseStatus:
                outreach.responseStatus === 'responded'
                  ? 'responded'
                  : 'awaiting',
              selectedChoiceCode: outreach.selectedChoiceCode ?? null,
              selectedReasonLabel: null,
              parentNote: '',
            }
          : undefined
        : outreach
          ? {
              responseStatus:
                outreach.responseStatus === 'responded'
                  ? 'responded'
                  : 'awaiting',
              selectedChoiceCode: outreach.selectedChoiceCode ?? null,
              selectedReasonLabel: outreach.selectedReasonLabel ?? null,
              parentNote: safeText(outreach.parentNote),
              meetingPreference: outreach.meetingPreference
                ? {
                    requested: Boolean(outreach.meetingPreference.requested),
                    preferredChannel:
                      outreach.meetingPreference.preferredChannel || 'phone',
                    preferredDays: safeText(
                      outreach.meetingPreference.preferredDays
                    ),
                    preferredTimeWindow: safeText(
                      outreach.meetingPreference.preferredTimeWindow
                    ),
                    languageOrAccessNote: safeText(
                      outreach.meetingPreference.languageOrAccessNote
                    ),
                    selectedOptionId:
                      safeText(outreach.meetingPreference.selectedOptionId) ||
                      undefined,
                    selectedOptionCode:
                      safeText(outreach.meetingPreference.selectedOptionCode) ||
                      undefined,
                    selectedOptionLabel:
                      safeText(outreach.meetingPreference.selectedOptionLabel) ||
                      undefined,
                  }
                : undefined,
            }
          : undefined,
    teacherContextNote: safeText(teacherContextNote) || undefined,
    teacherDraftOverride: safeText(teacherDraftOverride) || undefined,
  };

  try {
    const res = await fetch('/api/agents/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: {
          status: res.status,
          code: typeof data.code === 'string' ? data.code : 'REQUEST_FAILED',
          error:
            typeof data.error === 'string'
              ? data.error
              : 'Unable to run AI agent right now.',
          hint: typeof data.hint === 'string' ? data.hint : undefined,
        },
      };
    }

    const generatedAt =
      typeof data.generatedAt === 'string'
        ? data.generatedAt
        : new Date().toISOString();
    const model = typeof data.model === 'string' ? data.model : 'gemini-helium';
    const rawOut =
      data.output && typeof data.output === 'object'
        ? (data.output as Record<string, unknown>)
        : {};

    if (agentId === 'teacher_support') {
      const rawDraft = String(rawOut.suggestedOutreachDraft ?? '').trim();
      const briefSummary = String(rawOut.briefSummary ?? '').trim();
      const recommendedClassroomActions = Array.isArray(
        rawOut.recommendedClassroomActions
      )
        ? rawOut.recommendedClassroomActions.map((s) => String(s).trim()).filter(Boolean)
        : [];
      if (!briefSummary || recommendedClassroomActions.length === 0 || !rawDraft) {
        return {
          ok: false,
          error: {
            status: 502,
            code: 'INCOMPLETE_MODEL_OUTPUT',
            error:
              'Teacher Support Agent returned an incomplete briefing. Please retry.',
          },
        };
      }
      const output: TeacherSupportAgentOutput = {
        briefSummary,
        keySignals: Array.isArray(rawOut.keySignals)
          ? rawOut.keySignals.map((s) => String(s).trim()).filter(Boolean)
          : [],
        recommendedClassroomActions,
        parentEngagementRationale: String(
          rawOut.parentEngagementRationale ?? ''
        ).trim(),
        suggestedOutreachDraft: enforceCanonicalMeetingOptionsInDraft(rawDraft),
        checkInPriority:
          rawOut.checkInPriority === 'prompt' || rawOut.checkInPriority === 'soon'
            ? rawOut.checkInPriority
            : 'routine',
        generatedAt,
        model,
      };
      return { ok: true, model, generatedAt, output };
    }

    if (agentId === 'student_support') {
      const studentCheckInScript = String(
        rawOut.studentCheckInScript ?? ''
      ).trim();
      const strengthsToAffirm = Array.isArray(rawOut.strengthsToAffirm)
        ? rawOut.strengthsToAffirm.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const learningSupports = Array.isArray(rawOut.learningSupports)
        ? rawOut.learningSupports.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const twoWeekGoal = String(rawOut.twoWeekGoal ?? '').trim();
      const studentFriendlyNote = String(
        rawOut.studentFriendlyNote ?? ''
      ).trim();

      if (
        !studentCheckInScript ||
        strengthsToAffirm.length === 0 ||
        learningSupports.length === 0 ||
        !twoWeekGoal ||
        !studentFriendlyNote
      ) {
        return {
          ok: false,
          error: {
            status: 502,
            code: 'INCOMPLETE_MODEL_OUTPUT',
            error:
              'Student Support Agent returned an incomplete plan. Please retry or use a clearly labeled fallback draft.',
          },
        };
      }

      const output: StudentSupportAgentOutput = {
        studentCheckInScript,
        strengthsToAffirm,
        learningSupports,
        twoWeekGoal,
        studentFriendlyNote,
        privacyVerified: Boolean(data.privacyVerified ?? true),
        isFallbackDraft: false,
        generatedAt,
        model,
      };
      return { ok: true, model, generatedAt, output };
    }

    const rawOutreach =
      typeof rawOut.outreachMessageDraft === 'string'
        ? rawOut.outreachMessageDraft.trim()
        : '';
    const output: ParentPartnershipAgentOutput = {
      outreachMessageDraft: rawOutreach
        ? enforceCanonicalMeetingOptionsInDraft(rawOutreach)
        : undefined,
      empatheticAcknowledgment:
        typeof rawOut.empatheticAcknowledgment === 'string'
          ? rawOut.empatheticAcknowledgment.trim()
          : undefined,
      contextSynthesis:
        typeof rawOut.contextSynthesis === 'string'
          ? rawOut.contextSynthesis.trim()
          : undefined,
      meetingAgendaSuggestion:
        typeof rawOut.meetingAgendaSuggestion === 'string'
          ? rawOut.meetingAgendaSuggestion.trim()
          : undefined,
      recommendedFollowUpWindow:
        typeof rawOut.recommendedFollowUpWindow === 'string'
          ? rawOut.recommendedFollowUpWindow.trim()
          : undefined,
      generatedAt,
      model,
    };
    return { ok: true, model, generatedAt, output };
  } catch (err) {
    if (
      (err instanceof Error && err.name === 'AbortError') ||
      (signal?.aborted ?? false)
    ) {
      return {
        ok: false,
        error: {
          status: 0,
          code: 'REQUEST_CANCELLED',
          error: 'AI request cancelled.',
        },
      };
    }
    return {
      ok: false,
      error: {
        status: 0,
        code: 'NETWORK_ERROR',
        error:
          err instanceof Error
            ? `Could not reach the NOVA agent server: ${err.message}`
            : 'Could not reach the NOVA agent server.',
        hint: 'Check that the server is running and try again.',
      },
    };
  }
}
