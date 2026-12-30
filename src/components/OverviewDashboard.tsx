import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  MessageSquare,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Workflow,
} from 'lucide-react';
import {
  EarlyWarning,
  NavTab,
  ParentOutreachRecord,
  StudentRecord,
  TeacherSupportCase,
} from '../types/nova';
import { computePeriodTrends } from '../utils/warningEngine';
import { StudentAvatar } from './StudentAvatar';
import { TrendChart } from './TrendChart';

interface OverviewDashboardProps {
  students: StudentRecord[];
  warnings: EarlyWarning[];
  parentOutreach: Record<string, ParentOutreachRecord>;
  teacherCases: Record<string, TeacherSupportCase>;
  onNavigate: (tab: NavTab) => void;
  onInspectStudent: (studentId: string) => void;
  onStartGuidedDemo?: () => void;
}

export function computeDashboardRosterCounts(
  students: StudentRecord[],
  warnings: EarlyWarning[]
): {
  totalStudents: number;
  newlyEnrolledCount: number;
  incompleteRecordCount: number;
  continuingIncompleteCount: number;
} {
  const newlyEnrolledCount = students.filter(
    (s) => s.enrollmentStatus === 'newly_enrolled'
  ).length;
  const studentById = new Map(students.map((s) => [s.id, s]));
  const insufficientWarnings = warnings.filter(
    (w) => w.classification === 'insufficient_data'
  );
  const incompleteRecordCount = insufficientWarnings.length;
  const continuingIncompleteCount = insufficientWarnings.filter(
    (w) => studentById.get(w.studentId)?.enrollmentStatus !== 'newly_enrolled'
  ).length;

  return {
    totalStudents: students.length,
    newlyEnrolledCount,
    incompleteRecordCount,
    continuingIncompleteCount,
  };
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  students,
  warnings,
  parentOutreach,
  teacherCases,
  onNavigate,
  onInspectStudent,
  onStartGuidedDemo,
}) => {
  const [chartView, setChartView] = useState<'split' | 'combined'>('combined');
  const [showAllPriority, setShowAllPriority] = useState(false);

  const activeSupportWarnings = warnings.filter(
    (w) =>
      w.classification !== 'insufficient_data' &&
      w.classification !== 'recovery_observed' &&
      teacherCases[w.studentId]?.followUpStatus !== 'resolved'
  );

  const { totalStudents, newlyEnrolledCount, continuingIncompleteCount } =
    computeDashboardRosterCounts(students, warnings);
  const flaggedCount = activeSupportWarnings.length;
  const attendanceWarningCount = activeSupportWarnings.filter(
    (w) => w.attendanceAnalysis.isChanged
  ).length;
  const academicWarningCount = activeSupportWarnings.filter(
    (w) => w.academicAnalysis.isChanged
  ).length;

  const flaggedOutreachRecords = activeSupportWarnings
    .map((w) => parentOutreach[w.studentId])
    .filter(Boolean);
  const respondedCount = flaggedOutreachRecords.filter(
    (r) => r.responseStatus === 'responded'
  ).length;
  const parentResponseRate =
    activeSupportWarnings.length > 0
      ? Math.round((respondedCount / activeSupportWarnings.length) * 100)
      : 0;

  const casesAwaitingFollowUp = activeSupportWarnings.filter((w) => {
    const c = teacherCases[w.studentId];
    return (
      !c ||
      c.followUpStatus === 'unreviewed' ||
      c.followUpStatus === 'follow_up_required'
    );
  }).length;

  const recoveryWarnings = warnings.filter(
    (w) => w.classification === 'recovery_observed'
  );

  const trends = computePeriodTrends(students);
  const featuredWarnings = activeSupportWarnings.slice(0, 2);
  const remainingWarnings = activeSupportWarnings.slice(2);
  const displayedWarnings = showAllPriority
    ? activeSupportWarnings
    : featuredWarnings;

  return (
    <div className="space-y-7 nova-enter">
      {/* Warm Welcome Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8E7] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            School Workspace · Early Support
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1D36] sm:text-3xl text-balance">
            Welcome back, Educator
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#526376]">
            Here&apos;s what&apos;s happening across your students today — each
            learner compared against their own historical median baseline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onStartGuidedDemo ? onStartGuidedDemo() : onNavigate('workflow')
            }
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
          >
            <Workflow className="h-4 w-4" />
            <span>Start Guided Demo</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('support')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8E7] bg-white px-4 text-sm font-medium text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] hover:border-[#0D9488]/40 whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4 text-[#0F766E]" />
            <span>Open Teacher Support</span>
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Cards */}
      <section aria-label="Key Student Support Metrics" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="nova-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#526376]">
                  Total Students
                </p>
                <div className="mt-2 font-display text-3xl font-bold text-[#0B1D36] tabular-nums">
                  {totalStudents}
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-snug text-[#526376] tabular-nums">
              {newlyEnrolledCount} newly enrolled · {continuingIncompleteCount}{' '}
              continuing with incomplete records
            </p>
          </div>

          <div className="nova-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#526376]">
                  Flagged for Support
                </p>
                <div className="mt-2 font-display text-3xl font-bold text-[#0B1D36] tabular-nums">
                  {flaggedCount}
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-snug text-[#526376] tabular-nums">
              Active changes vs personal baseline · {recoveryWarnings.length}{' '}
              recovering
            </p>
          </div>

          <div className="nova-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#526376]">
                  Parent Response Rate
                </p>
                <div className="mt-2 font-display text-3xl font-bold text-[#0B1D36] tabular-nums">
                  {parentResponseRate}%
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF7F4] text-[#0F766E]">
                <MessageSquare className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-snug text-[#526376] tabular-nums">
              {respondedCount} of {activeSupportWarnings.length} active cases
              replied
            </p>
          </div>

          <div className="nova-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#526376]">
                  Awaiting Follow-Up
                </p>
                <div className="mt-2 font-display text-3xl font-bold text-[#0B1D36] tabular-nums">
                  {casesAwaitingFollowUp}
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0B1D36]">
                <ClipboardCheck className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-snug text-[#526376]">
              Unreviewed or active teacher actions
            </p>
          </div>
        </div>

        {/* 2 Compact Signal Breakdown Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onNavigate('warnings')}
            className="nova-card nova-card-hover flex items-center justify-between gap-4 px-5 py-3.5 text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <TrendingDown className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-[#526376]">
                  Attendance Warning Count
                </p>
                <p className="text-xs text-[#64748B]">
                  Holiday-adjusted · missing registers excluded
                </p>
              </div>
            </div>
            <span className="font-display text-2xl font-bold text-[#0B1D36] tabular-nums">
              {attendanceWarningCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('warnings')}
            className="nova-card nova-card-hover flex items-center justify-between gap-4 px-5 py-3.5 text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF7F4] text-[#0F766E]">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-[#526376]">
                  Academic Warning Count
                </p>
                <p className="text-xs text-[#64748B]">
                  Same-subject baseline · includes passing declines
                </p>
              </div>
            </div>
            <span className="font-display text-2xl font-bold text-[#0B1D36] tabular-nums">
              {academicWarningCount}
            </span>
          </button>
        </div>
      </section>

      {/* Main Analytics + Priority Focus Split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="nova-card p-6 xl:col-span-7">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1D36]">
                Student Performance Trends
              </h2>
              <p className="mt-0.5 text-xs text-[#526376]">
                Cohort averages across recorded bi-weekly windows (unrecorded
                registers excluded)
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <div
                role="group"
                aria-label="Chart layout toggle"
                className="inline-flex rounded-lg border border-[#E2E8E7] bg-[#F6F8F7] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setChartView('combined')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    chartView === 'combined'
                      ? 'bg-white text-[#0B1D36] shadow-xs'
                      : 'text-[#526376] hover:text-[#0B1D36]'
                  }`}
                >
                  Combined
                </button>
                <button
                  type="button"
                  onClick={() => setChartView('split')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    chartView === 'split'
                      ? 'bg-white text-[#0B1D36] shadow-xs'
                      : 'text-[#526376] hover:text-[#0B1D36]'
                  }`}
                >
                  Separate
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('records')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:text-[#0B1D36] whitespace-nowrap"
              >
                <span>Records</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {chartView === 'split' ? (
            <div className="grid grid-cols-1 gap-6">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-[#0B1D36]">
                  Attendance Trend
                </h3>
                <TrendChart data={trends} mode="attendance" />
              </div>
              <div className="border-t border-[#E2E8E7] pt-5">
                <h3 className="mb-2 text-xs font-semibold text-[#0F766E]">
                  Academic Trend
                </h3>
                <TrendChart data={trends} mode="academic" />
              </div>
            </div>
          ) : (
            <TrendChart data={trends} mode="combined" />
          )}
        </section>

        <section className="nova-card flex flex-col p-6 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1D36]">
                Priority Attention
              </h2>
              <p className="mt-0.5 text-xs text-[#526376]">
                Ranked by review priority, persistence, and dual signals
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('warnings')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:text-[#0B1D36] whitespace-nowrap"
            >
              <span>View all ({warnings.length})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {displayedWarnings.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5 text-sm text-[#526376]">
              No active shift warnings at the current detection sensitivity.
            </div>
          ) : (
            <div className="flex-1 space-y-3">
              <ul className="divide-y divide-[#EDF1F0]">
                {displayedWarnings.map((w) => {
                  const outreach = parentOutreach[w.studentId];
                  const teacherCase = teacherCases[w.studentId];
                  const isPrompt = w.reviewPriority === 'prompt_review_recommended';
                  return (
                    <li key={w.studentId} className="py-3.5 first:pt-1 last:pb-1">
                      <button
                        type="button"
                        onClick={() => onInspectStudent(w.studentId)}
                        className="group flex w-full items-start gap-3 rounded-lg p-1.5 -m-1.5 text-left transition-colors hover:bg-[#F6F8F7]"
                      >
                        <StudentAvatar name={w.studentName} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-[#0B1D36] group-hover:text-[#0F766E]">
                              {w.studentName}
                            </p>
                            <span
                              className={`shrink-0 text-[11px] font-semibold ${
                                isPrompt ? 'text-rose-700' : 'text-amber-700'
                              }`}
                            >
                              {isPrompt ? 'Prompt' : 'Monitor'}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#526376]">
                            <span>{w.className}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{w.signalLabel}</span>
                          </div>
                          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                            {teacherCase?.followUpStatus === 'follow_up_required'
                              ? 'Follow-up active'
                              : teacherCase?.followUpStatus === 'reviewed'
                                ? 'Reviewed'
                                : 'Unreviewed'}{' '}
                            ·{' '}
                            {outreach?.responseStatus === 'responded'
                              ? `Replied: ${outreach.selectedReasonLabel}`
                              : 'Awaiting caregiver reply'}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {remainingWarnings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllPriority((prev) => !prev)}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  {showAllPriority
                    ? 'Show featured 2 students'
                    : `View all ${activeSupportWarnings.length} flagged students (+${remainingWarnings.length} more)`}
                </button>
              )}
            </div>
          )}

          {recoveryWarnings.length > 0 && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-lg bg-[#EAF7F4] px-3.5 py-2.5 text-xs text-[#0F766E]">
              <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
                <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Recovery observed:{' '}
                  {recoveryWarnings.map((r) => r.studentName).join(', ')}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onNavigate('warnings')}
                className="shrink-0 font-semibold hover:underline"
              >
                Inspect
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Soft-Mint Responsible AI Principles Banner */}
      <section
        aria-label="NOVA Safeguards and Principles"
        className="rounded-xl border border-[#0D9488]/20 bg-[#EAF7F4] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5 max-w-2xl">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0F766E] border border-[#0D9488]/15">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1D36]">
                Personalized baselines, transparent evidence, zero automatic
                labels
              </h2>
              <p className="mt-1 text-sm text-[#35505C]">
                NOVA uses rolling medians relative to each student&apos;s own
                history. Missing registers and school closures are excluded
                fairly, and teachers review every signal.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('parent_demo')}
              className="h-9 rounded-lg border border-[#0D9488]/25 bg-white px-4 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#0B1D36] hover:text-white whitespace-nowrap"
            >
              Parent Simulator
            </button>
            <button
              type="button"
              onClick={() => onNavigate('warnings')}
              className="h-9 rounded-lg border border-[#0D9488]/25 bg-white px-4 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#0B1D36] hover:text-white whitespace-nowrap"
            >
              Detection Settings
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
