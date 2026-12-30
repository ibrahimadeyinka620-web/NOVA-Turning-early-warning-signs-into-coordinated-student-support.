import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  MessageSquare,
  TrendingUp,
  Workflow,
  X,
} from 'lucide-react';
import {
  EarlyWarning,
  EarlyWarningThresholds,
  ParentOutreachRecord,
  StudentRecord,
  TeacherSupportCase,
} from '../types/nova';
import { analyzeStudentSignals } from '../utils/warningEngine';
import { StudentAvatar } from './StudentAvatar';
import { TrendChart } from './TrendChart';

type DetailTab = 'overview' | 'history' | 'support';

interface StudentDetailModalProps {
  student: StudentRecord | null;
  warning: EarlyWarning | null;
  thresholds: EarlyWarningThresholds;
  outreach?: ParentOutreachRecord;
  teacherCase?: TeacherSupportCase;
  onClose: () => void;
  onOpenSupportList: () => void;
  onOpenParentDemo: (studentId: string) => void;
  onOpenWorkflow?: (studentId: string) => void;
}

export const StudentDetailModal: React.FC<StudentDetailModalProps> = ({
  student,
  warning,
  thresholds,
  outreach,
  teacherCase,
  onClose,
  onOpenSupportList,
  onOpenParentDemo,
  onOpenWorkflow,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [showTechnical, setShowTechnical] = useState(false);

  useEffect(() => {
    setActiveTab('overview');
    setShowTechnical(false);
  }, [student?.id]);

  if (!student) return null;

  const { attendanceAnalysis, academicAnalysis } = analyzeStudentSignals(
    student,
    thresholds
  );

  const chartData = student.attendanceObservations.map((att, idx) => {
    const acad = student.assessmentObservations[idx];
    const attPct =
      att.daysPresent !== null && att.schoolDaysOpen > 0
        ? Math.round((att.daysPresent / att.schoolDaysOpen) * 1000) / 10
        : null;
    const acadPct = acad ? acad.score : null;
    return {
      period: att.period,
      avgAttendance: attPct,
      avgAcademic: acadPct,
    };
  });

  const isPassing =
    academicAnalysis.latestValue !== null &&
    academicAnalysis.latestValue >= thresholds.passingScoreReference;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1D36]/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-detail-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2E8E7] bg-white shadow-2xl">
        {/* Header */}
        <div className="border-b border-[#E2E8E7] px-6 pt-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <StudentAvatar name={student.name} size="lg" />
              <div className="min-w-0">
                <h2
                  id="student-detail-title"
                  className="truncate font-display text-xl font-extrabold text-[#0B1D36]"
                >
                  {student.name}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#526376]">
                  <span className="font-mono">{student.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{student.className}</span>
                  <span aria-hidden="true">·</span>
                  <span>{student.primarySubject}</span>
                  <span aria-hidden="true">·</span>
                  <span>Caregiver: {student.guardianName}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close details for ${student.name}`}
              className="rounded-lg p-2 text-[#526376] transition-colors hover:bg-[#F6F8F7] hover:text-[#0B1D36]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Student detail sections"
            className="mt-5 flex items-center gap-6 overflow-x-auto"
          >
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'history', label: 'History' },
                { id: 'support', label: 'Support & Outreach' },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative whitespace-nowrap pb-3 text-sm font-semibold transition-colors ${
                    selected
                      ? 'text-[#0F766E]'
                      : 'text-[#526376] hover:text-[#0B1D36]'
                  }`}
                >
                  {tab.label}
                  {selected && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#0F766E]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'overview' && (
            <>
              {/* Status Callout */}
              {!warning ? (
                <div className="rounded-xl border border-[#0D9488]/20 bg-[#EAF7F4] p-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
                    <div className="text-sm">
                      <div className="font-bold text-[#0B1D36]">
                        Stable performance — no early support signals
                      </div>
                      <p className="mt-0.5 text-[#35505C]">
                        {attendanceAnalysis.sufficiencyNote}{' '}
                        {academicAnalysis.sufficiencyNote}
                      </p>
                    </div>
                  </div>
                </div>
              ) : warning.classification === 'insufficient_data' ? (
                <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4">
                  <div className="flex items-start gap-3">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#526376]" />
                    <div className="space-y-1 text-sm">
                      <div className="font-bold text-[#0B1D36]">
                        Insufficient data to assess trend · {warning.priorityLabel}
                      </div>
                      <p className="text-[#35505C]">{warning.detectionReason}</p>
                      <p className="text-xs text-[#64748B]">
                        {warning.dataSufficiencyLabel}
                      </p>
                    </div>
                  </div>
                </div>
              ) : warning.classification === 'recovery_observed' ? (
                <div className="rounded-xl border border-[#0D9488]/20 bg-[#EAF7F4] p-4">
                  <div className="flex items-start gap-3">
                    <TrendingUp className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
                    <div className="space-y-1 text-sm">
                      <div className="font-bold text-[#0B1D36]">
                        Recovery observed · {warning.priorityLabel}
                      </div>
                      <p className="text-[#35505C]">{warning.detectionReason}</p>
                      <p className="font-mono text-xs text-[#526376]">
                        {warning.evidence}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                    <div className="space-y-1.5 text-sm">
                      <div className="font-bold text-[#0B1D36]">
                        {warning.signalLabel} ·{' '}
                        <span className="text-amber-800">{warning.priorityLabel}</span>
                        {warning.isPassing && warning.academicAnalysis.isChanged && (
                          <span className="ml-2 font-medium text-[#0F766E]">
                            (Still passing at {warning.currentScore}%)
                          </span>
                        )}
                      </div>
                      <p className="text-[#35505C]">{warning.detectionReason}</p>
                      <p className="text-xs text-[#526376]">
                        <span className="font-semibold text-[#0B1D36]">
                          Suggested next step:
                        </span>{' '}
                        {warning.suggestedNextStep}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Metric Comparison Grid */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                  <div className="text-xs font-medium text-[#526376]">
                    Attendance vs. Baseline
                  </div>
                  <div className="mt-1.5 font-display text-2xl font-bold text-[#0B1D36] tabular-nums">
                    {attendanceAnalysis.latestValue !== null
                      ? `${attendanceAnalysis.latestValue}%`
                      : 'N/A'}
                  </div>
                  <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                    {attendanceAnalysis.historicalMedian !== null
                      ? `Baseline ${attendanceAnalysis.historicalMedian}% · Recent ${attendanceAnalysis.recentMedian}% (${
                          (attendanceAnalysis.deltaFromBaseline ?? 0) > 0
                            ? `+${attendanceAnalysis.deltaFromBaseline}`
                            : attendanceAnalysis.deltaFromBaseline
                        } pts)`
                      : attendanceAnalysis.patternLabel}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                  <div className="text-xs font-medium text-[#526376]">
                    {student.primarySubject} vs. Baseline
                  </div>
                  <div className="mt-1.5 font-display text-2xl font-bold text-[#0B1D36] tabular-nums">
                    {academicAnalysis.latestValue !== null
                      ? `${academicAnalysis.latestValue}%`
                      : 'N/A'}
                  </div>
                  <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                    {academicAnalysis.historicalMedian !== null
                      ? `Baseline ${academicAnalysis.historicalMedian}% · Recent ${academicAnalysis.recentMedian}% (${
                          (academicAnalysis.deltaFromBaseline ?? 0) > 0
                            ? `+${academicAnalysis.deltaFromBaseline}`
                            : academicAnalysis.deltaFromBaseline
                        } pts)`
                      : academicAnalysis.patternLabel}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                  <div className="text-xs font-medium text-[#526376]">
                    Data Sufficiency &amp; Pass Mark
                  </div>
                  <div className="mt-1.5 font-display text-2xl font-bold text-[#0B1D36] tabular-nums">
                    {academicAnalysis.latestValue === null
                      ? 'Pending'
                      : isPassing
                        ? 'Passing'
                        : 'Below Mark'}
                  </div>
                  <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                    {attendanceAnalysis.validCount}/{student.attendanceObservations.length} attendance ·{' '}
                    {academicAnalysis.validCount}/{student.assessmentObservations.length} assessments
                  </div>
                </div>
              </div>

              {/* Dual Trajectory Charts */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                  <h3 className="mb-2 font-display text-sm font-bold text-[#0B1D36]">
                    Attendance Trajectory
                  </h3>
                  <TrendChart
                    data={chartData}
                    mode="attendance"
                    attendanceLabel="Recorded Attendance"
                    baselineAttendance={attendanceAnalysis.historicalMedian}
                  />
                </div>
                <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                  <h3 className="mb-2 font-display text-sm font-bold text-[#0F766E]">
                    {student.primarySubject} Trajectory
                  </h3>
                  <TrendChart
                    data={chartData}
                    mode="academic"
                    academicLabel={`${student.primarySubject} Score`}
                    baselineAcademic={academicAnalysis.historicalMedian}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'history' && (
            <div className="space-y-5">
              {/* Period-by-Period Table */}
              <div className="overflow-x-auto rounded-xl border border-[#E2E8E7]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8E7] bg-[#F6F8F7] font-semibold text-[#526376]">
                    <tr>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3 text-right">School Days Open</th>
                      <th className="px-4 py-3 text-right">Attendance Rate</th>
                      <th className="px-4 py-3">Subject &amp; Context</th>
                      <th className="px-4 py-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F0]">
                    {student.attendanceObservations.map((att, idx) => {
                      const acad = student.assessmentObservations[idx];
                      const attRate =
                        att.daysPresent !== null && att.schoolDaysOpen > 0
                          ? `${Math.round((att.daysPresent / att.schoolDaysOpen) * 1000) / 10}%`
                          : 'Unrecorded';
                      return (
                        <tr key={att.period} className="hover:bg-[#F6F8F7]/60">
                          <td className="px-4 py-3 font-semibold text-[#0B1D36]">
                            {att.period}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#526376]">
                            {att.schoolDaysOpen} days
                            {att.holidayNote ? ` (${att.holidayNote})` : ''}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#0B1D36]">
                            {attRate}
                          </td>
                          <td className="px-4 py-3 text-[#526376]">
                            {acad?.subject ?? student.primarySubject}
                            {acad?.difficulty === 'elevated' ? ' · Elevated benchmark' : ''}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#0F766E]">
                            {acad && acad.score !== null ? `${acad.score}%` : 'Unrecorded'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Expandable Technical Explanation */}
              {warning && (
                <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7]">
                  <button
                    type="button"
                    onClick={() => setShowTechnical((v) => !v)}
                    aria-expanded={showTechnical}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#0B1D36] hover:bg-[#EAF7F4]/50 rounded-xl"
                  >
                    <span>How NOVA detected this (Statistical Detail)</span>
                    {showTechnical ? (
                      <ChevronUp className="h-4 w-4 text-[#526376]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#526376]" />
                    )}
                  </button>
                  {showTechnical && (
                    <div className="border-t border-[#E2E8E7] px-4 py-3.5 font-mono text-xs text-[#35505C] space-y-1.5">
                      {warning.technicalSummary.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                      <div>Priority rationale: {warning.priorityReason}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'support' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E2E8E7] bg-white p-5">
                  <div className="text-xs font-semibold text-[#64748B]">
                    Caregiver Response Status
                  </div>
                  <div className="mt-1.5 font-display text-base font-bold text-[#0B1D36]">
                    {outreach?.responseStatus === 'responded'
                      ? `${outreach.selectedChoiceCode}. ${outreach.selectedReasonLabel}`
                      : 'Awaiting caregiver reply'}
                  </div>
                  {outreach?.parentNote && (
                    <p className="mt-2 rounded-lg bg-[#F6F8F7] p-3 text-xs leading-relaxed text-[#35505C]">
                      {outreach.parentNote}
                    </p>
                  )}
                  {outreach?.meetingPreference && (
                    <p className="mt-2 text-xs text-[#0F766E] font-medium">
                      Meeting preference:{' '}
                      {outreach.meetingPreference.requested
                        ? [
                            outreach.meetingPreference.preferredChannel.replace(/_/g, ' '),
                            outreach.meetingPreference.preferredDays,
                            outreach.meetingPreference.preferredTimeWindow,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : 'No meeting requested'}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#E2E8E7] bg-white p-5">
                  <div className="text-xs font-semibold text-[#64748B]">
                    Teacher Support Action
                  </div>
                  <div className="mt-1.5 font-display text-base font-bold text-[#0B1D36] capitalize">
                    {teacherCase?.followUpStatus.replace(/_/g, ' ') ?? 'Unreviewed'}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#35505C]">
                    {teacherCase?.supportAction || 'No support action recorded yet.'}
                  </p>
                  {teacherCase?.contextualNote && (
                    <p className="mt-2 rounded-lg bg-[#EAF7F4]/60 p-3 text-xs text-[#35505C]">
                      <span className="font-semibold text-[#0B1D36]">Context: </span>
                      {teacherCase.contextualNote}
                    </p>
                  )}
                </div>
              </div>

              {teacherCase?.history && teacherCase.history.length > 0 && (
                <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526376]">
                    Past Resolution History
                  </h3>
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {teacherCase.history.map((item, idx) => (
                      <li
                        key={`${item.date}-${idx}`}
                        className="rounded-lg border border-[#E2E8E7] bg-white p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#0B1D36]">
                            {item.classificationLabel}
                          </span>
                          <span className="font-mono text-[#64748B] tabular-nums">
                            {item.date}
                          </span>
                        </div>
                        <p className="mt-1 text-[#526376]">{item.summary}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8E7] bg-[#F6F8F7] px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenWorkflow && warning && warning.classification !== 'insufficient_data' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWorkflow(student.id);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1D36] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#142C4E] whitespace-nowrap"
              >
                <Workflow className="h-3.5 w-3.5 text-[#5EEAD4]" />
                <span>Open Agent Workflow</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenParentDemo(student.id);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3.5 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Simulate Parent Reply</span>
            </button>
            {warning && warning.classification !== 'insufficient_data' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSupportList();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>Open in Teacher Support</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg px-4 text-xs font-semibold text-[#526376] hover:bg-[#E2E8E7]/70"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
