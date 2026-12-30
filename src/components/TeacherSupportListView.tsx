import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  History,
  Lock,
  MessageSquare,
  ShieldCheck,
  TrendingUp,
  Workflow,
} from 'lucide-react';
import {
  EarlyWarning,
  FollowUpStatus,
  ParentOutreachRecord,
  PrivacyViewRole,
  TeacherSupportCase,
} from '../types/nova';
import { getSuggestedNextStep } from '../utils/warningEngine';
import { StudentAvatar } from './StudentAvatar';

interface TeacherSupportListViewProps {
  warnings: EarlyWarning[];
  parentOutreach: Record<string, ParentOutreachRecord>;
  teacherCases: Record<string, TeacherSupportCase>;
  privacyRole: PrivacyViewRole;
  onChangePrivacyRole: (role: PrivacyViewRole) => void;
  onUpdateTeacherCase: (
    studentId: string,
    updates: Partial<TeacherSupportCase>
  ) => void;
  onInspectStudent: (studentId: string) => void;
  onOpenParentDemo: (studentId: string) => void;
  onOpenWorkflowForStudent?: (studentId: string) => void;
}

const STATUS_LABELS: Record<FollowUpStatus, string> = {
  unreviewed: 'Unreviewed',
  reviewed: 'Reviewed',
  follow_up_required: 'Follow-Up Required',
  resolved: 'Resolved',
};

export interface ActionableSupportCaseItem {
  warning: EarlyWarning;
  outreach?: ParentOutreachRecord;
  teacherCase: TeacherSupportCase;
  suggestedNextStep: string;
}

export function buildActionableSupportCases(
  warnings: EarlyWarning[],
  parentOutreach: Record<string, ParentOutreachRecord>,
  teacherCases: Record<string, TeacherSupportCase>
): ActionableSupportCaseItem[] {
  return warnings
    .filter((w) => w.classification !== 'insufficient_data')
    .map((warning) => {
      const outreach = parentOutreach[warning.studentId];
      const existingCase: TeacherSupportCase = teacherCases[warning.studentId] ?? {
        studentId: warning.studentId,
        followUpStatus: 'unreviewed',
        supportAction: '',
        contextualNote: '',
        updatedAt: warning.dateDetected,
        history: [],
      };
      const suggestedNextStep = getSuggestedNextStep(warning, outreach);
      return {
        warning,
        outreach,
        teacherCase: existingCase,
        suggestedNextStep,
      };
    });
}

export function filterActionableSupportCases(
  cases: ActionableSupportCaseItem[],
  statusFilter: 'ACTIVE' | FollowUpStatus | 'ALL'
): ActionableSupportCaseItem[] {
  if (statusFilter === 'ALL') return cases;
  if (statusFilter === 'ACTIVE') {
    return cases.filter((item) => item.teacherCase.followUpStatus !== 'resolved');
  }
  return cases.filter((item) => item.teacherCase.followUpStatus === statusFilter);
}

export const TeacherSupportListView: React.FC<TeacherSupportListViewProps> = ({
  warnings,
  parentOutreach,
  teacherCases,
  privacyRole,
  onChangePrivacyRole,
  onUpdateTeacherCase,
  onInspectStudent,
  onOpenParentDemo,
  onOpenWorkflowForStudent,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | FollowUpStatus | 'ALL'>(
    'ACTIVE'
  );
  const [draftActions, setDraftActions] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);

  const actionableCases = useMemo(
    () => buildActionableSupportCases(warnings, parentOutreach, teacherCases),
    [warnings, parentOutreach, teacherCases]
  );

  const filteredCases = useMemo(
    () => filterActionableSupportCases(actionableCases, statusFilter),
    [actionableCases, statusFilter]
  );

  const activeCount = actionableCases.filter(
    (c) => c.teacherCase.followUpStatus !== 'resolved'
  ).length;
  const resolvedCount = actionableCases.filter(
    (c) => c.teacherCase.followUpStatus === 'resolved'
  ).length;

  const handleSaveSupportAction = (
    studentId: string,
    actionText: string,
    noteText: string
  ) => {
    const current = teacherCases[studentId];
    const nextStatus: FollowUpStatus =
      !current || current.followUpStatus === 'unreviewed'
        ? 'reviewed'
        : current.followUpStatus;

    onUpdateTeacherCase(studentId, {
      supportAction: actionText,
      contextualNote: noteText,
      followUpStatus: nextStatus,
    });
    setSavedNoticeId(studentId);
    window.setTimeout(() => {
      setSavedNoticeId((prev) => (prev === studentId ? null : prev));
    }, 2000);
  };

  return (
    <div className="space-y-6 nova-enter">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8E7] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            School Workspace · Daily Educator Queue
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1D36] sm:text-3xl">
            Teacher Support
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#526376]">
            Review personal shifts alongside caregiver context, add contextual notes, and track supportive follow-ups without altering underlying student evidence.
          </p>
        </div>

        {/* Confidentiality Access Preview Switch */}
        <div className="rounded-xl border border-[#E2E8E7] bg-white p-1 shrink-0">
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label="Confidentiality access view"
          >
            <button
              type="button"
              onClick={() => onChangePrivacyRole('assigned_teacher')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                privacyRole === 'assigned_teacher'
                  ? 'bg-[#0B1D36] text-white'
                  : 'text-[#526376] hover:text-[#0B1D36]'
              }`}
            >
              Assigned Teacher View
            </button>
            <button
              type="button"
              onClick={() => onChangePrivacyRole('general_staff')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                privacyRole === 'general_staff'
                  ? 'bg-[#0B1D36] text-white'
                  : 'text-[#526376] hover:text-[#0B1D36]'
              }`}
            >
              General Staff (Masked)
            </button>
          </div>
        </div>
      </div>

      {/* Confidentiality Banner */}
      <div
        className={`flex items-start gap-3 rounded-xl border px-5 py-4 text-xs ${
          privacyRole === 'assigned_teacher'
            ? 'border-[#0D9488]/20 bg-[#EAF7F4] text-[#35505C]'
            : 'border-amber-200 bg-amber-50/75 text-amber-950'
        }`}
      >
        {privacyRole === 'assigned_teacher' ? (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
        ) : (
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        )}
        <div>
          <span className="font-semibold text-[#0B1D36]">
            Confidentiality Safeguard ({privacyRole === 'assigned_teacher' ? 'Assigned Teacher Access' : 'Restricted Staff View'}):{' '}
          </span>
          {privacyRole === 'assigned_teacher'
            ? 'Caregiver-selected reasons are contextual information, not diagnoses, and remain restricted to assigned educators.'
            : 'Sensitive family reasons and caregiver notes are masked for unauthorized staff. Only signal classifications and follow-up status are shown.'}
        </div>
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter support cases by follow-up status"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E8E7] bg-white p-1"
        >
          {(
            [
              { id: 'ACTIVE', label: `Active Concerns (${activeCount})` },
              { id: 'unreviewed', label: 'Unreviewed' },
              { id: 'follow_up_required', label: 'Follow-Up Required' },
              { id: 'reviewed', label: 'Reviewed' },
              { id: 'resolved', label: `Resolved & History (${resolvedCount})` },
              { id: 'ALL', label: `All (${actionableCases.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#526376] hover:bg-[#EAF7F4] hover:text-[#0B1D36]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Support Cases List */}
      {filteredCases.length === 0 ? (
        <div className="nova-card p-10 text-center text-sm text-[#526376]">
          No support cases match this status filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCases.map(({ warning, outreach, teacherCase, suggestedNextStep }) => {
            const actionValue =
              draftActions[warning.studentId] !== undefined
                ? draftActions[warning.studentId]
                : teacherCase.supportAction;
            const noteValue =
              draftNotes[warning.studentId] !== undefined
                ? draftNotes[warning.studentId]
                : teacherCase.contextualNote;

            const isMasked = privacyRole === 'general_staff';
            const status = teacherCase.followUpStatus;

            return (
              <section
                key={warning.studentId}
                aria-label={`Support case for ${warning.studentName}`}
                className="nova-card p-6"
              >
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* Left Column: Signal, Evidence, Parent Context */}
                  <div className="space-y-3.5 lg:col-span-7">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar name={warning.studentName} size="md" />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onInspectStudent(warning.studentId)}
                            className="font-display text-lg font-bold text-[#0B1D36] hover:text-[#0F766E] hover:underline text-left"
                          >
                            {warning.studentName}
                          </button>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
                            <span className="font-mono">{warning.studentId}</span>
                            <span aria-hidden="true">·</span>
                            <span>{warning.className}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {onOpenWorkflowForStudent && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenWorkflowForStudent(warning.studentId)
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0D9488]/25 bg-[#EAF7F4] px-3 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#D7EFE9] whitespace-nowrap"
                          >
                            <Workflow className="h-3.5 w-3.5" />
                            <span>Open Guided Case</span>
                          </button>
                        )}
                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold ${
                            status === 'resolved'
                              ? 'text-[#0F766E]'
                              : status === 'follow_up_required'
                                ? 'text-amber-700'
                                : status === 'reviewed'
                                  ? 'text-[#0B1D36]'
                                  : 'text-rose-700'
                          }`}
                        >
                          {status === 'resolved' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <Clock className="h-3.5 w-3.5" />
                          )}
                          <span>{STATUS_LABELS[status]}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#526376]">
                      {warning.classification === 'recovery_observed' && (
                        <TrendingUp className="h-3.5 w-3.5 text-[#0F766E]" />
                      )}
                      <span className="font-semibold text-[#0B1D36]">
                        {warning.signalLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{warning.priorityLabel}</span>
                      {warning.isPassing && warning.academicAnalysis.isChanged && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#0F766E]">
                            Still passing ({warning.currentScore}%)
                          </span>
                        </>
                      )}
                    </div>

                    {warning.classification === 'recovery_observed' &&
                      status !== 'resolved' && (
                        <p className="rounded-lg bg-[#EAF7F4] px-3.5 py-2 text-xs text-[#0F766E]">
                          Recovery observed (routine monitoring) — review progress and mark resolved once teacher follow-up is complete.
                        </p>
                      )}

                    <div className="space-y-1 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] px-4 py-3 font-mono text-xs text-[#0B1D36] tabular-nums">
                      <div>{warning.attendanceEvidence}</div>
                      <div>{warning.academicEvidence}</div>
                    </div>

                    {/* Parent Response Box */}
                    <div className="rounded-xl border border-[#E2E8E7] bg-white p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B1D36]">
                          Parent Response:{' '}
                          {outreach?.responseStatus === 'responded'
                            ? 'Received'
                            : 'No response yet'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenParentDemo(warning.studentId)}
                          className="inline-flex items-center gap-1 font-semibold text-[#0F766E] hover:text-[#0B1D36]"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>
                            {outreach?.responseStatus === 'responded'
                              ? 'Simulate updated reply'
                              : 'Simulate parent reply'}
                          </span>
                        </button>
                      </div>

                      {outreach?.responseStatus === 'responded' ? (
                        isMasked ? (
                          <p className="mt-1.5 flex items-center gap-1.5 text-[#64748B] italic">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Confidential family reason restricted to assigned teacher.
                            </span>
                          </p>
                        ) : (
                          <div className="mt-1.5 space-y-1">
                            <p className="font-semibold text-[#0F766E]">
                              Selected reason: {outreach.selectedChoiceCode}.{' '}
                              {outreach.selectedReasonLabel}
                            </p>
                            {outreach.parentNote && (
                              <p className="text-[#526376]">{outreach.parentNote}</p>
                            )}
                            {outreach.meetingPreference?.requested && (
                              <p className="pt-1 font-semibold text-[#0B1D36]">
                                Meeting requested:{' '}
                                {outreach.meetingPreference.preferredChannel.replace(/_/g, ' ')}
                                {outreach.meetingPreference.preferredDays
                                  ? ` · ${outreach.meetingPreference.preferredDays}`
                                  : ''}
                                {outreach.meetingPreference.preferredTimeWindow
                                  ? ` · ${outreach.meetingPreference.preferredTimeWindow}`
                                  : ''}
                              </p>
                            )}
                          </div>
                        )
                      ) : (
                        <p className="mt-1.5 text-[#64748B]">
                          Outreach sent on {outreach?.sentDate ?? warning.dateDetected}. Caregiver has not selected a reason yet.
                        </p>
                      )}
                    </div>

                    <div className="text-xs text-[#526376]">
                      <span className="font-semibold text-[#0B1D36]">Suggested Next Step: </span>
                      <span>{suggestedNextStep}</span>
                    </div>

                    {/* Preserved Warning History for Authorized Staff */}
                    {teacherCase.history &&
                      teacherCase.history.length > 0 &&
                      !isMasked && (
                        <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-3.5 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-[#0B1D36]">
                            <History className="h-3.5 w-3.5 text-[#526376]" />
                            <span>Preserved Case History</span>
                          </div>
                          <ul className="mt-1.5 space-y-1 text-[#526376]">
                            {teacherCase.history.map((h, i) => (
                              <li key={i} className="tabular-nums">
                                <span className="font-mono text-[#64748B]">{h.date}</span> ·{' '}
                                <span className="font-semibold text-[#0B1D36]">
                                  {h.classificationLabel}
                                </span>{' '}
                                — {h.summary}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>

                  {/* Right Column: Teacher Support Action, Contextual Note & Follow-Up */}
                  <div className="flex flex-col justify-between gap-4 border-t border-[#EDF1F0] pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`support-action-${warning.studentId}`}
                          className="text-xs font-semibold text-[#0B1D36]"
                        >
                          Teacher Support Action
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftActions((prev) => ({
                              ...prev,
                              [warning.studentId]: suggestedNextStep,
                            }))
                          }
                          className="text-xs font-semibold text-[#0F766E] hover:text-[#0B1D36]"
                        >
                          Use suggested step
                        </button>
                      </div>
                      <textarea
                        id={`support-action-${warning.studentId}`}
                        rows={2}
                        value={actionValue}
                        onChange={(e) =>
                          setDraftActions((prev) => ({
                            ...prev,
                            [warning.studentId]: e.target.value,
                          }))
                        }
                        placeholder="Record planned classroom support or follow-up action..."
                        className="w-full rounded-xl border border-[#E2E8E7] bg-white p-3 text-xs text-[#0B1D36] placeholder:text-[#7C8C9C] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                      />

                      <div>
                        <label
                          htmlFor={`context-note-${warning.studentId}`}
                          className="block text-xs font-semibold text-[#0B1D36]"
                        >
                          Contextual Note (does not alter statistical evidence)
                        </label>
                        <input
                          id={`context-note-${warning.studentId}`}
                          type="text"
                          value={noteValue}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({
                              ...prev,
                              [warning.studentId]: e.target.value,
                            }))
                          }
                          placeholder="Optional classroom observation or context..."
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#E2E8E7] bg-white px-3 text-xs text-[#0B1D36] placeholder:text-[#7C8C9C] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveSupportAction(
                              warning.studentId,
                              actionValue,
                              noteValue
                            )
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#142C4E]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Save Support Action</span>
                        </button>
                        {savedNoticeId === warning.studentId && (
                          <span className="text-xs font-semibold text-[#0F766E]">
                            Saved
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-[#EDF1F0] pt-3">
                      <div className="text-xs font-semibold text-[#64748B]">
                        Update Follow-Up Status
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: 'reviewed', label: 'Mark Reviewed' },
                            { id: 'follow_up_required', label: 'Follow-Up Required' },
                            { id: 'resolved', label: 'Mark Resolved' },
                          ] as const
                        ).map((btn) => {
                          const active = status === btn.id;
                          return (
                            <button
                              key={btn.id}
                              type="button"
                              onClick={() =>
                                onUpdateTeacherCase(warning.studentId, {
                                  followUpStatus: btn.id,
                                  supportAction: actionValue,
                                  contextualNote: noteValue,
                                })
                              }
                              className={`h-8 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                                active
                                  ? 'border-[#0F766E] bg-[#0F766E] text-white'
                                  : 'border-[#E2E8E7] bg-white text-[#526376] hover:bg-[#EAF7F4] hover:text-[#0B1D36]'
                              }`}
                            >
                              {btn.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
