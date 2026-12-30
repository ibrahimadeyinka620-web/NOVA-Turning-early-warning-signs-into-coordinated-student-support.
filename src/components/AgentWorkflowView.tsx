import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  GraduationCap,
  History,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { PARENT_REASON_OPTIONS } from '../data/sampleStudents';
import {
  buildMeetingPreferenceFromOption,
  CAREGIVER_MEETING_OPTIONS,
  enforceCanonicalMeetingOptionsInDraft,
  getMeetingOptionById,
  resolveNextDateForWeekday,
} from '../data/meetingOptions';
import {
  AgentId,
  AgentWorkflowState,
  EarlyWarning,
  MeetingChannel,
  MeetingPreference,
  ParentOutreachRecord,
  ParentReasonCode,
  PrivacyViewRole,
  StudentRecord,
  TeacherSupportCase,
} from '../types/nova';
import {
  acknowledgeWarningEvidence,
  AGENT_METADATA,
  applyParentPartnershipOutput,
  applyStudentSupportOutput,
  applyTeacherSupportOutput,
  approveParentReplySummary,
  approveStudentPlan,
  approveTeacherOutreach,
  buildValidatedFallbackStudentPlan,
  computeGuidedJourneySteps,
  confirmTeacherMeeting,
  deferTeacherOutreach,
  ensureWorkflowState,
  GuidedStepId,
  isValidScheduledMeeting,
  MEETING_CHANNEL_LABELS,
  requestParentReplyEdits,
  requestStudentPlanEdits,
  sanitizeCaregiverContextForStudentAgent,
  splitFeaturedAndRemainingStudents,
  WORKFLOW_STAGE_LABELS,
} from '../utils/agentWorkflow';
import {
  AgentApiError,
  AgentServerStatus,
  fetchAgentServerStatus,
  runServerAgent,
} from '../utils/agentApi';
import { StudentAvatar } from './StudentAvatar';
import { TeacherSupportWorkspaceSection } from './TeacherSupportWorkspaceSection';
import { TrendChart } from './TrendChart';

interface AgentWorkflowViewProps {
  students: StudentRecord[];
  warningsByStudent: Record<string, EarlyWarning>;
  parentOutreach: Record<string, ParentOutreachRecord>;
  teacherCases: Record<string, TeacherSupportCase>;
  agentWorkflows: Record<string, AgentWorkflowState>;
  selectedStudentId: string;
  privacyRole: PrivacyViewRole;
  onChangePrivacyRole: (role: PrivacyViewRole) => void;
  onSelectStudentId: (studentId: string) => void;
  onUpdateWorkflow: (studentId: string, next: AgentWorkflowState) => void;
  onResolveTeacherCase: (studentId: string, resolutionNote: string) => void;
  onInspectStudent: (studentId: string) => void;
  onOpenParentDemo: (studentId: string) => void;
  initialGuidedStep?: GuidedStepId | null;
  guidedLaunchNonce?: number;
  onSubmitParentResponse?: (
    studentId: string,
    choiceCode: ParentReasonCode,
    note: string,
    meetingPreference?: MeetingPreference
  ) => void;
  onSaveTeacherCase?: (
    studentId: string,
    updates: Partial<TeacherSupportCase>
  ) => void;
  onRestartDemo?: () => void;
}

export const AgentWorkflowView: React.FC<AgentWorkflowViewProps> = ({
  students,
  warningsByStudent,
  parentOutreach,
  teacherCases,
  agentWorkflows,
  selectedStudentId,
  privacyRole,
  onChangePrivacyRole,
  onSelectStudentId,
  onUpdateWorkflow,
  onResolveTeacherCase,
  onInspectStudent,
  onOpenParentDemo,
  initialGuidedStep = null,
  guidedLaunchNonce = 0,
  onSubmitParentResponse,
  onSaveTeacherCase,
  onRestartDemo,
}) => {
  const [_serverStatus, setServerStatus] = useState<AgentServerStatus | null>(
    null
  );
  void _serverStatus;
  const [runningAgent, setRunningAgent] = useState<string | null>(null);
  const [agentError, setAgentError] = useState<AgentApiError | null>(null);
  const [lastFailedAgent, setLastFailedAgent] = useState<{
    agentId: AgentId;
    mode?: 'draft_outreach' | 'handle_response';
  } | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [showAllStudents, setShowAllStudents] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  const eligibleStudents = useMemo(
    () =>
      students.filter((s) => {
        const w = warningsByStudent[s.id];
        return w && w.classification !== 'insufficient_data';
      }),
    [students, warningsByStudent]
  );

  const { featured: featuredStudents, remaining: remainingStudents } = useMemo(
    () => splitFeaturedAndRemainingStudents(eligibleStudents),
    [eligibleStudents]
  );

  const activeStudent =
    eligibleStudents.find((s) => s.id === selectedStudentId) ??
    featuredStudents[0] ??
    eligibleStudents[0] ??
    null;

  const activeWarning = activeStudent
    ? warningsByStudent[activeStudent.id] ?? null
    : null;
  const activeOutreach = activeStudent
    ? parentOutreach[activeStudent.id]
    : undefined;
  const activeTeacherCase = activeStudent
    ? teacherCases[activeStudent.id]
    : undefined;

  const workflow = useMemo(() => {
    if (!activeStudent) return null;
    return ensureWorkflowState({
      existing: agentWorkflows[activeStudent.id],
      student: activeStudent,
      warning: activeWarning,
      outreach: activeOutreach,
      teacherCase: activeTeacherCase,
    });
  }, [
    activeStudent,
    activeWarning,
    activeOutreach,
    activeTeacherCase,
    agentWorkflows,
  ]);

  const journey = useMemo(() => {
    if (!workflow) return null;
    return computeGuidedJourneySteps({
      student: activeStudent,
      warning: activeWarning,
      workflow,
      outreach: activeOutreach,
      teacherCase: activeTeacherCase,
    });
  }, [
    activeStudent,
    activeWarning,
    workflow,
    activeOutreach,
    activeTeacherCase,
  ]);

  const [focusedStepId, setFocusedStepId] = useState<GuidedStepId | null>(
    initialGuidedStep
  );

  useEffect(() => {
    if (guidedLaunchNonce > 0 && initialGuidedStep) {
      setFocusedStepId(initialGuidedStep);
    }
  }, [guidedLaunchNonce, initialGuidedStep]);

  // Keep focused step valid if student switches externally or becomes locked after reset
  useEffect(() => {
    if (!journey) return;
    setFocusedStepId((prev) => {
      if (!prev) return journey.currentStepId;
      const match = journey.steps.find((s) => s.id === prev);
      if (!match || !match.unlocked) {
        return journey.currentStepId;
      }
      return prev;
    });
  }, [activeStudent?.id, journey]);

  // Local editable drafts
  const [draftMessage, setDraftMessage] = useState('');
  const [reviewerName, setReviewerName] = useState('');
  const [approverNameError, setApproverNameError] = useState<string | null>(null);
  const [reviewerNote, setReviewerNote] = useState('');
  const [selectedMeetingOptionId, setSelectedMeetingOptionId] = useState<string>(
    CAREGIVER_MEETING_OPTIONS[0].id
  );
  const [preferredChannel, setPreferredChannel] =
    useState<MeetingChannel>(CAREGIVER_MEETING_OPTIONS[0].defaultChannel);
  const [languageOrAccessNote, setLanguageOrAccessNote] = useState('');
  const [selectedChoice, setSelectedChoice] = useState<ParentReasonCode>('7');
  const [parentNoteDraft, setParentNoteDraft] = useState('');
  const [meetingChannel, setMeetingChannel] = useState<MeetingChannel>('phone');
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingTime, setMeetingTime] = useState('');
  const [meetingAgenda, setMeetingAgenda] = useState('');
  const [meetingFormError, setMeetingFormError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAgentServerStatus().then((status) => {
      if (!cancelled) setServerStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Cancel any in-flight AI request cleanly on unmount or student change
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      runningRef.current = false;
      setRunningAgent(null);
    };
  }, [activeStudent?.id]);

  useEffect(() => {
    if (!workflow) return;
    setDraftMessage(
      enforceCanonicalMeetingOptionsInDraft(
        workflow.teacherApproval.approvedDraftMessage
      )
    );
    setReviewerNote(workflow.teacherApproval.reviewerNote);

    const pref = activeOutreach?.meetingPreference;
    const matchedOpt = getMeetingOptionById(pref?.selectedOptionId);

    setMeetingChannel(
      workflow.confirmedMeeting?.channel &&
        workflow.confirmedMeeting.channel !== 'no_meeting_needed'
        ? workflow.confirmedMeeting.channel
        : pref?.preferredChannel && pref.preferredChannel !== 'no_meeting_needed'
          ? pref.preferredChannel
          : matchedOpt?.defaultChannel ?? 'phone'
    );
    setMeetingDate(
      workflow.confirmedMeeting?.scheduledDate ||
        (matchedOpt ? resolveNextDateForWeekday(matchedOpt.weekdayIndex) : '')
    );
    setMeetingTime(
      workflow.confirmedMeeting?.scheduledTime ||
        matchedOpt?.suggestedTime24h ||
        '15:30'
    );
    setMeetingAgenda(
      workflow.confirmedMeeting?.agendaNote ??
        workflow.parentPartnership?.meetingAgendaSuggestion ??
        ''
    );
    setAgentError(null);
    setLastFailedAgent(null);
    setFormError(null);
    setApproverNameError(null);
    setMeetingFormError(null);
  }, [
    activeStudent?.id,
    workflow?.teacherApproval.approvedDraftMessage,
    workflow?.confirmedMeeting?.scheduledDate,
    activeOutreach?.meetingPreference?.selectedOptionId,
    activeOutreach?.meetingPreference?.preferredChannel,
  ]);

  useEffect(() => {
    if (!activeStudent) return;
    const pref = activeOutreach?.meetingPreference;
    if (pref?.requested && pref.selectedOptionId) {
      const matched = getMeetingOptionById(pref.selectedOptionId);
      setSelectedMeetingOptionId(matched?.id ?? CAREGIVER_MEETING_OPTIONS[0].id);
      setPreferredChannel(
        pref.preferredChannel && pref.preferredChannel !== 'no_meeting_needed'
          ? pref.preferredChannel
          : matched?.defaultChannel ?? 'phone'
      );
    } else if (
      activeOutreach?.responseStatus === 'responded' &&
      pref &&
      !pref.requested
    ) {
      setSelectedMeetingOptionId('no_meeting');
      setPreferredChannel('no_meeting_needed');
    } else {
      setSelectedMeetingOptionId(CAREGIVER_MEETING_OPTIONS[0].id);
      setPreferredChannel(CAREGIVER_MEETING_OPTIONS[0].defaultChannel);
    }
    setLanguageOrAccessNote(pref?.languageOrAccessNote ?? '');
    setSelectedChoice(activeOutreach?.selectedChoiceCode ?? '7');
    setParentNoteDraft(activeOutreach?.parentNote ?? '');
  }, [activeStudent?.id, activeOutreach]);

  useEffect(() => {
    setReviewerName(
      workflow?.teacherApproval.reviewerName ||
        workflow?.studentPlanApproval?.reviewerName ||
        workflow?.parentReplyApproval?.reviewerName ||
        workflow?.confirmedMeeting?.confirmedBy ||
        ''
    );
    setApproverNameError(null);
  }, [activeStudent?.id]);

  const showNotice = (msg: string) => {
    setFeedbackNotice(msg);
    window.setTimeout(() => {
      setFeedbackNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  if (!activeStudent || !activeWarning || !workflow || !journey) {
    return (
      <div className="nova-card p-8 text-center text-sm text-[#526376]">
        No flagged students with sufficient history are available for the support workflow yet.
      </div>
    );
  }

  const resolvedStepId: GuidedStepId = (() => {
    if (focusedStepId) {
      const candidate = journey.steps.find((s) => s.id === focusedStepId);
      if (candidate?.unlocked) return candidate.id;
    }
    return journey.currentStepId;
  })();

  const activeStepMeta =
    journey.steps.find((s) => s.id === resolvedStepId) ?? journey.steps[0];
  const isMasked = privacyRole === 'general_staff';
  const approvalStatus = workflow.teacherApproval.status;
  const parentPref = activeOutreach?.meetingPreference;

  const studentTrends = activeStudent.attendanceObservations.map((att, idx) => {
    const assess = activeStudent.assessmentObservations[idx];
    const attPct =
      att.daysPresent !== null && att.schoolDaysOpen > 0
        ? Math.round((att.daysPresent / att.schoolDaysOpen) * 1000) / 10
        : null;
    return {
      period: att.period,
      avgAttendance: attPct,
      avgAcademic: assess?.score ?? null,
    };
  });

  const handleSelectStudentFromJourney = (
    studentId: string,
    keepOnStep1 = false
  ) => {
    onSelectStudentId(studentId);
    if (!keepOnStep1) {
      setFocusedStepId(null);
    }
  };

  const handleCancelAgentRun = () => {
    const activeController = abortControllerRef.current;
    if (activeController) {
      abortControllerRef.current = null;
      activeController.abort();
    }
    runningRef.current = false;
    setRunningAgent(null);
    setAgentError(null);
    setLastFailedAgent(null);
    showNotice(
      'AI request cancelled. You can run it again or continue with your own teacher notes.'
    );
  };

  const handleRunAgent = async (
    agentId: AgentId,
    mode?: 'draft_outreach' | 'handle_response'
  ) => {
    // Prevent duplicate concurrent requests from rapid repeated clicks
    if (runningRef.current) return;
    runningRef.current = true;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setAgentError(null);
    setLastFailedAgent(null);
    setFormError(null);
    const key = mode ? `${agentId}:${mode}` : agentId;
    setRunningAgent(key);

    try {
      if (agentId === 'teacher_support') {
        const res = await runServerAgent({
          agentId: 'teacher_support',
          student: activeStudent,
          warning: activeWarning,
          outreach: activeOutreach,
          teacherContextNote: activeTeacherCase?.contextualNote,
          signal: controller.signal,
        });
        if (!res.ok) {
          if (res.error.code === 'REQUEST_CANCELLED') return;
          setAgentError(res.error);
          setLastFailedAgent({ agentId });
          return;
        }
        const updated = applyTeacherSupportOutput(workflow, res.output);
        onUpdateWorkflow(activeStudent.id, updated);
        setDraftMessage(updated.teacherApproval.approvedDraftMessage);
        showNotice(
          'Teacher Support Agent generated briefing and outreach draft.'
        );
      } else if (agentId === 'student_support') {
        const res = await runServerAgent({
          agentId: 'student_support',
          student: activeStudent,
          warning: activeWarning,
          outreach: activeOutreach,
          signal: controller.signal,
        });
        if (!res.ok) {
          if (res.error.code === 'REQUEST_CANCELLED') return;
          setAgentError(res.error);
          setLastFailedAgent({ agentId });
          return;
        }
        const updated = applyStudentSupportOutput(workflow, res.output);
        onUpdateWorkflow(activeStudent.id, updated);
        showNotice(
          'Student Support Agent generated privacy-filtered check-in plan.'
        );
      } else {
        const chosenMode =
          mode ??
          (activeOutreach?.responseStatus === 'responded'
            ? 'handle_response'
            : 'draft_outreach');
        const res = await runServerAgent({
          agentId: 'parent_partnership',
          mode: chosenMode,
          student: activeStudent,
          warning: activeWarning,
          outreach: activeOutreach,
          teacherDraftOverride: draftMessage,
          signal: controller.signal,
        });
        if (!res.ok) {
          if (res.error.code === 'REQUEST_CANCELLED') return;
          setAgentError(res.error);
          setLastFailedAgent({ agentId, mode: chosenMode });
          return;
        }
        const updated = applyParentPartnershipOutput(
          workflow,
          res.output,
          chosenMode
        );
        onUpdateWorkflow(activeStudent.id, updated);
        if (chosenMode === 'draft_outreach' && res.output.outreachMessageDraft) {
          setDraftMessage(
            enforceCanonicalMeetingOptionsInDraft(res.output.outreachMessageDraft)
          );
        }
        showNotice(
          chosenMode === 'draft_outreach'
            ? 'Parent Partnership Agent drafted outreach for your review.'
            : 'Parent Partnership Agent synthesized caregiver context.'
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        runningRef.current = false;
        setRunningAgent(null);
      }
    }
  };

  const handleUseValidatedFallbackStudentPlan = () => {
    const fallbackPlan = buildValidatedFallbackStudentPlan({
      student: activeStudent,
      warning: activeWarning,
      outreach: activeOutreach,
      teacherCase: activeTeacherCase,
    });
    const updated = applyStudentSupportOutput(workflow, fallbackPlan);
    onUpdateWorkflow(activeStudent.id, updated);
    setAgentError(null);
    setLastFailedAgent(null);
    showNotice(
      'Created a validated Fallback Draft (Not AI-Generated) from existing recommendations. Enter your teacher name to approve.'
    );
  };

  const handleChangeReviewerName = (value: string) => {
    setReviewerName(value);
    if (value.trim().length > 0) {
      setApproverNameError(null);
    }
  };

  const handleReviewWarningEvidence = () => {
    const next = acknowledgeWarningEvidence(workflow);
    onUpdateWorkflow(activeStudent.id, next);
    setFocusedStepId('teacher_support');
  };

  const handleApproveOutreach = () => {
    setFormError(null);
    if (!reviewerName.trim()) {
      setApproverNameError(
        'Enter the approving teacher\'s name to approve caregiver outreach.'
      );
      return;
    }
    setApproverNameError(null);
    try {
      const next = approveTeacherOutreach(
        workflow,
        draftMessage,
        reviewerNote,
        undefined,
        reviewerName
      );
      onUpdateWorkflow(activeStudent.id, next);
      setDraftMessage(next.teacherApproval.approvedDraftMessage);
      showNotice(
        `Caregiver outreach approved by ${next.teacherApproval.reviewerName}. Simulated parent engagement is now unlocked.`
      );
      setFocusedStepId('caregiver_response');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to approve outreach.'
      );
    }
  };

  const handleDeferOutreach = () => {
    setFormError(null);
    const next = deferTeacherOutreach(
      workflow,
      reviewerNote,
      undefined,
      reviewerName
    );
    onUpdateWorkflow(activeStudent.id, next);
    showNotice('Parent outreach paused pending further teacher observation.');
  };

  const handleSelectMeetingOption = (optionId: string) => {
    setSelectedMeetingOptionId(optionId);
    if (optionId === 'no_meeting') {
      setPreferredChannel('no_meeting_needed');
      return;
    }
    const matched = getMeetingOptionById(optionId);
    if (matched) {
      setPreferredChannel(matched.defaultChannel);
    }
  };

  const handleInlineSimulatedParentReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitParentResponse) return;
    if (workflow.teacherApproval.status !== 'approved') {
      setFormError(
        'Teacher approval in Step 4 is required before submitting a simulated parent reply.'
      );
      return;
    }

    const chosenOption =
      selectedMeetingOptionId === 'no_meeting'
        ? undefined
        : getMeetingOptionById(selectedMeetingOptionId);

    const meetingPreference: MeetingPreference = chosenOption
      ? {
          ...buildMeetingPreferenceFromOption(chosenOption, languageOrAccessNote),
          preferredChannel:
            preferredChannel !== 'no_meeting_needed'
              ? preferredChannel
              : chosenOption.defaultChannel,
        }
      : {
          requested: false,
          preferredChannel: 'no_meeting_needed',
          preferredDays: '',
          preferredTimeWindow: '',
          languageOrAccessNote: '',
        };

    onSubmitParentResponse(
      activeStudent.id,
      selectedChoice,
      parentNoteDraft.trim(),
      meetingPreference
    );
    showNotice(
      chosenOption
        ? `Saved simulated reply with meeting option ${chosenOption.code} (${chosenOption.dayLabel}, ${chosenOption.timeWindow}).`
        : `Simulated caregiver reply saved for ${activeStudent.name}.`
    );
  };

  const handleApproveStudentPlan = () => {
    setFormError(null);
    if (!reviewerName.trim()) {
      setApproverNameError(
        'Enter the approving teacher\'s name to approve the Student Support Plan.'
      );
      return;
    }
    setApproverNameError(null);
    try {
      const next = approveStudentPlan(workflow, reviewerName, reviewerNote);
      onUpdateWorkflow(activeStudent.id, next);
      showNotice(
        `Student support plan approved by ${next.studentPlanApproval?.reviewerName}. Meeting scheduling is now unlocked.`
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to approve student plan.'
      );
    }
  };

  const handleRequestStudentPlanEdits = () => {
    setFormError(null);
    const next = requestStudentPlanEdits(workflow, reviewerName, reviewerNote);
    onUpdateWorkflow(activeStudent.id, next);
    showNotice('Student support plan draft marked as needing edits.');
  };

  const handleApproveParentReply = () => {
    setFormError(null);
    if (!reviewerName.trim()) {
      setApproverNameError(
        'Enter the approving teacher\'s name to approve the parent-response summary.'
      );
      return;
    }
    setApproverNameError(null);
    try {
      const next = approveParentReplySummary(
        workflow,
        reviewerName,
        reviewerNote
      );
      onUpdateWorkflow(activeStudent.id, next);
      showNotice('Parent-response summary and acknowledgment draft approved.');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to approve parent-response summary.'
      );
    }
  };

  const handleRequestParentReplyEdits = () => {
    setFormError(null);
    const next = requestParentReplyEdits(workflow, reviewerName, reviewerNote);
    onUpdateWorkflow(activeStudent.id, next);
    showNotice('Parent-response summary draft marked as needing edits.');
  };

  const handleScheduleMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setMeetingFormError(null);
    setApproverNameError(null);

    const trimmedTeacher = reviewerName.trim();
    if (!trimmedTeacher) {
      setApproverNameError(
        'Enter the confirming teacher\'s name before scheduling the meeting.'
      );
      setMeetingFormError('Confirming teacher name is required to schedule the meeting.');
      return;
    }
    if (!meetingDate.trim() || !meetingTime.trim()) {
      setMeetingFormError('Both a meeting date and meeting time are required.');
      return;
    }
    if (
      meetingChannel !== 'in_person' &&
      meetingChannel !== 'phone' &&
      meetingChannel !== 'video'
    ) {
      setMeetingFormError('Choose a valid meeting format (In-Person, Phone, or Video).');
      return;
    }

    const matchedPrefOpt = getMeetingOptionById(
      activeOutreach?.meetingPreference?.selectedOptionId
    );
    try {
      const next = confirmTeacherMeeting(
        workflow,
        {
          status: 'confirmed',
          channel: meetingChannel,
          scheduledDate: meetingDate,
          scheduledTime: meetingTime,
          agendaNote: meetingAgenda,
          confirmedBy: trimmedTeacher,
          selectedOptionId:
            activeOutreach?.meetingPreference?.selectedOptionId ||
            matchedPrefOpt?.id,
          selectedOptionLabel:
            activeOutreach?.meetingPreference?.selectedOptionLabel ||
            (matchedPrefOpt ? `${matchedPrefOpt.code}. ${matchedPrefOpt.label}` : undefined),
        },
        undefined,
        { requireConfirmedBy: true }
      );
      onUpdateWorkflow(activeStudent.id, next);
      showNotice(
        `Meeting Scheduled for ${activeStudent.name} on ${meetingDate} at ${meetingTime}.`
      );
      setFocusedStepId('meeting_scheduled_complete');
    } catch (err) {
      setMeetingFormError(
        err instanceof Error ? err.message : 'Unable to schedule meeting.'
      );
    }
  };

  const handleRestartDemoFlow = () => {
    onRestartDemo?.();
    setFocusedStepId('select_student');
    setShowAllStudents(false);
    setApproverNameError(null);
    setMeetingFormError(null);
    setAgentError(null);
    setLastFailedAgent(null);
    setReviewerName('');
    showNotice('Demo reset to starting state (Step 1: Select Student).');
  };

  const progressPct = Math.round(
    (journey.completedCount / journey.totalSteps) * 100
  );

  // Reusable draft approval sub-block for backward-compatible pre-populated pending drafts (e.g. AW-8)
  const renderPendingPreloadedDraftsReview = () => {
    const showPendingStudentPlan =
      resolvedStepId !== 'student_support_plan' &&
      Boolean(workflow.studentPlan) &&
      workflow.studentPlanApproval?.status !== 'approved';
    const showPendingParentReply =
      resolvedStepId !== 'caregiver_response' &&
      Boolean(workflow.parentPartnership?.empatheticAcknowledgment) &&
      workflow.parentReplyApproval?.status !== 'approved';
    if (!showPendingStudentPlan && !showPendingParentReply) return null;

    return (
      <section
        aria-label="Drafts Ready for Teacher Review"
        className="nova-card p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1F0] pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1D36]">
              Generated Agent Drafts Ready for Review
            </h3>
            <p className="mt-0.5 text-xs text-[#526376]">
              Reviewing teacher name applies to outreach, student plan, and parent-response approvals.
            </p>
          </div>
          <div className="w-full sm:w-64">
            <label
              htmlFor="early-drafts-reviewer-name"
              className="block text-xs font-semibold text-[#0B1D36]"
            >
              Approving Teacher Name (Required)
            </label>
            <input
              id="early-drafts-reviewer-name"
              type="text"
              required
              aria-invalid={Boolean(approverNameError)}
              value={reviewerName}
              onChange={(e) => handleChangeReviewerName(e.target.value)}
              placeholder="Enter approving teacher's name"
              className={`mt-1 h-9 w-full rounded-lg border bg-white px-3 text-xs text-[#0B1D36] ${
                approverNameError ? 'border-rose-400' : 'border-[#CBD5D4]'
              }`}
            />
            {approverNameError && (
              <p className="mt-1 text-[11px] font-medium text-rose-700">
                {approverNameError}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {showPendingStudentPlan && workflow.studentPlan && (
            <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#0B1D36]">
                  Student Support Plan Draft
                </span>
                <span className="font-semibold text-[#0F766E]">
                  {workflow.studentPlanApproval?.status === 'needs_edits'
                    ? 'Needs Edits'
                    : 'Pending Approval'}
                </span>
              </div>
              <p className="text-xs italic text-[#35505C]">
                &ldquo;{workflow.studentPlan.studentCheckInScript}&rdquo;
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApproveStudentPlan}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F766E] px-3 text-xs font-semibold text-white hover:bg-[#0B1D36]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approve Student Plan</span>
                </button>
                <button
                  type="button"
                  onClick={handleRequestStudentPlanEdits}
                  className="h-8 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#526376] hover:bg-white/70"
                >
                  Needs Edits
                </button>
              </div>
            </div>
          )}

          {showPendingParentReply && workflow.parentPartnership?.empatheticAcknowledgment && (
            <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#0B1D36]">
                  Parent-Response Summary Draft
                </span>
                <span className="font-semibold text-[#0F766E]">
                  {workflow.parentReplyApproval?.status === 'needs_edits'
                    ? 'Needs Edits'
                    : 'Pending Approval'}
                </span>
              </div>
              <p className="text-xs italic text-[#35505C]">
                &ldquo;{workflow.parentPartnership.empatheticAcknowledgment}&rdquo;
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApproveParentReply}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F766E] px-3 text-xs font-semibold text-white hover:bg-[#0B1D36]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approve Summary</span>
                </button>
                <button
                  type="button"
                  onClick={handleRequestParentReplyEdits}
                  className="h-8 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#526376] hover:bg-white/70"
                >
                  Needs Edits
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 nova-enter">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8E7] pb-6 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            Guided Intervention · 3 AI Agents · 1 Human-Approved Workflow
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1D36] sm:text-3xl">
            Agent Workflow
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#526376]">
            Follow one student case from early warning to Meeting Scheduled. Each stage unlocks only after real prerequisites and teacher approvals are completed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRestartDemo && (
            <button
              type="button"
              onClick={handleRestartDemoFlow}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Restart Demo</span>
            </button>
          )}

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
      </div>

      {/* Feedback / Error banners */}
      {feedbackNotice && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-[#0D9488]/25 bg-[#EAF7F4] px-4 py-3 text-xs font-semibold text-[#0F766E]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F766E]" />
          <span>{feedbackNotice}</span>
        </div>
      )}

      {agentError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-xs text-rose-900 space-y-2.5"
        >
          <div className="flex items-start gap-2 font-semibold">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <div>{agentError.error}</div>
              {agentError.hint && (
                <p className="mt-1 font-normal text-rose-800">{agentError.hint}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            {lastFailedAgent && (
              <button
                type="button"
                disabled={runningAgent !== null}
                onClick={() =>
                  void handleRunAgent(
                    lastFailedAgent.agentId,
                    lastFailedAgent.mode
                  )
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry AI Generation</span>
              </button>
            )}
            {lastFailedAgent?.agentId === 'student_support' && (
              <button
                type="button"
                onClick={handleUseValidatedFallbackStudentPlan}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-amber-700" />
                <span>Use Validated Fallback Draft (Not AI-Generated)</span>
              </button>
            )}
          </div>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>{formError}</span>
        </div>
      )}

      {/* Active Student Bar + 2 Featured Quick-Switch + Progress Stepper */}
      <section aria-label="Guided Case Journey Progress" className="nova-card p-5 space-y-5">
        <div className="flex flex-col justify-between gap-4 border-b border-[#EDF1F0] pb-4 md:flex-row md:items-center">
          <div className="flex items-center gap-3.5 min-w-0">
            <StudentAvatar name={activeStudent.name} size="md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B]">
                <span className="font-mono whitespace-nowrap">{activeStudent.id}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">{activeStudent.className}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">{activeStudent.primarySubject}</span>
                <span className="font-semibold text-[#0F766E] whitespace-nowrap">
                  {WORKFLOW_STAGE_LABELS[workflow.stage]}
                </span>
              </div>
              <h2 className="mt-0.5 truncate font-display text-lg font-extrabold text-[#0B1D36]">
                Active Case: {activeStudent.name}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {featuredStudents.map((fs) => {
              const isSelected = fs.id === activeStudent.id;
              return (
                <button
                  key={fs.id}
                  type="button"
                  onClick={() => handleSelectStudentFromJourney(fs.id)}
                  aria-pressed={isSelected}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'border-[#0B1D36] bg-[#0B1D36] text-white'
                      : 'border-[#E2E8E7] bg-[#F6F8F7] text-[#0B1D36] hover:bg-[#EAF7F4]'
                  }`}
                >
                  <span>{fs.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setFocusedStepId('select_student')}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#0F766E] hover:bg-[#EAF7F4] whitespace-nowrap"
            >
              <span>Switch / All ({eligibleStudents.length})</span>
            </button>
          </div>
        </div>

        {privacyRole === 'general_staff' && (
          <div
            role="note"
            className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950"
          >
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              Confidential caregiver details masked in General Staff view. Switch to Assigned Teacher View to inspect full caregiver notes.
            </span>
          </div>
        )}

        {/* Progress Summary */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0B1D36] tabular-nums">
              Step {activeStepMeta.stepNumber} of {journey.totalSteps}:{' '}
              {activeStepMeta.title}
            </span>
            <span className="text-[#526376] tabular-nums">
              {journey.completedCount} of {journey.totalSteps} steps completed ({progressPct}%)
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Case journey completion progress"
            className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8E7]"
          >
            <div
              className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* 8-Step Interactive Stepper */}
        <nav aria-label="8-Step Intervention Journey">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
            {journey.steps.map((step) => {
              const isCurrentView = step.id === resolvedStepId;
              const isLocked = !step.unlocked;
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => {
                      if (!isLocked) setFocusedStepId(step.id);
                    }}
                    title={isLocked ? step.lockReason ?? 'Locked' : step.title}
                    aria-current={isCurrentView ? 'step' : undefined}
                    className={`flex h-full w-full flex-col justify-between rounded-xl border p-2.5 text-left transition-colors ${
                      isCurrentView
                        ? 'border-[#0B1D36] bg-[#0B1D36] text-white'
                        : isLocked
                          ? 'cursor-not-allowed border-[#E2E8E7] bg-[#F6F8F7]/60 text-[#94A3B8]'
                          : step.completed
                            ? 'border-[#0D9488]/30 bg-[#EAF7F4] text-[#0B1D36] hover:border-[#0D9488]'
                            : 'border-[#CBD5D4] bg-white text-[#0B1D36] hover:bg-[#EAF7F4]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`font-mono text-[10px] font-semibold tabular-nums ${
                          isCurrentView
                            ? 'text-[#5EEAD4]'
                            : isLocked
                              ? 'text-[#94A3B8]'
                              : 'text-[#0F766E]'
                        }`}
                      >
                        0{step.stepNumber}
                      </span>
                      {isLocked ? (
                        <Lock
                          className="h-3 w-3 shrink-0 text-[#94A3B8]"
                          aria-label="Locked stage"
                        />
                      ) : step.completed ? (
                        <CheckCircle2
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isCurrentView ? 'text-[#5EEAD4]' : 'text-[#0F766E]'
                          }`}
                          aria-label="Completed stage"
                        />
                      ) : (
                        <Clock
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isCurrentView ? 'text-amber-300' : 'text-amber-600'
                          }`}
                          aria-label="Available stage"
                        />
                      )}
                    </div>
                    <span className="mt-1.5 text-[11px] font-semibold leading-tight">
                      {step.shortLabel}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </section>

      {/* Focused Stage Container */}
      <div key={resolvedStepId} className="nova-card p-6 space-y-6 nova-enter">
        {/* Universal Stage Orientation Header (Always tells user where they are, why it matters, what to review) */}
        <div className="flex flex-col justify-between gap-4 border-b border-[#EDF1F0] pb-5 lg:flex-row lg:items-start">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0F766E]">
              <span>
                Step {activeStepMeta.stepNumber} of {journey.totalSteps}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeStepMeta.completed
                  ? 'Completed (Open for review)'
                  : 'Action Needed'}
              </span>
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#0B1D36] sm:text-2xl">
              {activeStepMeta.title}
            </h2>
            <p className="text-sm text-[#35505C]">
              <span className="font-semibold text-[#0B1D36]">
                Why this matters:{' '}
              </span>
              {activeStepMeta.whyItMatters}
            </p>
            <p className="text-xs text-[#526376]">
              <span className="font-semibold text-[#0B1D36]">
                What to do:{' '}
              </span>
              {activeStepMeta.whatToReview}
            </p>
          </div>

          <div className="text-xs text-[#526376] rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] px-3.5 py-2.5 lg:max-w-xs shrink-0">
            <div className="font-semibold text-[#0B1D36]">What comes next</div>
            <p className="mt-0.5 leading-relaxed">
              {activeStepMeta.nextStageSummary}
            </p>
          </div>
        </div>

        {/* STEP 1: SELECT STUDENT */}
        {resolvedStepId === 'select_student' && (
          <div className="space-y-6">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B1D36]">
                Featured Demo Students (Choose 1 to Begin)
              </h3>
              <p className="mt-0.5 text-xs text-[#526376]">
                Two contrasting learner journeys are highlighted by default. Pick one below or open View all students for the complete class roster.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {featuredStudents.map((student, index) => {
                  const w = warningsByStudent[student.id];
                  const wf = ensureWorkflowState({
                    existing: agentWorkflows[student.id],
                    student,
                    warning: w,
                    outreach: parentOutreach[student.id],
                    teacherCase: teacherCases[student.id],
                  });
                  const isSelected = student.id === activeStudent.id;
                  const roleHint =
                    index === 0
                      ? 'Recommended starting demo: full approval-gated workflow from early warning to Meeting Scheduled.'
                      : 'Alternative mid-stage demo: still-passing student (69%) whose caregiver has already replied with a meeting preference.';

                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() =>
                        handleSelectStudentFromJourney(student.id, true)
                      }
                      aria-pressed={isSelected}
                      className={`flex flex-col justify-between rounded-xl border p-5 text-left transition-colors ${
                        isSelected
                          ? 'border-[#0B1D36] bg-[#EAF7F4]'
                          : 'border-[#E2E8E7] bg-white hover:border-[#0D9488]/50 hover:bg-[#F6F8F7]'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <StudentAvatar name={student.name} size="md" />
                            <div className="min-w-0">
                              <div className="text-xs font-mono text-[#64748B]">
                                {student.id} · {student.className}
                              </div>
                              <div className="truncate font-display text-lg font-bold text-[#0B1D36]">
                                {student.name}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 text-xs font-semibold ${
                              isSelected ? 'text-[#0F766E]' : 'text-[#526376]'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'Select'}
                          </span>
                        </div>

                        <p className="mt-3 text-xs font-semibold text-[#0B1D36]">
                          {w?.signalLabel}
                        </p>
                        <p className="mt-1 text-xs text-[#35505C]">{roleHint}</p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8E7] pt-3 text-xs text-[#526376]">
                        <span>Stage: {WORKFLOW_STAGE_LABELS[wf.stage]}</span>
                        <span className="font-mono text-[#0F766E]">
                          {student.primarySubject}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {remainingStudents.length > 0 && (
              <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4">
                <button
                  type="button"
                  aria-expanded={showAllStudents}
                  onClick={() => setShowAllStudents((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[#0B1D36]"
                >
                  <span>
                    View all students ({remainingStudents.length} additional learner cases)
                  </span>
                  {showAllStudents ? (
                    <ChevronUp className="h-4 w-4 text-[#526376]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#526376]" />
                  )}
                </button>

                {showAllStudents && (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {remainingStudents.map((student) => {
                      const w = warningsByStudent[student.id];
                      const isSelected = student.id === activeStudent.id;
                      return (
                        <button
                          key={student.id}
                          type="button"
                          onClick={() =>
                            handleSelectStudentFromJourney(student.id, true)
                          }
                          className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                            isSelected
                              ? 'border-[#0B1D36] bg-[#0B1D36] text-white'
                              : 'border-[#E2E8E7] bg-white text-[#0B1D36] hover:bg-[#EAF7F4]'
                          }`}
                        >
                          <StudentAvatar name={student.name} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold">
                              {student.name}
                            </div>
                            <div
                              className={`truncate text-[11px] ${
                                isSelected ? 'text-slate-300' : 'text-[#64748B]'
                              }`}
                            >
                              {student.className} · {w?.signalLabel}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
              <div className="text-xs text-[#526376]">
                Selected learner:{' '}
                <span className="font-semibold text-[#0B1D36]">
                  {activeStudent.name} ({activeStudent.className})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFocusedStepId('warning_evidence')}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
              >
                <span>Review Warning Evidence</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: UNDERSTAND EARLY-WARNING EVIDENCE */}
        {resolvedStepId === 'warning_evidence' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-6">
                <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-2">
                  <div className="text-xs font-semibold text-[#0F766E]">
                    Signal Classification
                  </div>
                  <div className="font-display text-lg font-bold text-[#0B1D36]">
                    {activeWarning.signalLabel}
                  </div>
                  <p className="text-xs text-[#35505C]">
                    {activeWarning.priorityLabel} · {activeWarning.directionOfChange}
                    {activeWarning.isPassing &&
                    activeWarning.academicAnalysis.isChanged
                      ? ` · Still passing at ${activeWarning.currentScore}%`
                      : ''}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                    <div className="text-xs font-semibold text-[#64748B]">
                      Historical Baseline
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#0B1D36] tabular-nums">
                      {activeWarning.historicalPatternSummary}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E2E8E7] bg-white p-4">
                    <div className="text-xs font-semibold text-[#64748B]">
                      Recent Window
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#0B1D36] tabular-nums">
                      {activeWarning.recentMeasurementSummary}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 font-mono text-xs text-[#0B1D36] tabular-nums">
                  <div>{activeWarning.attendanceEvidence}</div>
                  <div>{activeWarning.academicEvidence}</div>
                </div>

                <details className="rounded-xl border border-[#E2E8E7] bg-white px-4 py-3 text-xs text-[#35505C]">
                  <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#0B1D36]">
                    <span>
                      Data sufficiency, holiday adjustments &amp; statistical notes
                    </span>
                    <ChevronDown className="h-4 w-4 text-[#526376]" />
                  </summary>
                  <div className="mt-3 space-y-2 border-t border-[#EDF1F0] pt-3">
                    <p>
                      <span className="font-semibold text-[#0B1D36]">
                        Sufficiency:{' '}
                      </span>
                      {activeWarning.dataSufficiencyLabel}
                    </p>
                    <p>
                      <span className="font-semibold text-[#0B1D36]">
                        Detection reason:{' '}
                      </span>
                      {activeWarning.detectionReason}
                    </p>
                    {activeWarning.technicalSummary.map((line, i) => (
                      <p key={i} className="font-mono text-[11px] text-[#526376]">
                        {line}
                      </p>
                    ))}
                  </div>
                </details>
              </div>

              <div className="rounded-xl border border-[#E2E8E7] bg-white p-4 lg:col-span-6">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B1D36]">
                      Personal Attendance &amp; {activeStudent.primarySubject}{' '}
                      Trajectory
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      {activeWarning.observationPeriod}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectStudent(activeStudent.id)}
                    className="text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    Open full modal
                  </button>
                </div>
                <TrendChart data={studentTrends} mode="combined" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
              <button
                type="button"
                onClick={() => setFocusedStepId('select_student')}
                className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7]"
              >
                Back to Select Student
              </button>
              <button
                type="button"
                onClick={handleReviewWarningEvidence}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
              >
                <span>Continue to Teacher Support</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: CONSOLIDATED TEACHER SUPPORT WORKSPACE */}
        {resolvedStepId === 'teacher_support' && (
          <TeacherSupportWorkspaceSection
            student={activeStudent}
            warning={activeWarning}
            workflow={workflow}
            outreach={activeOutreach}
            teacherCase={activeTeacherCase}
            privacyRole={privacyRole}
            draftMessage={draftMessage}
            onChangeDraftMessage={setDraftMessage}
            reviewerName={reviewerName}
            onChangeReviewerName={handleChangeReviewerName}
            runningAgent={runningAgent}
            onRunAgent={handleRunAgent}
            onSaveTeacherCase={onSaveTeacherCase}
            onInspectStudent={onInspectStudent}
            onProceedToApproval={() => setFocusedStepId('approve_outreach')}
            onCancelAgentRun={handleCancelAgentRun}
            agentError={agentError}
            isTeacherSupportError={lastFailedAgent?.agentId === 'teacher_support'}
          />
        )}

        {/* STEP 4: APPROVE CAREGIVER OUTREACH */}
        {resolvedStepId === 'approve_outreach' && (
          <section
            aria-label="Teacher Approval Gate for Parent Engagement"
            className="space-y-5"
          >
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <span className="font-semibold">Human Approval Gate: </span>
                No simulated message is released to the caregiver channel until you review the wording and click Approve Caregiver Outreach. Zero real SMS or calls are sent.
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] px-4 py-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#0B1D36]">
                <UserCheck className="h-4 w-4 text-[#0F766E]" />
                <span>Recipient: {activeStudent.guardianName} (Caregiver of {activeStudent.name})</span>
              </div>
              <span
                className={`font-semibold ${
                  approvalStatus === 'approved'
                    ? 'text-[#0F766E]'
                    : approvalStatus === 'deferred'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                }`}
              >
                {approvalStatus === 'approved'
                  ? `Approved (${workflow.teacherApproval.approvedAt ?? 'saved'}${workflow.teacherApproval.reviewerName ? ` · ${workflow.teacherApproval.reviewerName}` : ''})`
                  : approvalStatus === 'deferred'
                    ? 'Paused / Deferred'
                    : 'Pending Teacher Approval'}
              </span>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="workflow-outreach-draft"
                  className="block text-xs font-semibold text-[#0B1D36]"
                >
                  Simulated Outreach Message Draft (Editable before approval)
                </label>
                <button
                  type="button"
                  disabled={runningAgent !== null}
                  onClick={() =>
                    void handleRunAgent('parent_partnership', 'draft_outreach')
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline disabled:opacity-50"
                >
                  {runningAgent === 'parent_partnership:draft_outreach' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>Refine Outreach Draft with Parent Partnership Agent</span>
                </button>
              </div>
              <textarea
                id="workflow-outreach-draft"
                rows={4}
                value={draftMessage}
                onChange={(e) => setDraftMessage(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#CBD5D4] bg-white p-3.5 text-sm text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="workflow-reviewer-name"
                  className="block text-xs font-semibold text-[#0B1D36]"
                >
                  Approving Teacher Name (Required)
                </label>
                <input
                  id="workflow-reviewer-name"
                  type="text"
                  required
                  aria-invalid={Boolean(approverNameError)}
                  value={reviewerName}
                  onChange={(e) => handleChangeReviewerName(e.target.value)}
                  placeholder="Enter approving teacher's name (e.g., Ms. Adeyemi)"
                  className={`mt-1.5 h-10 w-full rounded-lg border bg-white px-3 text-xs text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 ${
                    approverNameError ? 'border-rose-400' : 'border-[#CBD5D4]'
                  }`}
                />
                {approverNameError ? (
                  <p
                    role="alert"
                    className="mt-1 text-[11px] font-semibold text-rose-700"
                  >
                    {approverNameError}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    Mandatory for accountability. Stored on the approval record and timestamped audit trail.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="workflow-reviewer-note"
                  className="block text-xs font-semibold text-[#0B1D36]"
                >
                  Teacher Approval Note (Optional internal record)
                </label>
                <input
                  id="workflow-reviewer-note"
                  type="text"
                  value={reviewerNote}
                  onChange={(e) => setReviewerNote(e.target.value)}
                  placeholder="e.g., Confirmed homeroom register before outreach."
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleApproveOutreach}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
                >
                  <Check className="h-4 w-4" />
                  <span>
                    {approvalStatus === 'approved'
                      ? 'Update Approved Message'
                      : 'Approve Caregiver Outreach'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleDeferOutreach}
                  className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#526376] hover:bg-[#F6F8F7] whitespace-nowrap"
                >
                  Pause / Defer
                </button>
              </div>

              {approvalStatus === 'approved' && (
                <button
                  type="button"
                  onClick={() => setFocusedStepId('caregiver_response')}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white hover:bg-[#142C4E] whitespace-nowrap"
                >
                  <span>Review Caregiver Response</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* STEP 5: REVIEW CAREGIVER RESPONSE */}
        {resolvedStepId === 'caregiver_response' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[#0D9488]/20 bg-[#EAF7F4]/60 p-4 text-xs text-[#35505C]">
              <div className="font-semibold text-[#0F766E]">
                Teacher-Approved Simulated Outreach (
                {workflow.teacherApproval.approvedAt ?? 'Approved'}
                {workflow.teacherApproval.reviewerName
                  ? ` · ${workflow.teacherApproval.reviewerName}`
                  : ''}
                )
              </div>
              <p className="mt-2 whitespace-pre-line rounded-lg border border-[#0D9488]/15 bg-white p-3 text-sm text-[#0B1D36]">
                {enforceCanonicalMeetingOptionsInDraft(draftMessage)}
              </p>
              <p className="mt-2 text-[11px] text-[#35505C]">
                The numbered options 1–7 in the message above match the exact meeting-time choices below. Concern context is recorded in a separate field.
              </p>
            </div>

            {activeOutreach?.responseStatus === 'responded' ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Recorded Caregiver Reply */}
                <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5 space-y-3 lg:col-span-6">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#0B1D36]">
                      Recorded Caregiver Reply (Simulated)
                    </h3>
                    <span className="font-mono text-xs text-[#526376]">
                      {activeOutreach.respondedDate}
                    </span>
                  </div>

                  {isMasked ? (
                    <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs italic text-amber-900">
                      <Lock className="h-4 w-4 shrink-0" />
                      <span>
                        Sensitive caregiver reason and meeting notes masked in General Staff view.
                      </span>
                    </p>
                  ) : (
                    <div className="space-y-3 text-xs text-[#35505C]">
                      <div className="rounded-lg border border-[#0D9488]/20 bg-white p-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0F766E]">
                          Selected Meeting Preference
                        </div>
                        {parentPref?.requested ? (
                          <p className="mt-1 font-semibold text-[#0B1D36]">
                            {parentPref.selectedOptionLabel ||
                              `${MEETING_CHANNEL_LABELS[parentPref.preferredChannel]} · ${parentPref.preferredDays || 'Flexible days'} · ${parentPref.preferredTimeWindow || 'Flexible time'}`}
                          </p>
                        ) : (
                          <p className="mt-1 text-[#526376]">
                            No meeting time selected yet.
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg border border-[#E2E8E7] bg-white p-3 space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                          Concern Context (Separate &amp; Confidential)
                        </div>
                        <p className="font-semibold text-[#0B1D36]">
                          {activeOutreach.selectedReasonLabel || 'Not specified'}
                        </p>
                        {activeOutreach.parentNote && (
                          <p className="text-sm text-[#35505C]">
                            &ldquo;{activeOutreach.parentNote}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {onSubmitParentResponse && (
                    <details className="border-t border-[#E2E8E7] pt-3 text-xs">
                      <summary className="cursor-pointer font-semibold text-[#0F766E]">
                        Update meeting selection or caregiver reply
                      </summary>
                      <form
                        onSubmit={handleInlineSimulatedParentReply}
                        className="mt-3 space-y-3"
                      >
                        <div>
                          <label
                            htmlFor="update-meeting-option"
                            className="block font-semibold text-[#0B1D36]"
                          >
                            Preferred Meeting Time (1–7)
                          </label>
                          <select
                            id="update-meeting-option"
                            value={selectedMeetingOptionId}
                            onChange={(e) =>
                              handleSelectMeetingOption(e.target.value)
                            }
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-2.5 text-xs text-[#0B1D36]"
                          >
                            {CAREGIVER_MEETING_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.code}. {opt.label}
                              </option>
                            ))}
                            <option value="no_meeting">
                              No meeting requested right now
                            </option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="update-concern-reason"
                            className="block font-semibold text-[#0B1D36]"
                          >
                            Concern Context (Optional, Separate)
                          </label>
                          <select
                            id="update-concern-reason"
                            aria-label="Simulated caregiver concern reason"
                            value={selectedChoice}
                            onChange={(e) =>
                              setSelectedChoice(e.target.value as ParentReasonCode)
                            }
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-2.5 text-xs text-[#0B1D36]"
                          >
                            {PARENT_REASON_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={parentNoteDraft}
                          onChange={(e) => setParentNoteDraft(e.target.value)}
                          placeholder="Optional caregiver note..."
                          className="w-full rounded-lg border border-[#CBD5D4] bg-white p-2 text-xs text-[#0B1D36]"
                        />
                        <button
                          type="submit"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0F766E] bg-white px-3 text-xs font-semibold text-[#0F766E] hover:bg-[#EAF7F4]"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Save Updated Reply</span>
                        </button>
                      </form>
                    </details>
                  )}
                </div>

                {/* Parent Partnership Agent Reply Synthesis */}
                <section
                  aria-label="Parent Partnership Agent"
                  className="rounded-xl border border-[#E2E8E7] bg-white p-5 space-y-4 lg:col-span-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#0B1D36]">
                        {AGENT_METADATA.parent_partnership.name}
                      </h3>
                      <p className="text-xs text-[#526376]">
                        Synthesizes caregiver context and drafts a warm simulated reply acknowledgment.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={runningAgent !== null}
                      onClick={() =>
                        void handleRunAgent(
                          'parent_partnership',
                          'handle_response'
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1D36] px-3.5 text-xs font-semibold text-white hover:bg-[#142C4E] disabled:opacity-60 whitespace-nowrap"
                    >
                      {runningAgent ===
                      'parent_partnership:handle_response' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#5EEAD4]" />
                      )}
                      <span>Synthesize Parent Reply</span>
                    </button>
                  </div>

                  {workflow.parentPartnership?.empatheticAcknowledgment ? (
                    <div className="space-y-3 border-t border-[#EDF1F0] pt-3 text-xs">
                      <div>
                        <div className="font-semibold text-[#0B1D36]">
                          Simulated Acknowledgment Draft
                        </div>
                        <p className="mt-1 italic text-sm text-[#35505C]">
                          &ldquo;
                          {workflow.parentPartnership.empatheticAcknowledgment}
                          &rdquo;
                        </p>
                      </div>
                      {workflow.parentPartnership.contextSynthesis && (
                        <div>
                          <div className="font-semibold text-[#0B1D36]">
                            Caregiver Context Synthesis
                          </div>
                          {isMasked ? (
                            <p className="mt-1 flex items-center gap-1.5 italic text-[#64748B]">
                              <Lock className="h-3.5 w-3.5 shrink-0" />
                              <span>Masked in General Staff view.</span>
                            </p>
                          ) : (
                            <p className="mt-1 text-[#35505C]">
                              {workflow.parentPartnership.contextSynthesis}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F0] pt-3">
                        <span className="font-semibold text-[#0F766E]">
                          Summary Review:{' '}
                          {workflow.parentReplyApproval?.status === 'approved'
                            ? 'Approved'
                            : workflow.parentReplyApproval?.status ===
                                'needs_edits'
                              ? 'Needs Edits'
                              : 'Pending Approval'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleApproveParentReply}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F766E] px-3 text-xs font-semibold text-white hover:bg-[#0B1D36]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Approve Summary</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRequestParentReplyEdits}
                            className="h-8 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#526376] hover:bg-[#F6F8F7]"
                          >
                            Needs Edits
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-[#CBD5D4] bg-[#F6F8F7] p-4 text-xs text-[#526376]">
                      Optional: click <span className="font-semibold text-[#0B1D36]">Synthesize Parent Reply</span> to draft a respectful acknowledgment and suggested meeting agenda, or proceed directly to Step 6.
                    </p>
                  )}
                </section>
              </div>
            ) : onSubmitParentResponse ? (
              <form
                onSubmit={handleInlineSimulatedParentReply}
                className="space-y-5 rounded-xl border border-[#E2E8E7] bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0B1D36]">
                      Simulate Caregiver Response
                    </h3>
                    <p className="text-xs text-[#526376]">
                      Select the caregiver&apos;s preferred meeting time (1–7) matching the outreach message above, plus any separate concern context.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenParentDemo(activeStudent.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Open Standalone Parent Simulator</span>
                  </button>
                </div>

                {/* Meeting Option Selection (1–7 canonical source of truth) */}
                <fieldset className="space-y-2.5">
                  <legend className="text-xs font-bold text-[#0B1D36]">
                    1. Choose Preferred Meeting Time (1–7)
                  </legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {CAREGIVER_MEETING_OPTIONS.map((option) => {
                      const checked = selectedMeetingOptionId === option.id;
                      return (
                        <label
                          key={option.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                            checked
                              ? 'border-[#0F766E] bg-[#EAF7F4] font-semibold text-[#0B1D36]'
                              : 'border-[#E2E8E7] bg-white text-[#35505C] hover:bg-[#F6F8F7]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="guided-meeting-option"
                            value={option.id}
                            checked={checked}
                            onChange={() => handleSelectMeetingOption(option.id)}
                            className="h-4 w-4 accent-[#0F766E]"
                          />
                          <span className="font-mono text-[#0F766E]">
                            {option.code}.
                          </span>
                          <span>{option.label}</span>
                        </label>
                      );
                    })}
                    <label
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                        selectedMeetingOptionId === 'no_meeting'
                          ? 'border-[#0B1D36] bg-[#F6F8F7] font-semibold text-[#0B1D36]'
                          : 'border-[#E2E8E7] bg-white text-[#526376] hover:bg-[#F6F8F7]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="guided-meeting-option"
                        value="no_meeting"
                        checked={selectedMeetingOptionId === 'no_meeting'}
                        onChange={() => handleSelectMeetingOption('no_meeting')}
                        className="h-4 w-4 accent-[#0B1D36]"
                      />
                      <span>No meeting requested right now</span>
                    </label>
                  </div>
                  {selectedMeetingOptionId !== 'no_meeting' && (
                    <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="guided-meeting-channel"
                          className="block text-[11px] font-semibold text-[#0B1D36]"
                        >
                          Preferred Meeting Format
                        </label>
                        <select
                          id="guided-meeting-channel"
                          aria-label="Preferred meeting channel"
                          value={preferredChannel}
                          onChange={(e) =>
                            setPreferredChannel(e.target.value as MeetingChannel)
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-2.5 text-xs text-[#0B1D36]"
                        >
                          <option value="phone">Phone Call</option>
                          <option value="in_person">In-Person at School</option>
                          <option value="video">Video Call</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="guided-meeting-access"
                          className="block text-[11px] font-semibold text-[#0B1D36]"
                        >
                          Language / Accessibility Note (Optional)
                        </label>
                        <input
                          id="guided-meeting-access"
                          type="text"
                          value={languageOrAccessNote}
                          onChange={(e) =>
                            setLanguageOrAccessNote(e.target.value)
                          }
                          placeholder="e.g., Translator preferred"
                          className="mt-1 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-2.5 text-xs text-[#0B1D36]"
                        />
                      </div>
                    </div>
                  )}
                </fieldset>

                {/* Separate Caregiver Concern Context (Optional, Confidential) */}
                <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-3">
                  <div>
                    <label
                      htmlFor="guided-concern-reason"
                      className="block text-xs font-bold text-[#0B1D36]"
                    >
                      2. Reason for Concern / Context (Optional, Confidential)
                    </label>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      Separate from meeting-time selection. Sensitive details are withheld before generating the Student Support Plan.
                    </p>
                    <select
                      id="guided-concern-reason"
                      value={selectedChoice}
                      onChange={(e) =>
                        setSelectedChoice(e.target.value as ParentReasonCode)
                      }
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-2.5 text-xs text-[#0B1D36]"
                    >
                      {PARENT_REASON_OPTIONS.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="guided-parent-note"
                      className="block text-xs font-semibold text-[#0B1D36]"
                    >
                      Optional Caregiver Note (Simulated)
                    </label>
                    <textarea
                      id="guided-parent-note"
                      rows={2}
                      value={parentNoteDraft}
                      onChange={(e) => setParentNoteDraft(e.target.value)}
                      placeholder="e.g., He works hard at home but needs extra practice on fraction word problems."
                      className="mt-1.5 w-full rounded-lg border border-[#CBD5D4] bg-white p-2.5 text-xs text-[#0B1D36]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
                >
                  <Send className="h-4 w-4" />
                  <span>Submit Simulated Parent Response</span>
                </button>
              </form>
            ) : (
              <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5 text-xs text-[#526376]">
                <p>Open the Parent Simulator to submit a simulated caregiver reply.</p>
                <button
                  type="button"
                  onClick={() => onOpenParentDemo(activeStudent.id)}
                  className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white"
                >
                  <span>Open Parent Simulator</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
              <button
                type="button"
                onClick={() => setFocusedStepId('approve_outreach')}
                className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7]"
              >
                Back to Outreach Approval
              </button>
              {activeOutreach?.responseStatus === 'responded' && (
                <button
                  type="button"
                  onClick={() => setFocusedStepId('student_support_plan')}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
                >
                  <span>Continue to Approve Support Plan</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 6: APPROVE STUDENT SUPPORT PLAN */}
        {resolvedStepId === 'student_support_plan' && (
          <section aria-label="Student Support Agent" className="space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-[#0D9488]/25 bg-[#EAF7F4] px-4 py-3 text-xs text-[#0B1D36]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
              <div>
                <span className="font-semibold text-[#0F766E]">
                  Privacy-Filtered Safeguard Active:{' '}
                </span>
                <span>
                  {sanitizeCaregiverContextForStudentAgent(activeOutreach) ??
                    'Sensitive family disclosures are withheld automatically before generating student-facing check-in plans.'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-[#0F766E]" />
                <div>
                  <h3 className="font-display text-base font-bold text-[#0B1D36]">
                    {AGENT_METADATA.student_support.name}
                  </h3>
                  <p className="text-xs text-[#526376]">
                    {AGENT_METADATA.student_support.role}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={runningAgent !== null}
                onClick={() => void handleRunAgent('student_support')}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white hover:bg-[#142C4E] disabled:opacity-60 whitespace-nowrap"
              >
                {runningAgent === 'student_support' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#5EEAD4]" />
                )}
                <span>
                  {workflow.studentPlan
                    ? 'Refresh Student Plan'
                    : 'Generate Student Support Plan'}
                </span>
              </button>
            </div>

            {runningAgent === 'student_support' && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border border-[#0D9488]/30 bg-[#EAF7F4] p-4 space-y-3 text-xs text-[#0B1D36]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 font-semibold text-[#0F766E]">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0F766E]" />
                      <span>Generating privacy-filtered Student Support Plan…</span>
                    </div>
                    <p className="text-[#35505C]">
                      Calling the server-side Student Support Agent while keeping confidential caregiver details withheld. No percentage is shown until the response arrives.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelAgentRun}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7] whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Cancel Request</span>
                  </button>
                </div>
                <div
                  className="nova-indeterminate-track h-1.5 w-full"
                  aria-hidden="true"
                >
                  <div className="nova-indeterminate-bar" />
                </div>
              </div>
            )}

            {workflow.studentPlan ? (
              <div className="space-y-4 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      workflow.studentPlan.isFallbackDraft
                        ? 'text-amber-800'
                        : 'text-[#0F766E]'
                    }`}
                  >
                    {workflow.studentPlan.isFallbackDraft ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                        <span>
                          Fallback Draft (Not AI-Generated) — built from validated recommendations
                        </span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>AI-Generated Draft ({workflow.studentPlan.model})</span>
                      </>
                    )}
                  </span>
                  <span className="text-[#526376]">
                    Privacy-filtered
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-[#E2E8E7] bg-white p-4 space-y-2">
                    <div className="text-xs font-semibold text-[#0F766E]">
                      1:1 Check-In Script
                    </div>
                    <p className="text-sm italic leading-relaxed text-[#0B1D36]">
                      &ldquo;{workflow.studentPlan.studentCheckInScript}&rdquo;
                    </p>
                    <p className="text-xs text-[#526376]">
                      <span className="font-semibold text-[#0B1D36]">
                        Student-friendly note:{' '}
                      </span>
                      {workflow.studentPlan.studentFriendlyNote}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E2E8E7] bg-white p-4 space-y-3 text-xs">
                    <div>
                      <div className="font-semibold text-[#0B1D36]">
                        Strengths to Affirm
                      </div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[#35505C]">
                        {workflow.studentPlan.strengthsToAffirm.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-[#0B1D36]">
                        Learning Supports
                      </div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[#35505C]">
                        {workflow.studentPlan.learningSupports.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg bg-[#EAF7F4] p-2.5 text-[#0B1D36]">
                      <span className="font-semibold text-[#0F766E]">
                        2-Week Goal:{' '}
                      </span>
                      <span>{workflow.studentPlan.twoWeekGoal}</span>
                    </div>
                  </div>
                </div>

                {/* Plan Approval Controls */}
                <div className="flex flex-col justify-between gap-4 border-t border-[#E2E8E7] pt-4 sm:flex-row sm:items-end">
                  <div className="space-y-1.5 sm:w-80">
                    <label
                      htmlFor="plan-reviewer-name"
                      className="block text-xs font-semibold text-[#0B1D36]"
                    >
                      Approving Teacher Name (Required)
                    </label>
                    <input
                      id="plan-reviewer-name"
                      type="text"
                      required
                      aria-invalid={Boolean(approverNameError)}
                      value={reviewerName}
                      onChange={(e) => handleChangeReviewerName(e.target.value)}
                      placeholder="Enter approving teacher's name (e.g., Ms. Adeyemi)"
                      className={`h-9 w-full rounded-lg border bg-white px-3 text-xs text-[#0B1D36] ${
                        approverNameError ? 'border-rose-400' : 'border-[#CBD5D4]'
                      }`}
                    />
                    {approverNameError && (
                      <p
                        role="alert"
                        className="text-[11px] font-semibold text-rose-700"
                      >
                        {approverNameError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-semibold text-[#0F766E]">
                      {workflow.studentPlanApproval?.status === 'approved'
                        ? `Approved${workflow.studentPlanApproval.reviewerName ? ` by ${workflow.studentPlanApproval.reviewerName}` : ''}${workflow.studentPlanApproval.approvedAt ? ` (${workflow.studentPlanApproval.approvedAt})` : ''}`
                        : workflow.studentPlanApproval?.status === 'needs_edits'
                          ? 'Needs Edits'
                          : 'Pending Approval'}
                    </span>
                    <button
                      type="button"
                      onClick={handleApproveStudentPlan}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
                    >
                      <Check className="h-4 w-4" />
                      <span>Approve Student Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRequestStudentPlanEdits}
                      className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-3.5 text-xs font-semibold text-[#526376] hover:bg-white/70 whitespace-nowrap"
                    >
                      Needs Edits
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#CBD5D4] bg-[#F6F8F7] p-6 text-center text-xs text-[#526376] space-y-2">
                <p>
                  Click <span className="font-semibold text-[#0B1D36]">Generate Student Support Plan</span> above to create a shame-free 1:1 check-in script and 2-week classroom goal for teacher approval.
                </p>
                {runningAgent !== 'student_support' && (
                  <p className="text-[11px] text-[#64748B]">
                    If the AI service returns an error, you can retry or explicitly create a clearly labeled non-AI fallback draft.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
              <button
                type="button"
                onClick={() => setFocusedStepId('caregiver_response')}
                className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7]"
              >
                Back to Caregiver Response
              </button>
              {workflow.studentPlanApproval?.status === 'approved' && (
                <button
                  type="button"
                  onClick={() => setFocusedStepId('schedule_meeting')}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
                >
                  <span>Continue to Schedule Meeting</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* STEP 7: CAREGIVER SCHEDULES MEETING */}
        {resolvedStepId === 'schedule_meeting' && (
          <form onSubmit={handleScheduleMeeting} className="space-y-6">
            <div className="rounded-xl border border-[#0D9488]/20 bg-[#EAF7F4]/70 p-4 text-xs space-y-1.5">
              <div className="font-semibold text-[#0F766E]">
                Caregiver&apos;s Selected Meeting Preference
              </div>
              {isMasked ? (
                <p className="flex items-center gap-1.5 italic text-[#526376]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Sensitive caregiver reason and meeting notes masked in General Staff view.
                  </span>
                </p>
              ) : parentPref?.requested ? (
                <div className="space-y-0.5 text-[#0B1D36]">
                  <p className="font-semibold">
                    {parentPref.selectedOptionLabel ||
                      `${MEETING_CHANNEL_LABELS[parentPref.preferredChannel]} · ${parentPref.preferredDays || 'Flexible days'} · ${parentPref.preferredTimeWindow || 'Flexible time'}`}
                  </p>
                  {parentPref.languageOrAccessNote && (
                    <p className="text-[#35505C]">
                      Access / language note: {parentPref.languageOrAccessNote}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[#526376]">
                  No specific time slot pre-selected by caregiver. Choose a date, time, and format below to schedule the meeting.
                </p>
              )}
            </div>

            {meetingFormError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
                <span>{meetingFormError}</span>
              </div>
            )}

            <section
              aria-label="Schedule Meeting Form"
              className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5 space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-[#E2E8E7] pb-3">
                <Calendar className="h-4 w-4 text-[#0F766E]" />
                <h3 className="font-display text-base font-bold text-[#0B1D36]">
                  Confirm Scheduled Meeting Details
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="meeting-channel"
                    className="block text-xs font-semibold text-[#0B1D36]"
                  >
                    Meeting Format (Required)
                  </label>
                  <select
                    id="meeting-channel"
                    value={meetingChannel}
                    onChange={(e) =>
                      setMeetingChannel(e.target.value as MeetingChannel)
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36]"
                  >
                    <option value="in_person">In-Person at School</option>
                    <option value="phone">Phone Call</option>
                    <option value="video">Video Call</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="meeting-confirmer-name"
                    className="block text-xs font-semibold text-[#0B1D36]"
                  >
                    Confirming Teacher Name (Required)
                  </label>
                  <input
                    id="meeting-confirmer-name"
                    type="text"
                    required
                    aria-invalid={Boolean(approverNameError)}
                    value={reviewerName}
                    onChange={(e) => handleChangeReviewerName(e.target.value)}
                    placeholder="Enter confirming teacher's name (e.g., Ms. Adeyemi)"
                    className={`mt-1 h-10 w-full rounded-lg border bg-white px-3 text-xs text-[#0B1D36] ${
                      approverNameError ? 'border-rose-400' : 'border-[#CBD5D4]'
                    }`}
                  />
                  {approverNameError && (
                    <p
                      role="alert"
                      className="mt-1 text-[11px] font-semibold text-rose-700"
                    >
                      {approverNameError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="meeting-date"
                    className="block text-xs font-semibold text-[#0B1D36]"
                  >
                    Meeting Date (Required)
                  </label>
                  <input
                    id="meeting-date"
                    type="date"
                    required
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="meeting-time"
                    className="block text-xs font-semibold text-[#0B1D36]"
                  >
                    Meeting Time (Required)
                  </label>
                  <input
                    id="meeting-time"
                    type="time"
                    required
                    value={meetingTime}
                    onChange={(e) => setMeetingTime(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="meeting-agenda"
                    className="block text-xs font-semibold text-[#0B1D36]"
                  >
                    Short Agenda Note (Optional)
                  </label>
                  <input
                    id="meeting-agenda"
                    type="text"
                    value={meetingAgenda}
                    onChange={(e) => setMeetingAgenda(e.target.value)}
                    placeholder="e.g., Walk through the approved 2-week support plan together."
                    className="mt-1 h-10 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36]"
                  />
                </div>
              </div>

              {isValidScheduledMeeting(workflow.confirmedMeeting) && (
                <p className="text-xs font-semibold text-[#0F766E]">
                  Saved: {MEETING_CHANNEL_LABELS[workflow.confirmedMeeting.channel]} on{' '}
                  {workflow.confirmedMeeting.scheduledDate} at{' '}
                  {workflow.confirmedMeeting.scheduledTime}
                  {workflow.confirmedMeeting.confirmedBy
                    ? ` (confirmed by ${workflow.confirmedMeeting.confirmedBy})`
                    : ''}
                  .
                </p>
              )}
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
              <button
                type="button"
                onClick={() => setFocusedStepId('student_support_plan')}
                className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7]"
              >
                Back to Support Plan
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
                >
                  <Calendar className="h-4 w-4" />
                  <span>
                    {isValidScheduledMeeting(workflow.confirmedMeeting)
                      ? 'Update Scheduled Meeting'
                      : 'Confirm Scheduled Meeting'}
                  </span>
                </button>
                {isValidScheduledMeeting(workflow.confirmedMeeting) && (
                  <button
                    type="button"
                    onClick={() => setFocusedStepId('meeting_scheduled_complete')}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white hover:bg-[#142C4E] whitespace-nowrap"
                  >
                    <span>View Meeting Confirmation</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* STEP 8: MEETING SCHEDULED — JOURNEY COMPLETE */}
        {resolvedStepId === 'meeting_scheduled_complete' && (
          <div className="space-y-6">
            {isValidScheduledMeeting(workflow.confirmedMeeting) ? (
              <>
                <div className="rounded-2xl border border-[#0D9488]/30 bg-[#EAF7F4] p-6 space-y-2">
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] text-[#0F766E]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Meeting Scheduled · Guided Demo Complete</span>
                  </div>
                  <h3 className="font-display text-2xl font-extrabold text-[#0B1D36]">
                    Meeting Scheduled for {activeStudent.name}
                  </h3>
                  <p className="text-sm text-[#35505C]">
                    This upcoming meeting is saved with full teacher approval records. It has not occurred yet, and student support continues offline with the family.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-1">
                    <div className="font-semibold text-[#526376]">Student</div>
                    <div className="text-sm font-bold text-[#0B1D36]">
                      {activeStudent.name}
                    </div>
                    <div className="text-[#526376]">
                      {activeStudent.id} · {activeStudent.className}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-1">
                    <div className="font-semibold text-[#526376]">
                      Caregiver Preference
                    </div>
                    {isMasked ? (
                      <div className="italic text-[#64748B]">
                        Masked in General Staff view
                      </div>
                    ) : (
                      <div className="font-semibold text-[#0B1D36]">
                        {workflow.confirmedMeeting.selectedOptionLabel ||
                          parentPref?.selectedOptionLabel ||
                          MEETING_CHANNEL_LABELS[workflow.confirmedMeeting.channel]}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-1">
                    <div className="font-semibold text-[#526376]">
                      Confirmed Date &amp; Time
                    </div>
                    <div className="text-sm font-bold text-[#0F766E] tabular-nums">
                      {workflow.confirmedMeeting.scheduledDate} at{' '}
                      {workflow.confirmedMeeting.scheduledTime}
                    </div>
                    <div className="text-[#526376]">
                      {MEETING_CHANNEL_LABELS[workflow.confirmedMeeting.channel]}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-1">
                    <div className="font-semibold text-[#526376]">
                      Approving Teacher
                    </div>
                    <div className="text-sm font-bold text-[#0B1D36]">
                      {workflow.confirmedMeeting.confirmedBy ||
                        workflow.studentPlanApproval?.reviewerName ||
                        workflow.teacherApproval.reviewerName ||
                        'Recorded in audit log'}
                    </div>
                    <div className="text-[#526376]">
                      Outreach: {workflow.teacherApproval.reviewerName || 'Recorded'}
                    </div>
                  </div>
                </div>

                {/* Brief Intervention Journey Summary */}
                <section
                  aria-label="Intervention Journey Summary"
                  className="rounded-xl border border-[#E2E8E7] bg-white p-5 space-y-3"
                >
                  <h3 className="font-display text-sm font-bold text-[#0B1D36]">
                    Intervention Journey Summary
                  </h3>
                  <ul className="grid grid-cols-1 gap-2.5 text-xs text-[#35505C] sm:grid-cols-2">
                    <li className="flex items-start gap-2 rounded-lg bg-[#F6F8F7] p-3">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                      <span>
                        <strong className="text-[#0B1D36]">Early Warning Reviewed:</strong>{' '}
                        {activeWarning.signalLabel}
                      </span>
                    </li>
                    <li className="flex items-start gap-2 rounded-lg bg-[#F6F8F7] p-3">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                      <span>
                        <strong className="text-[#0B1D36]">Outreach Approved:</strong>{' '}
                        {workflow.teacherApproval.reviewerName || 'Recorded'}{' '}
                        {workflow.teacherApproval.approvedAt
                          ? `(${workflow.teacherApproval.approvedAt})`
                          : ''}
                      </span>
                    </li>
                    <li className="flex items-start gap-2 rounded-lg bg-[#F6F8F7] p-3">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                      <span>
                        <strong className="text-[#0B1D36]">Support Plan Approved:</strong>{' '}
                        {workflow.studentPlanApproval?.reviewerName || 'Recorded'}
                        {workflow.studentPlan?.isFallbackDraft
                          ? ' · Fallback Draft (Not AI-Generated)'
                          : ''}
                      </span>
                    </li>
                    <li className="flex items-start gap-2 rounded-lg bg-[#F6F8F7] p-3">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                      <span>
                        <strong className="text-[#0B1D36]">Meeting Scheduled:</strong>{' '}
                        {workflow.confirmedMeeting.scheduledDate} at{' '}
                        {workflow.confirmedMeeting.scheduledTime}
                      </span>
                    </li>
                  </ul>
                </section>

                {/* Full Timestamped Workflow Audit Trail */}
                <section
                  id="nova-audit-trail"
                  aria-label="Workflow Audit Trail"
                  className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-5 scroll-mt-6"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0B1D36]">
                    <History className="h-4 w-4 text-[#0F766E]" />
                    <h3>Workflow Orchestrator Trail</h3>
                  </div>
                  <ul className="mt-3 space-y-2 text-xs text-[#35505C]">
                    {workflow.events.map((evt) => (
                      <li
                        key={evt.id}
                        className="flex flex-wrap gap-x-2 rounded-lg bg-white px-3 py-2 border border-[#E2E8E7]"
                      >
                        <span className="font-mono text-[#64748B]">
                          {evt.timestamp}
                        </span>
                        <span className="font-semibold text-[#0B1D36] capitalize">
                          {evt.actor.replace(/_/g, ' ')}
                        </span>
                        <span>— {evt.summary}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1F0] pt-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setFocusedStepId('schedule_meeting')}
                      className="h-10 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7] whitespace-nowrap"
                    >
                      Back to Schedule Meeting
                    </button>
                    <a
                      href="#nova-audit-trail"
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#0F766E] hover:bg-[#EAF7F4] whitespace-nowrap"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>View Audit Trail</span>
                    </a>
                  </div>

                  {onRestartDemo && (
                    <button
                      type="button"
                      onClick={handleRestartDemoFlow}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white hover:bg-[#0B1D36] whitespace-nowrap"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Restart Demo</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-950 space-y-3"
              >
                <p className="font-semibold">
                  No scheduled meeting has been saved yet. Complete Step 7 to confirm a real date, time, and format before viewing this confirmation screen.
                </p>
                <button
                  type="button"
                  onClick={() => setFocusedStepId('schedule_meeting')}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white"
                >
                  <span>Go to Schedule Meeting</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Backward-compatible review block if pre-populated drafts exist on Steps 1-4 */}
      {renderPendingPreloadedDraftsReview()}
    </div>
  );
};
