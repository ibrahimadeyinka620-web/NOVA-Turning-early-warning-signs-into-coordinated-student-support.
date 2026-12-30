import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  MessageSquare,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  Workflow,
} from 'lucide-react';
import {
  EarlyWarning,
  EarlyWarningThresholds,
  SignalClassification,
  TrendSensitivityLevel,
} from '../types/nova';
import { DEFAULT_THRESHOLDS } from '../data/sampleStudents';
import { StudentAvatar } from './StudentAvatar';

interface EarlyWarningsViewProps {
  warnings: EarlyWarning[];
  totalStudents: number;
  thresholds: EarlyWarningThresholds;
  onUpdateThresholds: (next: EarlyWarningThresholds) => void;
  onInspectStudent: (studentId: string) => void;
  onOpenSupportList: () => void;
  onOpenParentDemo: (studentId: string) => void;
  onOpenWorkflowForStudent?: (studentId: string) => void;
}

export const EarlyWarningsView: React.FC<EarlyWarningsViewProps> = ({
  warnings,
  totalStudents,
  thresholds,
  onUpdateThresholds,
  onInspectStudent,
  onOpenSupportList,
  onOpenParentDemo,
  onOpenWorkflowForStudent,
}) => {
  const [classificationFilter, setClassificationFilter] = useState<
    'ALL' | SignalClassification
  >('ALL');
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [expandedTechIds, setExpandedTechIds] = useState<Record<string, boolean>>({});

  const filteredWarnings = useMemo(() => {
    if (classificationFilter === 'ALL') return warnings;
    return warnings.filter((w) => w.classification === classificationFilter);
  }, [warnings, classificationFilter]);

  const activeCount = warnings.filter(
    (w) =>
      w.classification !== 'insufficient_data' &&
      w.classification !== 'recovery_observed'
  ).length;

  const toggleTech = (studentId: string) => {
    setExpandedTechIds((prev) => ({
      ...prev,
      [studentId]: !prev[studentId],
    }));
  };

  return (
    <div className="space-y-6 nova-enter">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8E7] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            School Workspace · Personalized Baselines &amp; Explainable Signals
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1D36] sm:text-3xl">
            Early Support Warnings
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#526376]">
            NOVA compares each student&apos;s recent observations against their own historical median — accounting for missing registers, school closures, and subject context.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setAdminPanelOpen((open) => !open)}
            aria-expanded={adminPanelOpen}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8E7] bg-white px-3.5 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#0F766E]" />
            <span>
              {adminPanelOpen
                ? 'Hide Administrator Settings'
                : 'Administrator Detection Settings'}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenSupportList}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            <span>Open Teacher Support</span>
          </button>
        </div>
      </div>

      {/* Collapsible Authorized Administrator Detection Settings */}
      {adminPanelOpen && (
        <section
          aria-label="Administrator Detection Sensitivity Settings"
          className="nova-card p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1F0] pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1D36]">
                School Administrator Detection Settings
              </h2>
              <p className="mt-0.5 text-xs text-[#526376]">
                Configure window sizes, minimum data sufficiency, and sensitivity without exposing statistical complexity in daily teacher workflows.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateThresholds({ ...DEFAULT_THRESHOLDS })}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8E7] bg-white px-3 text-xs font-semibold text-[#526376] hover:bg-[#F6F8F7] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restore Defaults</span>
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-recent-window" className="font-semibold text-[#0B1D36]">
                  Recent Observation Window
                </label>
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  {thresholds.recentWindow} periods
                </span>
              </div>
              <input
                id="admin-recent-window"
                type="range"
                min={1}
                max={3}
                step={1}
                value={thresholds.recentWindow}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    recentWindow: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0F766E]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Number of latest periods compared against the anchored baseline.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-historical-window" className="font-semibold text-[#0B1D36]">
                  Historical Baseline Window
                </label>
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  {thresholds.historicalWindow} periods
                </span>
              </div>
              <input
                id="admin-historical-window"
                type="range"
                min={2}
                max={4}
                step={1}
                value={thresholds.historicalWindow}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    historicalWindow: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0F766E]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Earlier periods used to anchor the rolling median baseline.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-min-obs" className="font-semibold text-[#0B1D36]">
                  Minimum Observations
                </label>
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  {thresholds.minimumObservations} periods
                </span>
              </div>
              <input
                id="admin-min-obs"
                type="range"
                min={3}
                max={5}
                step={1}
                value={thresholds.minimumObservations}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    minimumObservations: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0F766E]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Records required before NOVA classifies a confident trend.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-persistence" className="font-semibold text-[#0B1D36]">
                  Persistence Requirement
                </label>
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  {thresholds.persistenceRequirement} shifts
                </span>
              </div>
              <input
                id="admin-persistence"
                type="range"
                min={1}
                max={3}
                step={1}
                value={thresholds.persistenceRequirement}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    persistenceRequirement: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0F766E]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Consecutive downward shifts needed to confirm gradual decline.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-attendance-sens" className="font-semibold text-[#0B1D36]">
                  Attendance Sensitivity
                </label>
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  -{thresholds.attendanceDropThreshold} pts
                </span>
              </div>
              <input
                id="admin-attendance-sens"
                type="range"
                min={5}
                max={20}
                step={1}
                value={thresholds.attendanceDropThreshold}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    attendanceDropThreshold: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0F766E]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Minimum drop below personal attendance median to trigger review.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-academic-sens" className="font-semibold text-[#0B1D36]">
                  Academic Sensitivity
                </label>
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  -{thresholds.academicDropThreshold} pts
                </span>
              </div>
              <input
                id="admin-academic-sens"
                type="range"
                min={5}
                max={20}
                step={1}
                value={thresholds.academicDropThreshold}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    academicDropThreshold: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0F766E]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Minimum drop below personal subject median to trigger review.
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-trend-sensitivity"
                className="block text-xs font-semibold text-[#0B1D36]"
              >
                Trend Sensitivity Preset
              </label>
              <select
                id="admin-trend-sensitivity"
                value={thresholds.trendSensitivity}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    trendSensitivity: e.target.value as TrendSensitivityLevel,
                  })
                }
                className="mt-2 h-9 w-full rounded-lg border border-[#E2E8E7] bg-white px-3 text-xs text-[#0B1D36] focus:border-[#0D9488] focus:outline-none"
              >
                <option value="sensitive">Sensitive (early notice)</option>
                <option value="balanced">Balanced (recommended)</option>
                <option value="conservative">Conservative (larger shifts only)</option>
              </select>
              <p className="mt-1 text-xs text-[#64748B]">
                Scales variance tolerance around personal historical fluctuation.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="admin-passing-ref" className="font-semibold text-[#0B1D36]">
                  Passing Mark Reference
                </label>
                <span className="font-mono font-semibold text-[#0B1D36] tabular-nums">
                  {thresholds.passingScoreReference}%
                </span>
              </div>
              <input
                id="admin-passing-ref"
                type="range"
                min={50}
                max={75}
                step={1}
                value={thresholds.passingScoreReference}
                onChange={(e) =>
                  onUpdateThresholds({
                    ...thresholds,
                    passingScoreReference: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0B1D36]"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Informational only — flags still passing students if declining.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Classification Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter warnings by signal classification"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E8E7] bg-white p-1"
        >
          {(
            [
              { id: 'ALL', label: `All (${warnings.length})` },
              { id: 'both_changed', label: 'Both Signals' },
              { id: 'attendance_changed', label: 'Attendance' },
              { id: 'academic_changed', label: 'Academic' },
              { id: 'recovery_observed', label: 'Recovery Observed' },
              { id: 'insufficient_data', label: 'Insufficient Data' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setClassificationFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                classificationFilter === tab.id
                  ? 'bg-[#0B1D36] text-white'
                  : 'text-[#526376] hover:bg-[#EAF7F4] hover:text-[#0B1D36]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium text-[#526376] tabular-nums">
          {activeCount} active change signals across {totalStudents} students
        </span>
      </div>

      {/* Explainable Warning Cards */}
      {filteredWarnings.length === 0 ? (
        <div className="nova-card p-10 text-center text-sm text-[#526376]">
          No students match this classification filter at the current sensitivity settings.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredWarnings.map((warning) => {
            const isTechOpen = Boolean(expandedTechIds[warning.studentId]);
            const isInsufficient = warning.classification === 'insufficient_data';
            const isRecovery = warning.classification === 'recovery_observed';

            return (
              <article key={warning.studentId} className="nova-card p-6">
                {/* Top Row: Student, Priority & Actions */}
                <div className="flex flex-col justify-between gap-4 border-b border-[#EDF1F0] pb-4 lg:flex-row lg:items-center">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <StudentAvatar name={warning.studentName} size="md" />
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                        <span className="font-mono">{warning.studentId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{warning.className}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          {isInsufficient ? (
                            <Clock className="h-3.5 w-3.5 text-[#64748B]" />
                          ) : isRecovery ? (
                            <TrendingUp className="h-3.5 w-3.5 text-[#0F766E]" />
                          ) : (
                            <AlertTriangle
                              className={`h-3.5 w-3.5 ${
                                warning.reviewPriority === 'prompt_review_recommended'
                                  ? 'text-rose-700'
                                  : 'text-amber-600'
                              }`}
                            />
                          )}
                          <span
                            className={
                              isInsufficient
                                ? 'text-[#526376]'
                                : isRecovery
                                  ? 'text-[#0F766E]'
                                  : warning.reviewPriority === 'prompt_review_recommended'
                                    ? 'text-rose-700'
                                    : 'text-amber-800'
                            }
                          >
                            {warning.priorityLabel}
                          </span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Evaluated {warning.dateDetected}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <button
                          type="button"
                          onClick={() => onInspectStudent(warning.studentId)}
                          className="font-display text-lg font-bold text-[#0B1D36] hover:text-[#0F766E] hover:underline text-left"
                        >
                          {warning.studentName}
                        </button>
                        <span className="text-sm font-medium text-[#35505C]">
                          — {warning.signalLabel}
                        </span>
                        {warning.isPassing && warning.academicAnalysis.isChanged && (
                          <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                            (Still passing at {warning.currentScore}%)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspectStudent(warning.studentId)}
                      className="h-8 rounded-lg border border-[#E2E8E7] bg-white px-3 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#F6F8F7] whitespace-nowrap"
                    >
                      View Charts &amp; History
                    </button>
                    {!isInsufficient && onOpenWorkflowForStudent && (
                      <button
                        type="button"
                        onClick={() => onOpenWorkflowForStudent(warning.studentId)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0D9488]/25 bg-[#EAF7F4] px-3 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#D7EFE9] whitespace-nowrap"
                      >
                        <Workflow className="h-3.5 w-3.5" />
                        <span>Agent Workflow</span>
                      </button>
                    )}
                    {!isInsufficient && (
                      <button
                        type="button"
                        onClick={() => onOpenParentDemo(warning.studentId)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8E7] bg-white px-3 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#EAF7F4] whitespace-nowrap"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Parent Communication</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Structured 10-Field Explanation Card */}
                <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3.5 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-[#64748B]">Student</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-[#0B1D36]">
                      {warning.studentName} ({warning.className})
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Signal</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-[#0B1D36]">
                      {warning.signalLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Observation period</dt>
                    <dd className="mt-0.5 text-[#35505C]">{warning.observationPeriod}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Direction of change</dt>
                    <dd className="mt-0.5 text-[#35505C] tabular-nums">
                      {warning.directionOfChange}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Historical baseline</dt>
                    <dd className="mt-0.5 text-[#35505C] tabular-nums">
                      {warning.historicalPatternSummary}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Recent measurement</dt>
                    <dd className="mt-0.5 text-[#35505C] tabular-nums">
                      {warning.recentMeasurementSummary}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-semibold text-[#64748B]">
                      Evidence (Attendance &amp; Academic separated)
                    </dt>
                    <dd className="mt-1.5 space-y-1.5 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] px-4 py-3 font-mono text-xs text-[#0B1D36] tabular-nums">
                      <div>{warning.attendanceEvidence}</div>
                      <div>{warning.academicEvidence}</div>
                      {(warning.attendanceAnalysis.contextNotes.length > 0 ||
                        warning.academicAnalysis.contextNotes.length > 0) && (
                        <div className="border-t border-[#E2E8E7] pt-2 font-sans text-xs text-[#526376]">
                          <span className="font-semibold text-[#0B1D36]">Context notes: </span>
                          {[
                            ...warning.attendanceAnalysis.contextNotes.map(
                              (note) => `Attendance: ${note}`
                            ),
                            ...warning.academicAnalysis.contextNotes.map(
                              (note) =>
                                `${warning.academicAnalysis.subjectEvaluated ?? 'Academic'}: ${note}`
                            ),
                          ].join(' · ')}
                        </div>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Data sufficiency</dt>
                    <dd className="mt-0.5 text-[#35505C]">{warning.dataSufficiencyLabel}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#64748B]">Detection reason</dt>
                    <dd className="mt-0.5 text-[#35505C]">{warning.detectionReason}</dd>
                  </div>
                  <div className="sm:col-span-2 rounded-xl bg-[#EAF7F4]/60 px-4 py-3 border border-[#0D9488]/15">
                    <dt className="font-semibold text-[#0F766E]">Suggested next step</dt>
                    <dd className="mt-0.5 text-sm text-[#0B1D36]">
                      {warning.suggestedNextStep}
                    </dd>
                  </div>
                </dl>

                {/* Optional Expandable "How NOVA detected this" */}
                <div className="mt-4 border-t border-[#EDF1F0] pt-3">
                  <button
                    type="button"
                    onClick={() => toggleTech(warning.studentId)}
                    aria-expanded={isTechOpen}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#526376] hover:text-[#0B1D36]"
                  >
                    <span>How NOVA detected this</span>
                    {isTechOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {isTechOpen && (
                    <div className="mt-2.5 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 font-mono text-xs text-[#35505C] space-y-1">
                      {warning.technicalSummary.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                      <div>Priority rationale: {warning.priorityReason}</div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
