/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Home, Search, X } from 'lucide-react';
import { LandingPage } from './components/LandingPage';
import { SidebarNav } from './components/SidebarNav';
import { OverviewDashboard } from './components/OverviewDashboard';
import { StudentRecordsView } from './components/StudentRecordsView';
import { EarlyWarningsView } from './components/EarlyWarningsView';
import { TeacherSupportListView } from './components/TeacherSupportListView';
import { ParentMessagingDemoView } from './components/ParentMessagingDemoView';
import { AgentWorkflowView } from './components/AgentWorkflowView';
import { StudentDetailModal } from './components/StudentDetailModal';
import { CsvImportModal } from './components/CsvImportModal';
import { StudentAvatar } from './components/StudentAvatar';
import { PARENT_REASON_OPTIONS } from './data/sampleStudents';
import { getSupabaseClient } from './lib/supabaseClient';
import {
  AgentWorkflowState,
  EarlyWarning,
  MeetingPreference,
  NavTab,
  ParentReasonCode,
  PrivacyViewRole,
  StudentRecord,
  TeacherSupportCase,
} from './types/nova';
import {
  ensureWorkflowState,
  GuidedStepId,
  recordSimulatedParentReplyInWorkflow,
} from './utils/agentWorkflow';
import { detectAllWarnings, getLocalDateISO } from './utils/warningEngine';
import {
  getDefaultNovaState,
  loadNovaState,
  PersistedNovaState,
  resetNovaState,
  saveNovaState,
} from './utils/storage';
import {
  createSupabaseDemoAdapter,
  NovaSyncCoordinator,
  SyncStatus,
} from './utils/remotePersistence';

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'School Overview',
  records: 'Student Records',
  warnings: 'Early Warnings',
  support: 'Teacher Support',
  workflow: 'Agent Workflow',
  parent_demo: 'Parent Simulator',
};

export default function App() {
  const [state, setState] = useState<PersistedNovaState>(() => loadNovaState());
  const [localMutationVersion, setLocalMutationVersion] = useState(0);
  const autostartDemo =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';
  const [showLanding, setShowLanding] = useState(!autostartDemo);
  const [activeTab, setActiveTab] = useState<NavTab>(
    autostartDemo ? 'workflow' : 'overview'
  );
  const [initialGuidedStep, setInitialGuidedStep] =
    useState<GuidedStepId | null>(autostartDemo ? 'select_student' : null);
  const [guidedLaunchNonce, setGuidedLaunchNonce] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [inspectedStudentId, setInspectedStudentId] = useState<string | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [privacyRole, setPrivacyRole] =
    useState<PrivacyViewRole>('assigned_teacher');
  const [selectedParentDemoStudentId, setSelectedParentDemoStudentId] =
    useState<string>('STU-102');
  const [restoreBanner, setRestoreBanner] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [quickSearchFocused, setQuickSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const coordinatorRef = useRef<NovaSyncCoordinator | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => {
    const hasClient = getSupabaseClient() !== null;
    return hasClient
      ? {
          kind: 'connecting',
          message: 'Connecting to School Workspace…',
          lastSyncedAt: null,
          isConfigured: true,
        }
      : {
          kind: 'offline',
          message: 'Supabase not configured — using local browser fallback',
          lastSyncedAt: null,
          isConfigured: false,
        };
  });

  useEffect(() => {
    const client = getSupabaseClient();
    const coordinator = new NovaSyncCoordinator({
      adapter: client ? createSupabaseDemoAdapter(client) : null,
      saveLocal: saveNovaState,
      loadDefault: getDefaultNovaState,
      onRemoteStateLoaded: (remoteState) => {
        setState(remoteState);
      },
      onStatusChange: (nextStatus) => {
        setSyncStatus(nextStatus);
      },
    });

    coordinatorRef.current = coordinator;
    setSyncStatus(coordinator.getStatus());
    void coordinator.bootstrap();

    return () => {
      coordinator.dispose();
      if (coordinatorRef.current === coordinator) {
        coordinatorRef.current = null;
      }
    };
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (localMutationVersion > 0) {
      void coordinatorRef.current?.queueSave(stateRef.current);
    }
  }, [localMutationVersion]);

  const warnings = useMemo(
    () => detectAllWarnings(state.students, state.thresholds),
    [state.students, state.thresholds]
  );

  const warningsByStudent = useMemo(() => {
    const map: Record<string, EarlyWarning> = {};
    for (const w of warnings) {
      map[w.studentId] = w;
    }
    return map;
  }, [warnings]);

  const activeSupportWarnings = useMemo(
    () =>
      warnings.filter(
        (w) =>
          w.classification !== 'insufficient_data' &&
          w.classification !== 'recovery_observed' &&
          state.teacherCases[w.studentId]?.followUpStatus !== 'resolved'
      ),
    [warnings, state.teacherCases]
  );

  const awaitingFollowUpCount = useMemo(
    () =>
      activeSupportWarnings.filter((w) => {
        const c = state.teacherCases[w.studentId];
        return (
          !c ||
          c.followUpStatus === 'unreviewed' ||
          c.followUpStatus === 'follow_up_required'
        );
      }).length,
    [activeSupportWarnings, state.teacherCases]
  );

  const awaitingParentCount = useMemo(
    () =>
      activeSupportWarnings.filter((w) => {
        const outreach = state.parentOutreach[w.studentId];
        return !outreach || outreach.responseStatus === 'awaiting';
      }).length,
    [activeSupportWarnings, state.parentOutreach]
  );

  const pendingApprovalCount = useMemo(
    () =>
      activeSupportWarnings.filter((w) => {
        const outreach = state.parentOutreach[w.studentId];
        const wf = state.agentWorkflows?.[w.studentId];
        if (outreach?.responseStatus === 'responded') return false;
        return wf?.teacherApproval.status !== 'approved';
      }).length,
    [activeSupportWarnings, state.parentOutreach, state.agentWorkflows]
  );

  const inspectedStudent =
    state.students.find((s) => s.id === inspectedStudentId) ?? null;

  const quickSearchResults = useMemo(() => {
    const q = quickSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return state.students
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q) ||
          s.primarySubject.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [state.students, quickSearchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        setQuickSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleImportStudents = (imported: StudentRecord[]) => {
    setState((prev) => {
      const byId = new Map(prev.students.map((s) => [s.id, s]));
      const nextOutreach = { ...prev.parentOutreach };
      const nextCases = { ...prev.teacherCases };
      const today = getLocalDateISO();

      for (const s of imported) {
        byId.set(s.id, s);
        if (!nextOutreach[s.id]) {
          nextOutreach[s.id] = {
            studentId: s.id,
            sentDate: today,
            responseStatus: 'awaiting',
            selectedChoiceCode: null,
            selectedReasonLabel: null,
            parentNote: '',
            respondedDate: null,
          };
        }
        if (!nextCases[s.id]) {
          nextCases[s.id] = {
            studentId: s.id,
            followUpStatus: 'unreviewed',
            supportAction: '',
            contextualNote: '',
            updatedAt: today,
            history: [],
          };
        }
      }

      return {
        ...prev,
        students: Array.from(byId.values()),
        parentOutreach: nextOutreach,
        teacherCases: nextCases,
      };
    });
    setLocalMutationVersion((v) => v + 1);
  };

  const handleSubmitParentResponse = (
    studentId: string,
    choiceCode: ParentReasonCode,
    note: string,
    meetingPreference?: MeetingPreference
  ) => {
    const matchedOption = PARENT_REASON_OPTIONS.find((o) => o.code === choiceCode);
    const today = getLocalDateISO();

    setState((prev) => {
      const student = prev.students.find((s) => s.id === studentId);
      const warning = warningsByStudent[studentId] ?? null;
      const existingOutreach = prev.parentOutreach[studentId];
      const nextWorkflows = { ...(prev.agentWorkflows ?? {}) };

      if (student) {
        const currentWorkflow = ensureWorkflowState({
          existing: nextWorkflows[studentId],
          student,
          warning,
          outreach: existingOutreach,
          teacherCase: prev.teacherCases[studentId],
          nowDate: today,
        });
        if (currentWorkflow.teacherApproval.status === 'approved') {
          nextWorkflows[studentId] = recordSimulatedParentReplyInWorkflow(
            currentWorkflow,
            {
              reasonLabel: matchedOption?.label ?? 'Other',
              meetingPreference,
              nowDate: today,
            }
          );
        }
      }

      return {
        ...prev,
        parentOutreach: {
          ...prev.parentOutreach,
          [studentId]: {
            studentId,
            sentDate: existingOutreach?.sentDate ?? today,
            responseStatus: 'responded',
            selectedChoiceCode: choiceCode,
            selectedReasonLabel: matchedOption?.label ?? 'Other',
            parentNote: note,
            respondedDate: today,
            meetingPreference:
              meetingPreference ?? existingOutreach?.meetingPreference,
          },
        },
        agentWorkflows: nextWorkflows,
      };
    });
    setLocalMutationVersion((v) => v + 1);
  };

  const handleUpdateWorkflow = (
    studentId: string,
    nextWorkflow: AgentWorkflowState
  ) => {
    setState((prev) => ({
      ...prev,
      agentWorkflows: {
        ...(prev.agentWorkflows ?? {}),
        [studentId]: nextWorkflow,
      },
    }));
    setLocalMutationVersion((v) => v + 1);
  };

  const handleUpdateTeacherCase = (
    studentId: string,
    updates: Partial<TeacherSupportCase>
  ) => {
    const today = getLocalDateISO();
    setState((prev) => {
      const existing = prev.teacherCases[studentId] ?? {
        studentId,
        followUpStatus: 'unreviewed',
        supportAction: '',
        contextualNote: '',
        updatedAt: today,
        history: [],
      };

      const nextStatus = updates.followUpStatus ?? existing.followUpStatus;
      const nextHistory = [...(existing.history ?? [])];

      if (
        updates.followUpStatus === 'resolved' &&
        existing.followUpStatus !== 'resolved'
      ) {
        const w = warningsByStudent[studentId];
        nextHistory.push({
          date: today,
          classificationLabel: w?.signalLabel ?? 'Support case resolved',
          priorityLabel: w?.priorityLabel ?? 'Routine monitoring',
          summary:
            updates.supportAction ||
            existing.supportAction ||
            'Teacher marked case resolved.',
        });
      }

      return {
        ...prev,
        teacherCases: {
          ...prev.teacherCases,
          [studentId]: {
            ...existing,
            ...updates,
            followUpStatus: nextStatus,
            history: nextHistory,
            updatedAt: today,
          },
        },
      };
    });
    setLocalMutationVersion((v) => v + 1);
  };

  const handleRestoreSampleData = () => {
    const fresh = coordinatorRef.current
      ? coordinatorRef.current.restoreSampleData().state
      : resetNovaState();
    setState(fresh);
    setInspectedStudentId(null);
    setSelectedParentDemoStudentId('STU-102');
    setRestoreBanner(true);
    window.setTimeout(() => setRestoreBanner(false), 3000);
  };

  const handleOpenParentDemoForStudent = (studentId: string) => {
    setSelectedParentDemoStudentId(studentId);
    setActiveTab('parent_demo');
    setShowLanding(false);
  };

  const handleOpenWorkflowForStudent = (studentId: string) => {
    setSelectedParentDemoStudentId(studentId);
    setInitialGuidedStep(null);
    setActiveTab('workflow');
    setShowLanding(false);
  };

  const handleStartGuidedDemo = (studentId: string = 'STU-102') => {
    setSelectedParentDemoStudentId(studentId);
    setInitialGuidedStep('select_student');
    setGuidedLaunchNonce((n) => n + 1);
    setActiveTab('workflow');
    setShowLanding(false);
  };

  const handleEnterWorkspace = (tab?: NavTab) => {
    if (tab) setActiveTab(tab);
    setShowLanding(false);
  };

  if (showLanding) {
    return (
      <>
        <LandingPage
          students={state.students}
          warnings={warnings}
          onEnterWorkspace={handleEnterWorkspace}
          onStartGuidedDemo={() => handleStartGuidedDemo('STU-102')}
          onInspectStudent={(id) => {
            setShowLanding(false);
            setInspectedStudentId(id);
          }}
        />
        <StudentDetailModal
          student={inspectedStudent}
          warning={inspectedStudent ? warningsByStudent[inspectedStudent.id] ?? null : null}
          thresholds={state.thresholds}
          outreach={
            inspectedStudent ? state.parentOutreach[inspectedStudent.id] : undefined
          }
          teacherCase={
            inspectedStudent ? state.teacherCases[inspectedStudent.id] : undefined
          }
          onClose={() => setInspectedStudentId(null)}
          onOpenSupportList={() => {
            setActiveTab('support');
            setShowLanding(false);
          }}
          onOpenParentDemo={handleOpenParentDemoForStudent}
          onOpenWorkflow={handleOpenWorkflowForStudent}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0B1D36]">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onBackToLanding={() => setShowLanding(true)}
        flaggedCount={activeSupportWarnings.length}
        awaitingFollowUpCount={awaitingFollowUpCount}
        awaitingParentCount={awaitingParentCount}
        pendingApprovalCount={pendingApprovalCount}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((prev) => !prev)}
        onRestoreSampleData={handleRestoreSampleData}
        syncStatus={syncStatus}
        onRetrySync={() => void coordinatorRef.current?.retrySync()}
      />

      <main className="lg:pl-64">
        {/* Sticky Workspace Top Utility Bar */}
        <div className="sticky top-14 z-20 border-b border-[#E2E8E7] bg-white/95 backdrop-blur-md lg:top-0">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <nav
              aria-label="Breadcrumb"
              className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#64748B] shrink-0"
            >
              <button
                type="button"
                onClick={() => setShowLanding(true)}
                className="inline-flex items-center gap-1 hover:text-[#0B1D36] transition-colors"
              >
                <Home className="h-3.5 w-3.5" />
                <span>NOVA</span>
              </button>
              <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8]" />
              <span className="font-semibold text-[#0B1D36]">
                {TAB_LABELS[activeTab]}
              </span>
            </nav>

            <div ref={searchBoxRef} className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <label htmlFor="global-student-search" className="sr-only">
                Quick search students
              </label>
              <input
                id="global-student-search"
                type="text"
                value={quickSearchQuery}
                onFocus={() => setQuickSearchFocused(true)}
                onChange={(e) => {
                  setQuickSearchQuery(e.target.value);
                  setQuickSearchFocused(true);
                }}
                placeholder="Search students by name, class, or ID..."
                className="h-9 w-full rounded-lg border border-[#E2E8E7] bg-[#F6F8F7] pl-9 pr-8 text-xs text-[#0B1D36] placeholder:text-[#7C8C9C] transition-colors focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
              {quickSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickSearchQuery('');
                    setQuickSearchFocused(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1D36]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {quickSearchFocused && quickSearchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-xl border border-[#E2E8E7] bg-white shadow-lg">
                  {quickSearchResults.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-[#64748B]">
                      No students matching &ldquo;{quickSearchQuery}&rdquo;.
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#EDF1F0]">
                      {quickSearchResults.map((student) => {
                        const w = warningsByStudent[student.id];
                        return (
                          <li key={student.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setInspectedStudentId(student.id);
                                setQuickSearchQuery('');
                                setQuickSearchFocused(false);
                              }}
                              className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#EAF7F4]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <StudentAvatar name={student.name} size="sm" />
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-[#0B1D36]">
                                    {student.name}
                                  </div>
                                  <div className="truncate text-[11px] text-[#64748B]">
                                    {student.id} · {student.className} · {student.primarySubject}
                                  </div>
                                </div>
                              </div>
                              {w && w.classification !== 'insufficient_data' && (
                                <span
                                  className={`shrink-0 text-[11px] font-semibold ${
                                    w.classification === 'recovery_observed'
                                      ? 'text-[#0F766E]'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {w.classification === 'recovery_observed'
                                    ? 'Recovering'
                                    : 'Active signal'}
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="hidden md:flex items-center gap-2.5 shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0B1D36] text-xs font-bold text-white">
                E
              </div>
              <div className="text-left leading-tight">
                <div className="text-xs font-semibold text-[#0B1D36]">Educator</div>
                <div className="text-[11px] text-[#64748B]">Demo Workspace</div>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {syncStatus.kind === 'save_failed' && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
            >
              <span>
                Remote save failed — your latest changes are saved in this browser only.
              </span>
              <button
                type="button"
                onClick={() => void coordinatorRef.current?.retrySync()}
                className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Retry sync
              </button>
            </div>
          )}

          {restoreBanner && (
            <div
              role="status"
              className="mb-6 rounded-xl border border-[#0D9488]/25 bg-[#EAF7F4] px-4 py-3 text-xs font-semibold text-[#0F766E]"
            >
              Example records restored: 12 fictional student profiles, baseline settings, and illustrative scenarios have been reset.
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewDashboard
              students={state.students}
              warnings={warnings}
              parentOutreach={state.parentOutreach}
              teacherCases={state.teacherCases}
              onNavigate={setActiveTab}
              onInspectStudent={setInspectedStudentId}
              onStartGuidedDemo={() => handleStartGuidedDemo('STU-102')}
            />
          )}

          {activeTab === 'records' && (
            <StudentRecordsView
              students={state.students}
              thresholds={state.thresholds}
              warningsByStudent={warningsByStudent}
              onSelectStudent={setInspectedStudentId}
              onOpenCsvModal={() => setCsvModalOpen(true)}
            />
          )}

          {activeTab === 'warnings' && (
            <EarlyWarningsView
              warnings={warnings}
              totalStudents={state.students.length}
              thresholds={state.thresholds}
              onUpdateThresholds={(next) => {
                setState((prev) => ({ ...prev, thresholds: next }));
                setLocalMutationVersion((v) => v + 1);
              }}
              onInspectStudent={setInspectedStudentId}
              onOpenSupportList={() => setActiveTab('support')}
              onOpenParentDemo={handleOpenParentDemoForStudent}
              onOpenWorkflowForStudent={handleOpenWorkflowForStudent}
            />
          )}

          {activeTab === 'workflow' && (
            <AgentWorkflowView
              students={state.students}
              warningsByStudent={warningsByStudent}
              parentOutreach={state.parentOutreach}
              teacherCases={state.teacherCases}
              agentWorkflows={state.agentWorkflows ?? {}}
              selectedStudentId={selectedParentDemoStudentId}
              privacyRole={privacyRole}
              onChangePrivacyRole={setPrivacyRole}
              onSelectStudentId={setSelectedParentDemoStudentId}
              onUpdateWorkflow={handleUpdateWorkflow}
              onResolveTeacherCase={(studentId, resolutionNote) =>
                handleUpdateTeacherCase(studentId, {
                  followUpStatus: 'resolved',
                  supportAction: resolutionNote,
                })
              }
              onInspectStudent={setInspectedStudentId}
              onOpenParentDemo={handleOpenParentDemoForStudent}
              initialGuidedStep={initialGuidedStep}
              guidedLaunchNonce={guidedLaunchNonce}
              onSubmitParentResponse={handleSubmitParentResponse}
              onSaveTeacherCase={handleUpdateTeacherCase}
              onRestartDemo={handleRestoreSampleData}
            />
          )}

          {activeTab === 'support' && (
            <TeacherSupportListView
              warnings={warnings}
              parentOutreach={state.parentOutreach}
              teacherCases={state.teacherCases}
              privacyRole={privacyRole}
              onChangePrivacyRole={setPrivacyRole}
              onUpdateTeacherCase={handleUpdateTeacherCase}
              onInspectStudent={setInspectedStudentId}
              onOpenParentDemo={handleOpenParentDemoForStudent}
              onOpenWorkflowForStudent={handleOpenWorkflowForStudent}
            />
          )}

          {activeTab === 'parent_demo' && (
            <ParentMessagingDemoView
              students={state.students}
              warningsByStudent={warningsByStudent}
              parentOutreach={state.parentOutreach}
              agentWorkflows={state.agentWorkflows ?? {}}
              selectedStudentId={selectedParentDemoStudentId}
              onSelectStudentId={setSelectedParentDemoStudentId}
              onSubmitParentResponse={handleSubmitParentResponse}
              onOpenSupportList={() => setActiveTab('support')}
              onOpenWorkflowForStudent={handleOpenWorkflowForStudent}
            />
          )}
        </div>
      </main>

      <StudentDetailModal
        student={inspectedStudent}
        warning={inspectedStudent ? warningsByStudent[inspectedStudent.id] ?? null : null}
        thresholds={state.thresholds}
        outreach={
          inspectedStudent ? state.parentOutreach[inspectedStudent.id] : undefined
        }
        teacherCase={
          inspectedStudent ? state.teacherCases[inspectedStudent.id] : undefined
        }
        onClose={() => setInspectedStudentId(null)}
        onOpenSupportList={() => setActiveTab('support')}
        onOpenParentDemo={handleOpenParentDemoForStudent}
        onOpenWorkflow={handleOpenWorkflowForStudent}
      />

      <CsvImportModal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        onImportStudents={handleImportStudents}
      />
    </div>
  );
}
