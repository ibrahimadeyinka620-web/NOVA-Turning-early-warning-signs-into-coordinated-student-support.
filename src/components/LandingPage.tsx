import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  HeartHandshake,
  Lock,
  MessageSquareHeart,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { EarlyWarning, NavTab, StudentRecord } from '../types/nova';
import { computePeriodTrends } from '../utils/warningEngine';
import { NovaLogo } from './NovaLogo';
import { StudentAvatar } from './StudentAvatar';
import { TrendChart } from './TrendChart';

interface LandingPageProps {
  students: StudentRecord[];
  warnings: EarlyWarning[];
  onEnterWorkspace: (tab?: NavTab) => void;
  onInspectStudent: (studentId: string) => void;
  onStartGuidedDemo?: () => void;
}

interface WorkflowStagePreview {
  step: string;
  label: string;
  owner: string;
  summary: string;
  safeguard: string;
  tab: NavTab;
}

export const GUIDED_WORKFLOW_STAGES: WorkflowStagePreview[] = [
  {
    step: '01',
    label: 'Select Student',
    owner: 'Demo Setup',
    summary:
      'Choose one fictional learner case from the featured demo profiles or browse all eligible students.',
    safeguard: 'Uses fictional student and caregiver records only.',
    tab: 'workflow',
  },
  {
    step: '02',
    label: 'Understand Early-Warning Evidence',
    owner: 'Statistical Engine',
    summary:
      'Compare the learner’s rolling median baseline against recent attendance and same-subject scores.',
    safeguard: 'Holidays and unrecorded registers are excluded fairly.',
    tab: 'warnings',
  },
  {
    step: '03',
    label: 'Review Teacher Support',
    owner: 'Teacher Support Agent',
    summary:
      'Review the AI-assisted educator briefing, classroom interventions, and editable outreach draft in one workspace.',
    safeguard: 'Read-only evidence summary with zero automatic labels.',
    tab: 'workflow',
  },
  {
    step: '04',
    label: 'Approve Caregiver Outreach',
    owner: 'Teacher Approval Gate',
    summary:
      'Check the check-in wording, enter your approving teacher name, and record explicit approval.',
    safeguard: 'No caregiver simulation unlocks without teacher sign-off.',
    tab: 'workflow',
  },
  {
    step: '05',
    label: 'Review Caregiver Response',
    owner: 'Simulated SMS Flow',
    summary:
      'Select one of the matching 1–7 meeting time options and optionally share context in a simulated reply.',
    safeguard: 'All caregiver communications are simulated — no real texts or calls.',
    tab: 'parent_demo',
  },
  {
    step: '06',
    label: 'Approve Student Support Plan',
    owner: 'Student Support Agent',
    summary:
      'Generate and approve a strength-based 1:1 check-in script and 2-week goal built from privacy-filtered context.',
    safeguard: 'Sensitive family disclosures are withheld before drafting.',
    tab: 'workflow',
  },
  {
    step: '07',
    label: 'Schedule Meeting',
    owner: 'Caregiver & Teacher Coordination',
    summary:
      'Carry the caregiver’s chosen meeting preference into the scheduling form and confirm date, time, and channel.',
    safeguard: 'Requires an identifiable approving teacher before saving.',
    tab: 'workflow',
  },
  {
    step: '08',
    label: 'Meeting Scheduled',
    owner: 'Journey Complete',
    summary:
      'Confirm the persisted upcoming meeting with student details, caregiver preference, teacher identity, and audit trail.',
    safeguard: 'Ends at Meeting Scheduled — ongoing support continues offline.',
    tab: 'workflow',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  students,
  warnings,
  onEnterWorkspace,
  onInspectStudent,
  onStartGuidedDemo,
}) => {
  const [selectedStageIdx, setSelectedStageIdx] = useState(0);

  const trends = useMemo(() => computePeriodTrends(students), [students]);

  const activeWarnings = useMemo(
    () =>
      warnings.filter(
        (w) =>
          w.classification !== 'insufficient_data' &&
          w.classification !== 'recovery_observed'
      ),
    [warnings]
  );

  const topWarning = activeWarnings[0] ?? null;
  const recoveringCount = useMemo(
    () => warnings.filter((w) => w.classification === 'recovery_observed').length,
    [warnings]
  );

  const latestAttendance = useMemo(() => {
    const last = [...trends].reverse().find((t) => t.avgAttendance !== null);
    return last?.avgAttendance ?? null;
  }, [trends]);

  const activeStage = GUIDED_WORKFLOW_STAGES[selectedStageIdx];

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0B1D36]">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8E7]/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] rounded-md"
            aria-label="NOVA Home"
          >
            <NovaLogo tone="on-light" />
          </a>

          <nav
            aria-label="Landing Navigation"
            className="hidden items-center gap-7 md:flex"
          >
            <a
              href="#how-it-works"
              className="whitespace-nowrap text-sm font-medium text-[#526376] transition-colors hover:text-[#0B1D36]"
            >
              How It Works
            </a>
            <a
              href="#features"
              className="whitespace-nowrap text-sm font-medium text-[#526376] transition-colors hover:text-[#0B1D36]"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="whitespace-nowrap text-sm font-medium text-[#526376] transition-colors hover:text-[#0B1D36]"
            >
              Workflow
            </a>
            <a
              href="#principles"
              className="whitespace-nowrap text-sm font-medium text-[#526376] transition-colors hover:text-[#0B1D36]"
            >
              Principles
            </a>
          </nav>

          <button
            type="button"
            onClick={() =>
              onStartGuidedDemo ? onStartGuidedDemo() : onEnterWorkspace('workflow')
            }
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#0B1D36] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#142C4E]"
          >
            <span>Start Guided Demo</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="border-b border-[#E2E8E7]/70 bg-white pb-14 pt-12 sm:pt-16 lg:pb-20 lg:pt-18">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
            {/* Left Copy */}
            <div className="lg:col-span-6 nova-enter">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0F766E]">
                NOVA — Early Student Support
              </p>
              <h1 className="mt-3 font-display text-3xl font-extrabold leading-[1.1] tracking-tight text-[#0B1D36] sm:text-4xl lg:text-[2.9rem] text-balance">
                Notice early.{' '}
                <span className="text-[#0F766E]">Support better.</span>
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#35505C]">
                Identify students at risk early. Coordinate teacher and caregiver
                support. Turn warning signs into timely intervention.
              </p>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#526376]">
                This guided demo walks through 8 connected stages—from personal
                baseline evidence to teacher approval, simulated caregiver
                response, support planning, and a scheduled meeting.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() =>
                    onStartGuidedDemo
                      ? onStartGuidedDemo()
                      : onEnterWorkspace('workflow')
                  }
                  className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#0B1D36] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#142C4E] whitespace-nowrap"
                >
                  <span>Start Guided Demo</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('overview')}
                  className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#CBD5D4] bg-white px-5 text-sm font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] hover:border-[#0D9488]/40 whitespace-nowrap"
                >
                  <Play className="h-4 w-4 text-[#0F766E]" />
                  <span>Explore School Dashboard</span>
                </button>
              </div>

              <ul
                aria-label="Demo Scope"
                className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] px-4 py-3 text-xs font-medium text-[#35505C]"
              >
                <li className="inline-flex items-center gap-1.5 font-semibold text-[#0F766E] whitespace-nowrap tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{GUIDED_WORKFLOW_STAGES.length} guided stages</span>
                </li>
                <li className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                  <span>Fictional student records ({students.length} profiles)</span>
                </li>
                <li className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                  <span>All caregiver communications are simulated</span>
                </li>
              </ul>
            </div>

            {/* Right Authentic Live Product Preview */}
            <div className="lg:col-span-6 nova-enter" style={{ animationDelay: '70ms' }}>
              <div className="relative mx-auto max-w-xl space-y-4">
                {/* Main Live Trend Preview Card */}
                <div className="nova-card p-5 sm:p-6">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#0F766E]">
                        Live Cohort Preview
                      </p>
                      <h2 className="mt-0.5 font-display text-lg font-bold text-[#0B1D36]">
                        Attendance Trend
                      </h2>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-2xl font-bold text-[#0B1D36] tabular-nums">
                        {latestAttendance !== null ? `${latestAttendance}%` : '—'}
                      </div>
                      <p className="text-[11px] text-[#526376]">
                        Latest window
                      </p>
                    </div>
                  </div>
                  <TrendChart data={trends} mode="attendance" compact />
                </div>

                {/* Bottom Duo: Priority Signal + Approval Safeguard */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="nova-card p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Early Signal
                      </span>
                      <span className="font-mono text-[#526376] tabular-nums">
                        {activeWarnings.length} active
                      </span>
                    </div>

                    {topWarning ? (
                      <button
                        type="button"
                        onClick={() => {
                          onEnterWorkspace('overview');
                          onInspectStudent(topWarning.studentId);
                        }}
                        className="mt-3 flex w-full items-center gap-3 rounded-lg bg-[#F6F8F7] p-2.5 text-left transition-colors hover:bg-[#EAF7F4]"
                      >
                        <StudentAvatar
                          name={topWarning.studentName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0B1D36]">
                            {topWarning.studentName}
                          </p>
                          <p className="truncate text-xs text-[#526376]">
                            {topWarning.className} · {topWarning.signalLabel}
                          </p>
                        </div>
                      </button>
                    ) : (
                      <p className="mt-3 text-xs text-[#526376]">
                        No active alerts right now.
                      </p>
                    )}
                  </div>

                  <div className="nova-card flex flex-col justify-between bg-[#EAF7F4]/60 p-4 border-[#0D9488]/20">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Human Approval Gate</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#0B1D36]">
                      Teachers review every AI brief and approve caregiver
                      outreach before any simulation begins.
                    </p>
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace('workflow')}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:text-[#0B1D36]"
                    >
                      <span>Open Agent Workflow</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Pillar Value Strip */}
        <section
          aria-label="Core Capabilities"
          className="border-y border-[#E2E8E7] bg-white py-10"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
            {[
              {
                icon: BarChart3,
                title: 'Explainable Analytics',
                desc: 'Individual rolling median baselines instead of rigid thresholds.',
              },
              {
                icon: Bot,
                title: 'AI-Assisted Support',
                desc: '3 focused agents draft briefs, student plans, and outreach.',
              },
              {
                icon: HeartHandshake,
                title: 'Parent Partnership',
                desc: 'Respectful two-way caregiver check-in simulation with privacy masks.',
              },
              {
                icon: CalendarCheck,
                title: 'Scheduled Meetings',
                desc: 'Turn caregiver preferences into persisted meetings with a full audit trail.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF7F4] text-[#0F766E]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#0B1D36]">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#526376]">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* How NOVA Works */}
        <section id="how-it-works" className="py-16 lg:py-24">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0F766E]">
                How It Works
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0B1D36] text-balance">
                The signs are there. The challenge is noticing them early.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#526376]">
                A gradual attendance dip or a quiet drop from 86% to 74% rarely
                triggers end-of-term alarms. NOVA surfaces those shifts
                fairly — excluding public holidays and unrecorded registers —
                so teachers can check in while support is still easy.
              </p>
              <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-[#E2E8E7] bg-white p-4">
                <div>
                  <div className="font-display text-2xl font-bold text-[#0B1D36] tabular-nums">
                    {activeWarnings.length}
                  </div>
                  <p className="text-xs text-[#526376]">Active review signals</p>
                </div>
                <div>
                  <div className="font-display text-2xl font-bold text-[#0F766E] tabular-nums">
                    {recoveringCount}
                  </div>
                  <p className="text-xs text-[#526376]">Recovery observed</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onEnterWorkspace('warnings')}
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-[#0B1D36] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#142C4E]"
              >
                <span>Inspect Early Warnings</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="lg:col-span-7">
              <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  {
                    num: '01',
                    title: 'Observe',
                    desc: 'Review longitudinal attendance and subject scores or import structured CSV records.',
                    icon: Eye,
                  },
                  {
                    num: '02',
                    title: 'Detect',
                    desc: 'Measure change relative to each student’s own median baseline and persistence.',
                    icon: TrendingUp,
                  },
                  {
                    num: '03',
                    title: 'Review',
                    desc: 'Inspect transparent evidence and generate a concise educator brief before acting.',
                    icon: Sparkles,
                  },
                  {
                    num: '04',
                    title: 'Support',
                    desc: 'Approve caregiver outreach, coordinate student plans, and schedule caregiver meetings.',
                    icon: ClipboardCheck,
                  },
                ].map((step) => {
                  const Icon = step.icon;
                  return (
                    <li key={step.num} className="nova-card nova-card-hover p-5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[#0F766E]">
                          {step.num}
                        </span>
                        <Icon className="h-4 w-4 text-[#0F766E]" />
                      </div>
                      <h3 className="mt-3 font-display text-lg font-bold text-[#0B1D36]">
                        {step.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#526376]">
                        {step.desc}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </section>

        {/* Signature Midnight Navy Features Band */}
        <section id="features" className="bg-[#0B1D36] py-16 text-white lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
                Platform Capabilities
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
                Thoughtful Tools for Smarter Student Support
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Everything educators need to notice early, collaborate with
                families, and document caring interventions without extra noise.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: BarChart3,
                  title: 'Explainable Early-Warning Analytics',
                  desc: 'See exact baseline windows, recent medians, holiday exclusions, and sufficiency checks behind every signal.',
                  tab: 'warnings' as NavTab,
                },
                {
                  icon: TrendingUp,
                  title: 'Student Performance Trends',
                  desc: 'Dual attendance and same-subject score charts surface subtle declines even among passing learners.',
                  tab: 'records' as NavTab,
                },
                {
                  icon: Users,
                  title: 'Teacher Support Workspace',
                  desc: 'Prioritized queue with contextual notes, privacy-role views, follow-up statuses, and resolution history.',
                  tab: 'support' as NavTab,
                },
                {
                  icon: Bot,
                  title: 'AI-Assisted Student Support',
                  desc: 'Three specialized server-side agents coordinate educator briefs, student plans, and caregiver drafts.',
                  tab: 'workflow' as NavTab,
                },
                {
                  icon: MessageSquareHeart,
                  title: 'Caregiver Engagement Simulator',
                  desc: 'Demonstrate respectful two-way check-ins, 7 structured reason replies, and meeting slot preferences safely.',
                  tab: 'parent_demo' as NavTab,
                },
                {
                  icon: Lock,
                  title: 'Privacy-Conscious Design',
                  desc: 'Switch between Assigned Teacher and General Staff views to mask sensitive family context automatically.',
                  tab: 'support' as NavTab,
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <button
                    key={feat.title}
                    type="button"
                    onClick={() => onEnterWorkspace(feat.tab)}
                    className="group rounded-xl border border-white/10 bg-[#142C4E]/75 p-6 text-left transition-all hover:border-[#2DD4BF]/50 hover:bg-[#142C4E]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0D9488]/20 text-[#5EEAD4]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-base font-bold text-white">
                      {feat.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      {feat.desc}
                    </p>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#5EEAD4] transition-transform group-hover:translate-x-0.5">
                      <span>Explore view</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive 8-Stage Workflow Preview */}
        <section id="workflow" className="py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0F766E]">
                  8 Guided Stages
                </p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B1D36]">
                  From early signal to Meeting Scheduled.
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onEnterWorkspace('workflow')}
                className="inline-flex h-10 items-center gap-2 self-start whitespace-nowrap rounded-lg border border-[#CBD5D4] bg-white px-4 text-sm font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] sm:self-auto"
              >
                <span>Start Guided Demo</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {GUIDED_WORKFLOW_STAGES.map((stage, idx) => {
                const isSelected = idx === selectedStageIdx;
                return (
                  <button
                    key={stage.step}
                    type="button"
                    onClick={() => setSelectedStageIdx(idx)}
                    aria-pressed={isSelected}
                    className={`rounded-xl border px-3.5 py-3 text-left transition-all ${
                      isSelected
                        ? 'border-[#0D9488] bg-[#0B1D36] text-white'
                        : 'border-[#E2E8E7] bg-white text-[#0B1D36] hover:border-[#0D9488]/50 hover:bg-[#EAF7F4]/50'
                    }`}
                  >
                    <div
                      className={`font-mono text-[11px] font-semibold ${
                        isSelected ? 'text-[#5EEAD4]' : 'text-[#0F766E]'
                      }`}
                    >
                      {stage.step}
                    </div>
                    <div className="mt-1 text-xs font-semibold leading-snug">
                      {stage.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 nova-card flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#0F766E]">
                  Stage {activeStage.step} of {GUIDED_WORKFLOW_STAGES.length} · {activeStage.owner}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-[#0B1D36]">
                  {activeStage.label}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#526376]">
                  {activeStage.summary}
                </p>
                <p className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-[#0F766E]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>{activeStage.safeguard}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onEnterWorkspace(activeStage.tab)}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0D9488]"
              >
                <span>See Stage in App</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Soft-Mint Responsible AI Banner */}
        <section id="principles" className="pb-16 lg:pb-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-[#0D9488]/20 bg-[#EAF7F4] p-7 sm:p-9 md:flex-row md:items-center">
              <div className="flex items-start gap-4 max-w-2xl">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-[#0F766E] border border-[#0D9488]/15">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0B1D36] sm:text-2xl">
                    AI that supports educators. Not replaces them.
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#35505C]">
                    Transparent statistical baselines, explicit teacher approval
                    before caregiver outreach, privacy-masked staff views, and
                    simulated-only parent messaging.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onStartGuidedDemo
                    ? onStartGuidedDemo()
                    : onEnterWorkspace('workflow')
                }
                className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#0F766E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B1D36]"
              >
                <span>Start Guided Demo</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#0B1D36] py-12 text-slate-300">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-8 px-4 sm:px-6 md:flex-row md:items-end lg:px-8">
          <div>
            <NovaLogo tone="on-dark" />
            <p className="mt-3 max-w-sm text-sm text-slate-300">
              A smarter, kinder, more supportive school system — helping
              educators notice early and coordinate care.
            </p>
          </div>
          <div className="space-y-3 md:text-right">
            <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-200 md:justify-end">
              <button
                type="button"
                onClick={() => onEnterWorkspace('overview')}
                className="hover:text-[#5EEAD4]"
              >
                School Overview
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('records')}
                className="hover:text-[#5EEAD4]"
              >
                Student Records
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('workflow')}
                className="hover:text-[#5EEAD4]"
              >
                Agent Workflow
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('parent_demo')}
                className="hover:text-[#5EEAD4]"
              >
                Parent Simulator
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Interactive demo using fictional student and caregiver records
              only. No real messages or phone calls are sent.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
