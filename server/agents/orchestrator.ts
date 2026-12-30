import { GoogleGenAI } from '@google/genai';
import { enforceCanonicalMeetingOptionsInDraft } from '../../src/data/meetingOptions.ts';

export const NOVA_AGENT_MODEL = 'gemini-helium';

export type ServerAgentId =
  | 'teacher_support'
  | 'student_support'
  | 'parent_partnership';

export type ParentAgentMode = 'draft_outreach' | 'handle_response';

export interface AgentRunRequest {
  agentId: ServerAgentId;
  mode?: ParentAgentMode;
  student: {
    id: string;
    name: string;
    className: string;
    guardianName: string;
    primarySubject: string;
    enrollmentStatus: 'continuing' | 'newly_enrolled';
  };
  warning: {
    signalLabel: string;
    priorityLabel: string;
    observationPeriod: string;
    directionOfChange: string;
    attendanceEvidence: string;
    academicEvidence: string;
    dataSufficiencyLabel: string;
    detectionReason: string;
    isPassing: boolean;
    currentScore: number | null;
    currentAttendance: number | null;
  };
  caregiverContext?: {
    responseStatus: 'awaiting' | 'responded';
    selectedChoiceCode: string | null;
    selectedReasonLabel: string | null;
    parentNote: string;
    meetingPreference?: {
      requested: boolean;
      preferredChannel: string;
      preferredDays: string;
      preferredTimeWindow: string;
      languageOrAccessNote: string;
      selectedOptionId?: string;
      selectedOptionCode?: string;
      selectedOptionLabel?: string;
    };
  };
  teacherContextNote?: string;
  teacherDraftOverride?: string;
}

export interface AgentErrorResult {
  status: number;
  code: string;
  error: string;
  hint?: string;
}

const VALID_AGENTS = new Set<string>([
  'teacher_support',
  'student_support',
  'parent_partnership',
]);

const VALID_PARENT_MODES = new Set<string>([
  'draft_outreach',
  'handle_response',
]);

const VALID_MEETING_CHANNELS = new Set<string>([
  'in_person',
  'phone',
  'video',
  'no_meeting_needed',
]);

function clampText(value: unknown, maxLen = 1000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function extractJsonObjectText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function asNonEmptyStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

export function validateAgentOutput(
  agentId: ServerAgentId,
  mode: ParentAgentMode | undefined,
  parsed: Record<string, unknown>
):
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: AgentErrorResult } {
  if (agentId === 'teacher_support') {
    const briefSummary = clampText(parsed.briefSummary, 2000);
    const keySignals = asNonEmptyStringArray(parsed.keySignals);
    const recommendedClassroomActions = asNonEmptyStringArray(
      parsed.recommendedClassroomActions
    );
    const parentEngagementRationale = clampText(
      parsed.parentEngagementRationale,
      1200
    );
    const rawDraft = clampText(parsed.suggestedOutreachDraft, 2000);
    if (
      !briefSummary ||
      recommendedClassroomActions.length === 0 ||
      !rawDraft
    ) {
      return {
        ok: false,
        error: {
          status: 502,
          code: 'INCOMPLETE_MODEL_OUTPUT',
          error:
            'The Teacher Support Agent returned an incomplete briefing. Please retry.',
        },
      };
    }
    const checkInPriority =
      parsed.checkInPriority === 'prompt' || parsed.checkInPriority === 'soon'
        ? parsed.checkInPriority
        : 'routine';
    return {
      ok: true,
      value: {
        briefSummary,
        keySignals,
        recommendedClassroomActions,
        parentEngagementRationale,
        suggestedOutreachDraft: enforceCanonicalMeetingOptionsInDraft(rawDraft),
        checkInPriority,
      },
    };
  }

  if (agentId === 'student_support') {
    const studentCheckInScript = clampText(parsed.studentCheckInScript, 2000);
    const strengthsToAffirm = asNonEmptyStringArray(parsed.strengthsToAffirm);
    const learningSupports = asNonEmptyStringArray(parsed.learningSupports);
    const twoWeekGoal = clampText(parsed.twoWeekGoal, 800);
    const studentFriendlyNote = clampText(parsed.studentFriendlyNote, 1200);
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
            'The Student Support Agent returned an incomplete support plan. Please retry.',
        },
      };
    }
    return {
      ok: true,
      value: {
        studentCheckInScript,
        strengthsToAffirm,
        learningSupports,
        twoWeekGoal,
        studentFriendlyNote,
      },
    };
  }

  if (mode === 'draft_outreach') {
    const rawDraft = clampText(parsed.outreachMessageDraft, 2000);
    const recommendedFollowUpWindow =
      clampText(parsed.recommendedFollowUpWindow, 300) ||
      'Check for reply in 3 school days';
    if (!rawDraft) {
      return {
        ok: false,
        error: {
          status: 502,
          code: 'INCOMPLETE_MODEL_OUTPUT',
          error:
            'The Parent Partnership Agent returned an empty outreach draft. Please retry.',
        },
      };
    }
    return {
      ok: true,
      value: {
        outreachMessageDraft: enforceCanonicalMeetingOptionsInDraft(rawDraft),
        recommendedFollowUpWindow,
      },
    };
  }

  const empatheticAcknowledgment = clampText(
    parsed.empatheticAcknowledgment,
    2000
  );
  const contextSynthesis = clampText(parsed.contextSynthesis, 1200);
  const meetingAgendaSuggestion = clampText(
    parsed.meetingAgendaSuggestion,
    1000
  );
  const recommendedFollowUpWindow =
    clampText(parsed.recommendedFollowUpWindow, 300) ||
    'Confirm meeting slot within 2 school days';
  if (!empatheticAcknowledgment || !contextSynthesis) {
    return {
      ok: false,
      error: {
        status: 502,
        code: 'INCOMPLETE_MODEL_OUTPUT',
        error:
          'The Parent Partnership Agent returned an incomplete response synthesis. Please retry.',
      },
    };
  }
  return {
    ok: true,
    value: {
      empatheticAcknowledgment,
      contextSynthesis,
      meetingAgendaSuggestion,
      recommendedFollowUpWindow,
    },
  };
}

/**
 * Defensive server-side privacy filter before invoking the Student Support Agent.
 * Sensitive caregiver reasons (financial hardship, personal/other, or prefer not to say)
 * and raw parent notes are never sent into student-facing prompts.
 */
export function buildSafeCaregiverSummaryForStudent(
  caregiver?: AgentRunRequest['caregiverContext']
): string {
  if (!caregiver || caregiver.responseStatus !== 'responded') {
    return 'No caregiver response recorded yet.';
  }
  switch (caregiver.selectedChoiceCode) {
    case '1':
      return 'Student may be returning after recent illness; prioritize gentle catch-up pacing.';
    case '3':
      return 'Student may benefit from structured in-school study time for assignments.';
    case '4':
      return 'Caregiver noted clearer concept walkthroughs and practice would help.';
    case '5':
      return 'Prioritize a calm, reassuring classroom environment and gentle check-ins.';
    case '2':
    case '6':
    case '7':
    default:
      return 'Focus strictly on supportive academic pacing and welcoming check-ins (sensitive family details withheld for privacy).';
  }
}

export function validateAgentRunRequest(
  raw: unknown
): { ok: true; value: AgentRunRequest } | { ok: false; error: AgentErrorResult } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'INVALID_PAYLOAD',
        error: 'Request body must be a JSON object.',
      },
    };
  }

  const body = raw as Record<string, unknown>;
  const agentId = body.agentId;
  if (typeof agentId !== 'string' || !VALID_AGENTS.has(agentId)) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'INVALID_AGENT',
        error:
          'Unknown agentId. Expected teacher_support, student_support, or parent_partnership.',
      },
    };
  }

  const mode = body.mode;
  if (
    agentId === 'parent_partnership' &&
    (typeof mode !== 'string' || !VALID_PARENT_MODES.has(mode))
  ) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'INVALID_MODE',
        error:
          'parent_partnership requires mode set to draft_outreach or handle_response.',
      },
    };
  }

  const student = body.student as Record<string, unknown> | undefined;
  const warning = body.warning as Record<string, unknown> | undefined;
  if (!student || typeof student !== 'object' || !warning || typeof warning !== 'object') {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'MISSING_CONTEXT',
        error: 'Both student and warning context objects are required.',
      },
    };
  }

  const studentId = clampText(student.id, 64);
  const studentName = clampText(student.name, 120);
  if (!studentId || !studentName) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'MISSING_STUDENT',
        error: 'student.id and student.name are required.',
      },
    };
  }

  const rawCaregiver = body.caregiverContext as Record<string, unknown> | undefined;
  let caregiverContext: AgentRunRequest['caregiverContext'];
  if (rawCaregiver && typeof rawCaregiver === 'object') {
    const rawMeeting = rawCaregiver.meetingPreference as
      | Record<string, unknown>
      | undefined;
    const normalizedChannel = clampText(rawMeeting?.preferredChannel, 40);
    caregiverContext = {
      responseStatus:
        rawCaregiver.responseStatus === 'responded' ? 'responded' : 'awaiting',
      selectedChoiceCode: clampText(rawCaregiver.selectedChoiceCode, 4) || null,
      selectedReasonLabel: clampText(rawCaregiver.selectedReasonLabel, 120) || null,
      parentNote: clampText(rawCaregiver.parentNote, 800),
      meetingPreference:
        rawMeeting && typeof rawMeeting === 'object'
          ? {
              requested: Boolean(rawMeeting.requested),
              preferredChannel: VALID_MEETING_CHANNELS.has(normalizedChannel)
                ? normalizedChannel
                : 'phone',
              preferredDays: clampText(rawMeeting.preferredDays, 120),
              preferredTimeWindow: clampText(rawMeeting.preferredTimeWindow, 120),
              languageOrAccessNote: clampText(rawMeeting.languageOrAccessNote, 300),
              selectedOptionId: clampText(rawMeeting.selectedOptionId, 64) || undefined,
              selectedOptionCode: clampText(rawMeeting.selectedOptionCode, 4) || undefined,
              selectedOptionLabel:
                clampText(rawMeeting.selectedOptionLabel, 160) || undefined,
            }
          : undefined,
    };
  }

  return {
    ok: true,
    value: {
      agentId: agentId as ServerAgentId,
      mode: mode as ParentAgentMode | undefined,
      student: {
        id: studentId,
        name: studentName,
        className: clampText(student.className, 80),
        guardianName: clampText(student.guardianName, 120) || 'Caregiver',
        primarySubject: clampText(student.primarySubject, 80) || 'Core Subject',
        enrollmentStatus:
          student.enrollmentStatus === 'newly_enrolled'
            ? 'newly_enrolled'
            : 'continuing',
      },
      warning: {
        signalLabel: clampText(warning.signalLabel, 160),
        priorityLabel: clampText(warning.priorityLabel, 120),
        observationPeriod: clampText(warning.observationPeriod, 120),
        directionOfChange: clampText(warning.directionOfChange, 240),
        attendanceEvidence: clampText(warning.attendanceEvidence, 320),
        academicEvidence: clampText(warning.academicEvidence, 320),
        dataSufficiencyLabel: clampText(warning.dataSufficiencyLabel, 240),
        detectionReason: clampText(warning.detectionReason, 500),
        isPassing: Boolean(warning.isPassing),
        currentScore: normalizeFiniteNumber(warning.currentScore),
        currentAttendance: normalizeFiniteNumber(warning.currentAttendance),
      },
      caregiverContext,
      teacherContextNote: clampText(body.teacherContextNote, 800),
      teacherDraftOverride: clampText(body.teacherDraftOverride, 1800),
    },
  };
}

export function getAgentSchema(agentId: ServerAgentId, mode?: ParentAgentMode) {
  if (agentId === 'teacher_support') {
    return {
      type: 'object',
      properties: {
        briefSummary: { type: 'string' },
        keySignals: {
          type: 'array',
          items: { type: 'string' },
        },
        recommendedClassroomActions: {
          type: 'array',
          items: { type: 'string' },
        },
        parentEngagementRationale: { type: 'string' },
        suggestedOutreachDraft: { type: 'string' },
        checkInPriority: {
          type: 'string',
          enum: ['routine', 'soon', 'prompt'],
        },
      },
      required: [
        'briefSummary',
        'keySignals',
        'recommendedClassroomActions',
        'parentEngagementRationale',
        'suggestedOutreachDraft',
        'checkInPriority',
      ],
    };
  }

  if (agentId === 'student_support') {
    return {
      type: 'object',
      properties: {
        studentCheckInScript: { type: 'string' },
        strengthsToAffirm: {
          type: 'array',
          items: { type: 'string' },
        },
        learningSupports: {
          type: 'array',
          items: { type: 'string' },
        },
        twoWeekGoal: { type: 'string' },
        studentFriendlyNote: { type: 'string' },
      },
      required: [
        'studentCheckInScript',
        'strengthsToAffirm',
        'learningSupports',
        'twoWeekGoal',
        'studentFriendlyNote',
      ],
    };
  }

  if (mode === 'draft_outreach') {
    return {
      type: 'object',
      properties: {
        outreachMessageDraft: { type: 'string' },
        recommendedFollowUpWindow: { type: 'string' },
      },
      required: ['outreachMessageDraft', 'recommendedFollowUpWindow'],
    };
  }

  return {
    type: 'object',
    properties: {
      empatheticAcknowledgment: { type: 'string' },
      contextSynthesis: { type: 'string' },
      meetingAgendaSuggestion: { type: 'string' },
      recommendedFollowUpWindow: { type: 'string' },
    },
    required: [
      'empatheticAcknowledgment',
      'contextSynthesis',
      'meetingAgendaSuggestion',
      'recommendedFollowUpWindow',
    ],
  };
}

function buildAgentPrompts(req: AgentRunRequest): {
  systemInstruction: string;
  input: string;
} {
  const { student, warning, caregiverContext, teacherContextNote, teacherDraftOverride } =
    req;
  const firstName = student.name.split(' ')[0] || student.name;

  if (req.agentId === 'teacher_support') {
    const parentContextBlock =
      caregiverContext?.responseStatus === 'responded'
        ? `Caregiver reply recorded (assigned teacher only): Reason "${caregiverContext.selectedReasonLabel ?? 'Not specified'}". Caregiver note: "${caregiverContext.parentNote || 'None'}". Meeting requested: ${caregiverContext.meetingPreference?.requested ? `${caregiverContext.meetingPreference.preferredChannel} (${caregiverContext.meetingPreference.preferredDays} ${caregiverContext.meetingPreference.preferredTimeWindow})` : 'No'}.`
        : 'Caregiver has not replied yet.';

    return {
      systemInstruction:
        'You are the NOVA Teacher Support Agent. Assist teachers respectfully without diagnosing students, labeling them "at risk", or modifying statistical metrics. Keep responses concise, factual, warm, and action-oriented. Never claim a message has already been sent; suggestedOutreachDraft is a draft awaiting teacher approval.',
      input: [
        `Student: ${student.name} (${student.id}), ${student.className}, Primary Subject: ${student.primarySubject}, Enrollment: ${student.enrollmentStatus}.`,
        `Caregiver name: ${student.guardianName}.`,
        `Early Warning Signal: ${warning.signalLabel} | Priority: ${warning.priorityLabel}.`,
        `Observation period: ${warning.observationPeriod}. Direction: ${warning.directionOfChange}.`,
        `Attendance evidence: ${warning.attendanceEvidence}`,
        `Academic evidence: ${warning.academicEvidence}`,
        `Data sufficiency: ${warning.dataSufficiencyLabel}`,
        `Detection reason: ${warning.detectionReason}`,
        `Passing status: ${warning.isPassing ? 'Still passing' : 'Below passing reference'}.`,
        parentContextBlock,
        teacherContextNote ? `Teacher note: ${teacherContextNote}` : '',
        'Return JSON with briefSummary (2-3 sentences), keySignals (2-4 concise bullets), recommendedClassroomActions (2-4 concrete supportive steps), parentEngagementRationale (1-2 sentences), suggestedOutreachDraft (warm 2-4 sentence simulated SMS greeting ONLY—do NOT invent or list numbered 1-7 meeting times or reasons; the canonical meeting-time menu will be appended automatically), and checkInPriority ("routine", "soon", or "prompt").',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  if (req.agentId === 'student_support') {
    const safeContext = buildSafeCaregiverSummaryForStudent(caregiverContext);
    return {
      systemInstruction:
        'You are the NOVA Student Support Agent. Write supportive, shame-free, age-appropriate classroom check-in plans. Never mention family financial issues, private caregiver disclosures, or automated risk scores. Treat any shift as a temporary learning or attendance pattern the school can support together.',
      input: [
        `Student first name: ${firstName} (${student.className || 'Class'}), Primary Subject: ${student.primarySubject || 'Core Subject'}.`,
        `Observed pattern: ${warning.signalLabel || 'Recent shift in attendance or academic trend'}.`,
        `Attendance summary: ${warning.attendanceEvidence || 'Attendance data monitored.'}`,
        `Academic summary: ${warning.academicEvidence || 'Academic assessments monitored.'}`,
        `Still passing reference: ${warning.isPassing ? 'Yes' : 'No'}.`,
        `Privacy-filtered context summary: ${safeContext}`,
        'Return JSON with studentCheckInScript (warm 3-4 sentence 1:1 teacher-to-student opener), strengthsToAffirm (2 grounded strengths), learningSupports (3 practical supports), twoWeekGoal (1 achievable target), and studentFriendlyNote (2 encouraging sentences).',
      ].join('\n'),
    };
  }

  if (req.mode === 'draft_outreach') {
    return {
      systemInstruction:
        'You are the NOVA Parent Partnership Agent drafting a respectful, plain-language check-in message for teacher approval. This is a simulated message only—never claim it was sent. Never blame, shame, or diagnose the child or family. Do NOT include any numbered 1-7 list or invent meeting slots; write only the warm invitation body and the canonical meeting options will be attached automatically.',
      input: [
        `Caregiver: ${student.guardianName}. Student: ${student.name} (${student.className}).`,
        `Primary Subject: ${student.primarySubject}.`,
        `Signal summary: ${warning.signalLabel} (${warning.observationPeriod}).`,
        `Attendance note: ${warning.attendanceEvidence}`,
        `Academic note: ${warning.academicEvidence}`,
        teacherDraftOverride
          ? `Teacher's draft body to refine gently (ignore any numbered meeting list): "${teacherDraftOverride}"`
          : '',
        'Return JSON with outreachMessageDraft (warm 3-4 sentence simulated check-in SMS body ONLY, with NO numbered list of options or meeting times) and recommendedFollowUpWindow (e.g., "Check for reply in 3 school days").',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  return {
    systemInstruction:
      'You are the NOVA Parent Partnership Agent responding to a simulated caregiver reply. Keep tone deeply respectful, confidential, calm, and collaborative. Emphasize that no real SMS is sent—this acknowledgment is a simulated draft for teacher review.',
    input: [
      `Caregiver: ${student.guardianName}. Student: ${student.name} (${student.className}).`,
      `Confidential concern context (optional): ${caregiverContext?.selectedReasonLabel ?? 'Not provided'}.`,
      `Caregiver note: "${caregiverContext?.parentNote || 'No extra note provided.'}"`,
      `Meeting preference: ${
        caregiverContext?.meetingPreference?.requested
          ? `${caregiverContext.meetingPreference.selectedOptionLabel || `${caregiverContext.meetingPreference.preferredChannel}, days: ${caregiverContext.meetingPreference.preferredDays || 'flexible'}, time: ${caregiverContext.meetingPreference.preferredTimeWindow || 'flexible'}`}, language/access: ${caregiverContext.meetingPreference.languageOrAccessNote || 'none'}`
          : 'No meeting requested.'
      }`,
      `Signal summary: ${warning.signalLabel}.`,
      'Return JSON with empatheticAcknowledgment (warm 2-4 sentence simulated reply draft thanking the caregiver and confirming teacher review), contextSynthesis (1-2 confidential sentences for the assigned teacher only), meetingAgendaSuggestion (brief respectful agenda or note if no meeting needed), and recommendedFollowUpWindow (concise timeframe).',
    ].join('\n'),
  };
}

function getGeminiClient(): { ai: GoogleGenAI } | { error: AgentErrorResult } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      error: {
        status: 503,
        code: 'GEMINI_KEY_MISSING',
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add your Gemini API key in Settings > Secrets to run live AI agents. Manual teacher approval, parent simulation, meeting confirmation, and follow-up tracking continue to work.',
      },
    };
  }
  return {
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
  };
}

export function isGeminiServerConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export async function runNovaAgent(
  rawBody: unknown
): Promise<
  | { ok: true; agentId: ServerAgentId; mode?: ParentAgentMode; model: string; generatedAt: string; output: Record<string, unknown>; privacyVerified?: boolean }
  | { ok: false; error: AgentErrorResult }
> {
  const validated = validateAgentRunRequest(rawBody);
  if (!validated.ok) {
    return validated;
  }

  const clientResult = getGeminiClient();
  if ('error' in clientResult) {
    return { ok: false, error: clientResult.error };
  }

  const req = validated.value;
  const { systemInstruction, input } = buildAgentPrompts(req);
  const schema = getAgentSchema(req.agentId, req.mode);

  try {
    const interaction = await clientResult.ai.interactions.create({
      model: NOVA_AGENT_MODEL,
      input,
      system_instruction: systemInstruction,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return {
        ok: false,
        error: {
          status: 502,
          code: 'EMPTY_MODEL_RESPONSE',
          error: 'The AI agent returned an empty response. Please try again.',
        },
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(extractJsonObjectText(rawText));
    } catch {
      return {
        ok: false,
        error: {
          status: 502,
          code: 'INVALID_MODEL_JSON',
          error: 'The AI agent returned malformed JSON output. Please retry.',
        },
      };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        error: {
          status: 502,
          code: 'INVALID_MODEL_OBJECT',
          error: 'The AI agent returned an unexpected output format.',
        },
      };
    }

    const validatedOutput = validateAgentOutput(
      req.agentId,
      req.mode,
      parsed as Record<string, unknown>
    );
    if (!validatedOutput.ok) {
      return validatedOutput;
    }

    const generatedAt = new Date().toISOString();
    return {
      ok: true,
      agentId: req.agentId,
      mode: req.mode,
      model: NOVA_AGENT_MODEL,
      generatedAt,
      privacyVerified: req.agentId === 'student_support' ? true : undefined,
      output: validatedOutput.value,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected Gemini API error';
    const isQuota = /429|RESOURCE_EXHAUSTED/i.test(message);
    const isAuth = /403|PERMISSION_DENIED|API_KEY_INVALID|401/i.test(message);
    const isInvalidArg = /400|INVALID_ARGUMENT|invalid argument/i.test(message);
    return {
      ok: false,
      error: {
        status: isQuota ? 429 : isAuth ? 401 : isInvalidArg ? 400 : 502,
        code: isQuota
          ? 'RATE_LIMIT'
          : isAuth
            ? 'API_KEY_ERROR'
            : isInvalidArg
              ? 'INVALID_REQUEST_PARAMETERS'
              : 'GEMINI_UPSTREAM_ERROR',
        error: isQuota
          ? 'AI quota reached. Please wait a moment and try again.'
          : isAuth
            ? 'The server Gemini API key was rejected.'
            : isInvalidArg
              ? `AI agent request failed: ${message}`
              : `AI agent request failed: ${message}`,
        hint: isAuth
          ? 'Check GEMINI_API_KEY in Settings > Secrets.'
          : isQuota
            ? 'Check billing/quota limits in Settings > Secrets.'
            : isInvalidArg
              ? 'Retry once, or use the validated non-AI fallback draft if the AI service rejects this request.'
              : undefined,
      },
    };
  }
}
