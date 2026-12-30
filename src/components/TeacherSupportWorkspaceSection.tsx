import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  History,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AgentId,
  AgentWorkflowState,
  EarlyWarning,
  ParentOutreachRecord,
  PrivacyViewRole,
  StudentRecord,
  TeacherSupportCase,
} from '../types/nova';
import { sanitizeCaregiverContextForStudentAgent } from '../utils/agentWorkflow';
import type { AgentApiError } from '../utils/agentApi';
import { getSuggestedNextStep } from '../utils/warningEngine';
import { StudentAvatar } from './StudentAvatar';

export const TEACHER_SUPPORT_LOADING_MESSAGES = [
  'Analyzing student evidence...',
  'Preparing teacher recommendations...',
  'Organizing caregiver outreach...',
  'Finalizing the briefing...',
] as const;

interface TeacherSupportWorkspaceSectionProps {
  student: StudentRecord;
  warning: EarlyWarning;
  workflow: AgentWorkflowState;
  outreach?: ParentOutreachRecord;
  teacherCase?: TeacherSupportCase;
  privacyRole: PrivacyViewRole;
  draftMessage: string;
  onChangeDraftMessage: (next: string) => void;
  reviewerName: string;
  onChangeReviewerName: (next: string) => void;
  runningAgent: string | null;
  onRunAgent: (
    agentId: AgentId,
    mode?: 'draft_outreach' | 'handle_response'
  ) => Promise<void>;
  onSaveTeacherCase?: (
    studentId: string,
    updates: Partial<TeacherSupportCase>
  ) => void;
  onInspectStudent: (studentId: string) => void;
  onProceedToApproval: () => void;
  onCancelAgentRun?: () => void;
  agentError?: AgentApiError | null;
  isTeacherSupportError?: boolean;
}

export const TeacherSupportWorkspaceSection: React.FC<
  TeacherSupportWorkspaceSectionProps
> = ({
  student,
  warning,
  workflow,
  outreach,
  teacherCase,
  privacyRole,
  draftMessage,
  onChangeDraftMessage,
  reviewerName,
  onChangeReviewerName,
  runningAgent,
  onRunAgent,
  onSaveTeacherCase,
  onInspectStudent,
  onProceedToApproval,
  onCancelAgentRun,
  agentError = null,
  isTeacherSupportError = false,
}) => {
  const isMasked = privacyRole === 'general_staff';
  const suggestedStep = getSuggestedNextStep(warning, outreach);

  const [supportAction, setSupportAction] = useState(
    teacherCase?.supportAction ?? ''
  );
  const [contextualNote, setContextualNote] = useState(
    teacherCase?.contextualNote ?? ''
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [loadingMsgIdx, setLoadingMsgIdx] = useState(0);

  const isRunningTeacherSupport = runningAgent === 'teacher_support';

  useEffect(() => {
    if (!isRunningTeacherSupport) {
      setLoadingMsgIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLoadingMsgIdx(
        (prev) => (prev + 1) % TEACHER_SUPPORT_LOADING_MESSAGES.length
      );
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isRunningTeacherSupport]);

  useEffect(() => {
    setSupportAction(teacherCase?.supportAction ?? '');
    setContextualNote(teacherCase?.contextualNote ?? '');
    setSavedNotice(false);
  }, [student.id, teacherCase?.supportAction, teacherCase?.contextualNote]);

  const canProceedToApproval = Boolean(
    workflow.teacherBrief ||
      supportAction.trim() ||
      teacherCase?.supportAction?.trim() ||
      workflow.teacherApproval.status === 'approved'
  );

  const handleSaveSupportNotes = () => {
    if (!onSaveTeacherCase) return;
    const nextStatus =
      !teacherCase || teacherCase.followUpStatus === 'unreviewed'
        ? 'reviewed'
        : teacherCase.followUpStatus;
    onSaveTeacherCase(student.id, {
      supportAction: supportAction.trim(),
      contextualNote: contextualNote.trim(),
      followUpStatus: nextStatus,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const sanitizedCaregiverPreview = sanitizeCaregiverContextForStudentAgent(
    outreach
  );

  return (
    <div className="space-y-6">
      {/* A. Selected Student's Profile & Context */}
      <section
        aria-label="Selected Student Profile and Context"
        className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <StudentAvatar name={student.name} size="lg" />
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
                A. Student Profile &amp; Context
              </p>
              <h3 className="font-display text-lg font-bold text-[#0B1D36]">
                {student.name}
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#526376]">
                <span className="font-mono">{student.id}</span>
                <span aria-hidden="true">·</span>
                <span>{student.className}</span>
                <span aria-hidden="true">·</span>
                <span>Primary Subject: {student.primarySubject}</span>
                <span aria-hidden="true">·</span>
                <span>Caregiver: {student.guardianName}</span>
              </div>
              <p className="text-xs text-[#35505C]">
                {student.enrollmentStatus === 'newly_enrolled'
                  ? 'Newly enrolled learner (shorter baseline window noted).'
                  : 'Continuing learner with multi-period longitudinal baseline.'}
                {outreach?.responseStatus === 'responded' && (
                  <>
                    {' '}
                    ·{' '}
                    {isMasked
                      ? 'Caregiver reply recorded (masked in General Staff view).'
                      : `Caregiver note: ${outreach.selectedReasonLabel ?? 'Responded'}`}
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onInspectStudent(student.id)}
            className="h-9 shrink-0 rounded-lg border border-[#CBD5D4] bg-white px-3.5 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] whitespace-nowrap"
          >
            Inspect Full Student Record
          </button>
        </div>

        {sanitizedCaregiverPreview && isMasked && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Sensitive caregiver details are masked in General Staff view.
            </span>
          </p>
        )}
      </section>

      {/* B. Early-Warning Evidence */}
      <section
        aria-label="Early-Warning Evidence Summary"
        className="rounded-xl border border-[#E2E8E7] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
              B. Early-Warning Evidence
            </p>
            <h3 className="mt-0.5 font-display text-base font-bold text-[#0B1D36]">
              {warning.signalLabel}
            </h3>
            <p className="mt-0.5 text-xs text-[#526376]">
              {warning.priorityLabel} · {warning.observationPeriod}
              {warning.isPassing && warning.academicAnalysis.isChanged
                ? ` · Still passing (${warning.currentScore}%)`
                : ''}
            </p>
          </div>
          <span className="text-xs font-medium text-[#526376] tabular-nums">
            {warning.directionOfChange}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4">
            <div className="text-xs font-semibold text-[#526376]">
              Attendance Pattern
            </div>
            <div className="mt-1 text-xs leading-relaxed text-[#0B1D36] tabular-nums">
              {warning.attendanceEvidence}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4">
            <div className="text-xs font-semibold text-[#526376]">
              Academic Pattern ({student.primarySubject})
            </div>
            <div className="mt-1 text-xs leading-relaxed text-[#0B1D36] tabular-nums">
              {warning.academicEvidence}
            </div>
          </div>
        </div>

        {/* Expandable Secondary Evidence Details */}
        <details className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7]/60 px-4 py-3 text-xs text-[#35505C]">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#0B1D36]">
            <span>
              Secondary details: baseline math, exclusions &amp; preserved history
            </span>
            <ChevronDown className="h-4 w-4 text-[#526376]" />
          </summary>
          <div className="mt-3 space-y-2 border-t border-[#E2E8E7] pt-3">
            <p>
              <span className="font-semibold text-[#0B1D36]">
                Data sufficiency:{' '}
              </span>
              {warning.dataSufficiencyLabel}
            </p>
            <p>
              <span className="font-semibold text-[#0B1D36]">
                Detection reason:{' '}
              </span>
              {warning.detectionReason}
            </p>
            {warning.technicalSummary.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 font-mono text-[11px] text-[#526376]">
                {warning.technicalSummary.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
            {teacherCase?.history && teacherCase.history.length > 0 && !isMasked && (
              <div className="pt-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#0B1D36]">
                  <History className="h-3.5 w-3.5 text-[#526376]" />
                  <span>Preserved History</span>
                </div>
                <ul className="mt-1 space-y-1 text-[#526376]">
                  {teacherCase.history.map((h, i) => (
                    <li key={i} className="tabular-nums">
                      <span className="font-mono">{h.date}</span> ·{' '}
                      {h.classificationLabel} — {h.summary}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      </section>

      {/* C. Teacher Support Agent's Assessment */}
      <section
        aria-label="Teacher Support Agent"
        className="rounded-xl border border-[#E2E8E7] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
              C. Teacher Support Agent Assessment
            </p>
            <h3 className="mt-0.5 font-display text-base font-bold text-[#0B1D36]">
              Educator Briefing &amp; Check-In Priority
            </h3>
            <p className="mt-0.5 text-xs text-[#526376]">
              Synthesizes statistical evidence into plain-English classroom guidance without altering baseline metrics.
            </p>
          </div>
          <button
            type="button"
            disabled={runningAgent !== null}
            onClick={() => void onRunAgent('teacher_support')}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#142C4E] disabled:opacity-60 whitespace-nowrap"
          >
            {runningAgent === 'teacher_support' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[#5EEAD4]" />
            )}
            <span>
              {workflow.teacherBrief
                ? 'Refresh Teacher Brief'
                : 'Run Teacher Support Agent'}
            </span>
          </button>
        </div>

        {isRunningTeacherSupport && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-[#0D9488]/30 bg-[#EAF7F4] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1D36]">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0F766E]" />
                  <span>{TEACHER_SUPPORT_LOADING_MESSAGES[loadingMsgIdx]}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#35505C]">
                  AI is processing student information on the server. This briefing can take around 90 seconds; no percentage is shown because progress is not reported until the response arrives.
                </p>
              </div>
              {onCancelAgentRun && (
                <button
                  type="button"
                  onClick={onCancelAgentRun}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#F6F8F7] whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancel Request</span>
                </button>
              )}
            </div>
            <div
              className="nova-indeterminate-track h-1.5 w-full"
              aria-hidden="true"
            >
              <div className="nova-indeterminate-bar" />
            </div>
          </div>
        )}

        {isTeacherSupportError && agentError && !isRunningTeacherSupport && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-2.5"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
              <div className="space-y-1">
                <div className="font-semibold">{agentError.error}</div>
                {agentError.hint && (
                  <p className="text-rose-800">{agentError.hint}</p>
                )}
              </div>
            </div>
            <div className="pl-6">
              <button
                type="button"
                disabled={runningAgent !== null}
                onClick={() => void onRunAgent('teacher_support')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-100 disabled:opacity-60 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry Teacher Support Agent</span>
              </button>
            </div>
          </div>
        )}

        {workflow.teacherBrief ? (
          <div
            className={`space-y-3 rounded-xl border border-[#0D9488]/20 bg-[#EAF7F4]/55 p-4 text-xs text-[#0B1D36] transition-opacity ${
              isRunningTeacherSupport ? 'opacity-60' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F766E]">
                Briefing Ready · Check-in priority:{' '}
                <span className="capitalize">
                  {workflow.teacherBrief.checkInPriority}
                </span>
              </span>
              <span className="font-mono text-[11px] text-[#526376]">
                {workflow.teacherBrief.model}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#0B1D36]">
              {workflow.teacherBrief.briefSummary}
            </p>
            {workflow.teacherBrief.keySignals.length > 0 && (
              <div>
                <div className="font-semibold text-[#0B1D36]">Key Signals</div>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[#35505C]">
                  {workflow.teacherBrief.keySignals.map((sig, idx) => (
                    <li key={idx}>{sig}</li>
                  ))}
                </ul>
              </div>
            )}
            <details className="pt-1 text-xs text-[#35505C]">
              <summary className="cursor-pointer font-semibold text-[#0F766E]">
                Why parent outreach is recommended
              </summary>
              <p className="mt-1.5 leading-relaxed">
                {workflow.teacherBrief.parentEngagementRationale}
              </p>
            </details>
          </div>
        ) : (
          !isRunningTeacherSupport && (
            <div className="rounded-xl border border-dashed border-[#CBD5D4] bg-[#F6F8F7] p-4 text-xs text-[#526376]">
              Click <span className="font-semibold text-[#0B1D36]">Run Teacher Support Agent</span> above to generate a tailored educator briefing, recommended classroom actions, and an editable draft outreach message for {student.name}.
            </div>
          )
        )}
      </section>

      {/* D. Recommended Interventions */}
      <section
        aria-label="Recommended Interventions"
        className="rounded-xl border border-[#E2E8E7] bg-white p-5 space-y-4"
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            D. Recommended Interventions
          </p>
          <h3 className="mt-0.5 font-display text-base font-bold text-[#0B1D36]">
            Classroom Support Actions &amp; Teacher Notes
          </h3>
        </div>

        <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#0B1D36]">
              {workflow.teacherBrief
                ? 'Teacher Support Agent Classroom Actions'
                : 'Evidence-Matched Recommended Next Step'}
            </span>
            <button
              type="button"
              onClick={() =>
                setSupportAction(
                  workflow.teacherBrief
                    ? workflow.teacherBrief.recommendedClassroomActions.join('; ')
                    : suggestedStep
                )
              }
              className="text-xs font-semibold text-[#0F766E] hover:text-[#0B1D36]"
            >
              Copy into Support Action
            </button>
          </div>
          {workflow.teacherBrief ? (
            <ul className="list-disc space-y-1 pl-4 text-[#35505C]">
              {workflow.teacherBrief.recommendedClassroomActions.map(
                (item, idx) => (
                  <li key={idx}>{item}</li>
                )
              )}
            </ul>
          ) : (
            <p className="text-[#35505C]">{suggestedStep}</p>
          )}
        </div>

        {onSaveTeacherCase && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`ws-support-action-${student.id}`}
                className="block text-xs font-semibold text-[#0B1D36]"
              >
                Teacher Support Action
              </label>
              <textarea
                id={`ws-support-action-${student.id}`}
                rows={2}
                value={supportAction}
                onChange={(e) => setSupportAction(e.target.value)}
                placeholder="Record planned classroom support or check-in..."
                className="mt-1.5 w-full rounded-lg border border-[#E2E8E7] bg-white p-2.5 text-xs text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
            </div>
            <div>
              <label
                htmlFor={`ws-context-note-${student.id}`}
                className="block text-xs font-semibold text-[#0B1D36]"
              >
                Contextual Note (optional, does not alter baseline math)
              </label>
              <textarea
                id={`ws-context-note-${student.id}`}
                rows={2}
                value={contextualNote}
                onChange={(e) => setContextualNote(e.target.value)}
                placeholder="Classroom observations or pacing notes..."
                className="mt-1.5 w-full rounded-lg border border-[#E2E8E7] bg-white p-2.5 text-xs text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
            </div>
            <div className="flex items-center gap-3 sm:col-span-2">
              <button
                type="button"
                onClick={handleSaveSupportNotes}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3.5 text-xs font-semibold text-[#0B1D36] hover:bg-[#EAF7F4] whitespace-nowrap"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-[#0F766E]" />
                <span>Save Support Action</span>
              </button>
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Saved to Teacher Support</span>
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* E. Draft Caregiver Outreach */}
      <section
        aria-label="Draft Caregiver Outreach"
        className="rounded-xl border border-[#E2E8E7] bg-white p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
              E. Draft Caregiver Outreach (Simulated Only)
            </p>
            <h3 className="mt-0.5 font-display text-base font-bold text-[#0B1D36]">
              Warm Check-In Message for {student.guardianName}
            </h3>
            <p className="mt-0.5 text-xs text-[#526376]">
              Edit the greeting or refine tone with the Parent Partnership Agent. The numbered 1–7 meeting-time menu stays automatically synced with the caregiver reply form.
            </p>
          </div>
          <button
            type="button"
            disabled={runningAgent !== null}
            onClick={() =>
              void onRunAgent('parent_partnership', 'draft_outreach')
            }
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3.5 text-xs font-semibold text-[#0B1D36] hover:bg-[#EAF7F4] disabled:opacity-60 whitespace-nowrap"
          >
            {runningAgent === 'parent_partnership:draft_outreach' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MessageSquare className="h-3.5 w-3.5 text-[#0F766E]" />
            )}
            <span>Refine Outreach Draft</span>
          </button>
        </div>

        <div>
          <label
            htmlFor="teacher-support-draft-outreach"
            className="sr-only"
          >
            Draft caregiver outreach message
          </label>
          <textarea
            id="teacher-support-draft-outreach"
            rows={3}
            value={draftMessage}
            onChange={(e) => onChangeDraftMessage(e.target.value)}
            className="w-full rounded-xl border border-[#CBD5D4] bg-white p-3 text-sm text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
          />
        </div>
      </section>

      {/* F. Approval Controls & Readiness */}
      <section
        aria-label="Approval Readiness"
        className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
              F. Approval Controls &amp; Readiness
            </p>
            <h3 className="mt-0.5 font-display text-base font-bold text-[#0B1D36]">
              Teacher Sign-Off Required Next
            </h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
              workflow.teacherApproval.status === 'approved'
                ? 'text-[#0F766E]'
                : 'text-amber-700'
            }`}
          >
            {workflow.teacherApproval.status === 'approved' ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Clock className="h-4 w-4" />
            )}
            <span>
              {workflow.teacherApproval.status === 'approved'
                ? `Approved (${workflow.teacherApproval.approvedAt ?? 'saved'})`
                : 'Awaiting Teacher Approval in Step 4'}
            </span>
          </span>
        </div>

        <div className="max-w-sm">
          <label
            htmlFor="teacher-support-reviewer-name"
            className="block text-xs font-semibold text-[#0B1D36]"
          >
            Approving Teacher Name (Required in Step 4)
          </label>
          <input
            id="teacher-support-reviewer-name"
            type="text"
            value={reviewerName}
            onChange={(e) => onChangeReviewerName(e.target.value)}
            placeholder="Enter approving teacher's name (e.g., Ms. Adeyemi)"
            className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
          />
        </div>
      </section>

      {/* G. Next Recommended Action */}
      <section
        aria-label="Next Recommended Action"
        className="flex flex-col justify-between gap-4 rounded-xl border border-[#0D9488]/25 bg-[#EAF7F4] p-5 sm:flex-row sm:items-center"
      >
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            G. Next Recommended Action
          </p>
          <h3 className="font-display text-base font-bold text-[#0B1D36]">
            {canProceedToApproval
              ? 'Ready for Step 4: Approve Caregiver Outreach'
              : 'Generate Teacher Support Brief First'}
          </h3>
          <p className="text-xs text-[#35505C]">
            {canProceedToApproval
              ? 'Next, review the final check-in wording and approve caregiver outreach so simulated parent engagement can unlock.'
              : 'Click Run Teacher Support Agent above (or save a Teacher Support Action) to unlock the Step 4 approval gate.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!canProceedToApproval ? (
            <button
              type="button"
              disabled={runningAgent !== null}
              onClick={() => void onRunAgent('teacher_support')}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white hover:bg-[#0B1D36] disabled:opacity-60 whitespace-nowrap"
            >
              {runningAgent === 'teacher_support' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Run Teacher Support Agent</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onProceedToApproval}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Continue to Approve Caregiver Outreach</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
