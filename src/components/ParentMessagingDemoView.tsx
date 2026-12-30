import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Lock,
  MessageSquare,
  Send,
  Workflow,
} from 'lucide-react';
import {
  AgentWorkflowState,
  EarlyWarning,
  MeetingChannel,
  MeetingPreference,
  ParentOutreachRecord,
  ParentReasonCode,
  StudentRecord,
} from '../types/nova';
import { PARENT_REASON_OPTIONS } from '../data/sampleStudents';
import {
  buildMeetingPreferenceFromOption,
  CAREGIVER_MEETING_OPTIONS,
  enforceCanonicalMeetingOptionsInDraft,
  getMeetingOptionById,
} from '../data/meetingOptions';
import { buildSimulatedOutreachMessage } from '../utils/warningEngine';
import { StudentAvatar } from './StudentAvatar';

interface ParentMessagingDemoViewProps {
  students: StudentRecord[];
  warningsByStudent: Record<string, EarlyWarning>;
  parentOutreach: Record<string, ParentOutreachRecord>;
  agentWorkflows: Record<string, AgentWorkflowState>;
  selectedStudentId: string;
  onSelectStudentId: (studentId: string) => void;
  onSubmitParentResponse: (
    studentId: string,
    choiceCode: ParentReasonCode,
    note: string,
    meetingPreference?: MeetingPreference
  ) => void;
  onOpenSupportList: () => void;
  onOpenWorkflowForStudent: (studentId: string) => void;
}

export const ParentMessagingDemoView: React.FC<ParentMessagingDemoViewProps> = ({
  students,
  warningsByStudent,
  parentOutreach,
  agentWorkflows,
  selectedStudentId,
  onSelectStudentId,
  onSubmitParentResponse,
  onOpenSupportList,
  onOpenWorkflowForStudent,
}) => {
  const flaggedStudents = students.filter((s) => {
    const w = warningsByStudent[s.id];
    return w && w.classification !== 'insufficient_data';
  });
  const displayStudents = flaggedStudents.length > 0 ? flaggedStudents : students;

  const activeStudent =
    students.find((s) => s.id === selectedStudentId) ?? displayStudents[0];

  const activeWarning = activeStudent
    ? warningsByStudent[activeStudent.id] ?? null
    : null;
  const existingOutreach = activeStudent
    ? parentOutreach[activeStudent.id]
    : undefined;
  const activeWorkflow = activeStudent
    ? agentWorkflows[activeStudent.id]
    : undefined;

  const isApprovedForOutreach =
    existingOutreach?.responseStatus === 'responded' ||
    activeWorkflow?.teacherApproval.status === 'approved';

  // Separate Field 1: Meeting Preference (shared canonical options 1–7)
  const [selectedMeetingOptionId, setSelectedMeetingOptionId] = useState<string>(
    existingOutreach?.meetingPreference?.requested
      ? existingOutreach.meetingPreference.selectedOptionId ??
          CAREGIVER_MEETING_OPTIONS[0].id
      : existingOutreach?.responseStatus === 'responded'
        ? 'no_meeting'
        : CAREGIVER_MEETING_OPTIONS[2].id
  );
  const [preferredChannel, setPreferredChannel] = useState<MeetingChannel>(
    existingOutreach?.meetingPreference?.preferredChannel &&
      existingOutreach.meetingPreference.preferredChannel !== 'no_meeting_needed'
      ? existingOutreach.meetingPreference.preferredChannel
      : CAREGIVER_MEETING_OPTIONS[2].defaultChannel
  );
  const [languageOrAccessNote, setLanguageOrAccessNote] = useState<string>(
    existingOutreach?.meetingPreference?.languageOrAccessNote ?? ''
  );

  // Separate Field 2: Optional Caregiver Concern / Context (no 1–7 numbering conflict)
  const [selectedConcernCode, setSelectedConcernCode] = useState<ParentReasonCode>(
    existingOutreach?.selectedChoiceCode ?? '4'
  );
  const [parentNote, setParentNote] = useState<string>(
    existingOutreach?.parentNote ?? ''
  );
  const [justSubmitted, setJustSubmitted] = useState(false);

  useEffect(() => {
    if (!activeStudent) return;
    const outreach = parentOutreach[activeStudent.id];
    const pref = outreach?.meetingPreference;
    if (pref?.requested && pref.selectedOptionId) {
      const matched = getMeetingOptionById(pref.selectedOptionId);
      setSelectedMeetingOptionId(matched?.id ?? CAREGIVER_MEETING_OPTIONS[0].id);
      setPreferredChannel(
        pref.preferredChannel && pref.preferredChannel !== 'no_meeting_needed'
          ? pref.preferredChannel
          : matched?.defaultChannel ?? 'phone'
      );
    } else if (outreach?.responseStatus === 'responded' && pref && !pref.requested) {
      setSelectedMeetingOptionId('no_meeting');
      setPreferredChannel('no_meeting_needed');
    } else {
      setSelectedMeetingOptionId(CAREGIVER_MEETING_OPTIONS[0].id);
      setPreferredChannel(CAREGIVER_MEETING_OPTIONS[0].defaultChannel);
    }
    setLanguageOrAccessNote(pref?.languageOrAccessNote ?? '');
    setSelectedConcernCode(outreach?.selectedChoiceCode ?? '7');
    setParentNote(outreach?.parentNote ?? '');
  }, [activeStudent?.id, parentOutreach]);

  useEffect(() => {
    setJustSubmitted(false);
  }, [activeStudent?.id]);

  if (!activeStudent) {
    return null;
  }

  const outreachMessage = enforceCanonicalMeetingOptionsInDraft(
    activeWorkflow?.teacherApproval.approvedDraftMessage?.trim() ||
      buildSimulatedOutreachMessage(activeStudent, activeWarning)
  );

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isApprovedForOutreach) return;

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
      selectedConcernCode,
      parentNote.trim(),
      meetingPreference
    );
    setJustSubmitted(true);
  };

  return (
    <div className="space-y-6 nova-enter">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8E7] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            School Workspace · Caregiver Outreach
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1D36] sm:text-3xl">
            Parent Simulator
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#526376]">
            Caregiver meeting selections (1–7) and optional concern context are captured separately — updating Agent Workflow and Teacher Support immediately.
          </p>
        </div>
      </div>

      {/* Explicit Simulated Outreach Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-5 py-4 text-sm text-amber-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <span className="font-semibold">Simulated Parent Outreach: </span>
          <span>
            No real SMS messages are sent and no real calls are placed. Every outreach requires teacher approval before parent engagement is unlocked.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="nova-card p-4 lg:col-span-4 lg:self-start">
          <div className="border-b border-[#EDF1F0] pb-3 px-1">
            <h2 className="font-display text-sm font-bold text-[#0B1D36]">
              Select Student Outreach ({displayStudents.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Students with sufficient history for caregiver outreach
            </p>
          </div>

          <ul className="mt-3 space-y-1">
            {displayStudents.map((student) => {
              const outreach = parentOutreach[student.id];
              const wf = agentWorkflows[student.id];
              const isSelected = student.id === activeStudent.id;
              const isResponded = outreach?.responseStatus === 'responded';
              const isApproved = isResponded || wf?.teacherApproval.status === 'approved';

              return (
                <li key={student.id}>
                  <button
                    type="button"
                    onClick={() => onSelectStudentId(student.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#0B1D36] text-white'
                        : 'hover:bg-[#EAF7F4]/60 text-[#0B1D36]'
                    }`}
                  >
                    <StudentAvatar name={student.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {student.name}
                        </span>
                        <span
                          className={`shrink-0 text-[11px] font-semibold ${
                            isSelected
                              ? 'text-[#5EEAD4]'
                              : isResponded
                                ? 'text-[#0F766E]'
                                : isApproved
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                          }`}
                        >
                          {isResponded
                            ? 'Replied'
                            : isApproved
                              ? 'Ready'
                              : 'Locked'}
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 truncate text-xs ${
                          isSelected ? 'text-slate-300' : 'text-[#64748B]'
                        }`}
                      >
                        {student.guardianName} · {student.className}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <section className="nova-card p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1F0] pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <StudentAvatar name={activeStudent.name} size="md" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#64748B]">
                  Caregiver Outreach Thread · Simulated SMS
                </div>
                <h2 className="mt-0.5 truncate font-display text-lg font-bold text-[#0B1D36]">
                  {activeStudent.guardianName} (Caregiver of {activeStudent.name})
                </h2>
              </div>
            </div>
            <span className="font-mono text-xs text-[#64748B]">{activeStudent.id}</span>
          </div>

          {/* Outgoing SMS Bubble using canonical 1–7 meeting options */}
          <div className="mt-5 rounded-2xl border border-[#0D9488]/20 bg-[#EAF7F4]/70 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#0F766E]">
              <span className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                <span>
                  {isApprovedForOutreach
                    ? 'Teacher-Approved Check-In Message (Simulated SMS)'
                    : 'Draft Check-In Message (Pending Teacher Approval)'}
                </span>
              </span>
              {activeWorkflow?.teacherApproval.approvedAt && (
                <span className="font-mono text-[11px] font-normal text-[#526376]">
                  Approved {activeWorkflow.teacherApproval.approvedAt}
                  {activeWorkflow.teacherApproval.reviewerName
                    ? ` · ${activeWorkflow.teacherApproval.reviewerName}`
                    : ''}
                </span>
              )}
            </div>
            <p className="mt-3 whitespace-pre-line rounded-xl rounded-tl-sm bg-white p-4 text-sm leading-relaxed text-[#0B1D36] border border-[#0D9488]/15">
              {outreachMessage}
            </p>
            <p className="mt-2.5 text-xs text-[#35505C]">
              Numbers 1–7 above match the exact meeting-time choices in the reply form below. Any reason for concern is recorded separately and stays confidential to {activeStudent.name.split(' ')[0]}&apos;s assigned teacher.
            </p>
          </div>

          {!isApprovedForOutreach ? (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-rose-200 bg-rose-50/75 p-5 text-sm text-rose-950"
            >
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div className="space-y-2.5">
                  <div className="font-bold">
                    Teacher Approval Required Before Parent Engagement
                  </div>
                  <p className="text-xs leading-relaxed text-rose-900">
                    To protect families from automated or unreviewed outreach, simulated parent replies remain locked for {activeStudent.name} until an assigned teacher reviews and approves the draft message in Agent Workflow.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenWorkflowForStudent(activeStudent.id)}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1D36] px-4 text-xs font-semibold text-white hover:bg-[#142C4E]"
                  >
                    <Workflow className="h-3.5 w-3.5 text-[#5EEAD4]" />
                    <span>Open Agent Workflow to Approve Outreach</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              {/* Field 1: Meeting Preference (1–7, exact match with outreach message) */}
              <fieldset>
                <legend className="flex items-center gap-2 text-sm font-bold text-[#0B1D36]">
                  <Calendar className="h-4 w-4 text-[#0F766E]" />
                  <span>1. Choose Preferred Meeting Time (1–7)</span>
                </legend>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Matches the exact numbered options sent in the outreach message above.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CAREGIVER_MEETING_OPTIONS.map((option) => {
                    const checked = selectedMeetingOptionId === option.id;
                    return (
                      <label
                        key={option.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-xs transition-colors ${
                          checked
                            ? 'border-[#0F766E] bg-[#EAF7F4] font-semibold text-[#0B1D36]'
                            : 'border-[#E2E8E7] bg-white text-[#35505C] hover:bg-[#F6F8F7]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="parent-meeting-option"
                          value={option.id}
                          checked={checked}
                          onChange={() => handleSelectMeetingOption(option.id)}
                          className="h-4 w-4 accent-[#0F766E]"
                        />
                        <span className="font-mono text-xs text-[#0F766E]">
                          {option.code}.
                        </span>
                        <span>{option.label}</span>
                      </label>
                    );
                  })}
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-xs transition-colors ${
                      selectedMeetingOptionId === 'no_meeting'
                        ? 'border-[#0B1D36] bg-[#F6F8F7] font-semibold text-[#0B1D36]'
                        : 'border-[#E2E8E7] bg-white text-[#526376] hover:bg-[#F6F8F7]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="parent-meeting-option"
                      value="no_meeting"
                      checked={selectedMeetingOptionId === 'no_meeting'}
                      onChange={() => handleSelectMeetingOption('no_meeting')}
                      className="h-4 w-4 accent-[#0B1D36]"
                    />
                    <span>Prefer not to schedule a meeting right now</span>
                  </label>
                </div>

                {selectedMeetingOptionId !== 'no_meeting' && (
                  <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="parent-meeting-channel"
                        className="block text-xs font-semibold text-[#0B1D36]"
                      >
                        Preferred Meeting Format
                      </label>
                      <select
                        id="parent-meeting-channel"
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
                        htmlFor="parent-meeting-access"
                        className="block text-xs font-semibold text-[#0B1D36]"
                      >
                        Language / Accessibility Note (Optional)
                      </label>
                      <input
                        id="parent-meeting-access"
                        type="text"
                        value={languageOrAccessNote}
                        onChange={(e) => setLanguageOrAccessNote(e.target.value)}
                        placeholder="e.g., Translator preferred"
                        className="mt-1 h-9 w-full rounded-lg border border-[#CBD5D4] bg-white px-2.5 text-xs text-[#0B1D36]"
                      />
                    </div>
                  </div>
                )}
              </fieldset>

              {/* Field 2: Separate Caregiver Concern Context (no 1–7 collision) */}
              <div className="rounded-xl border border-[#E2E8E7] bg-[#F6F8F7] p-4 space-y-3">
                <div>
                  <label
                    htmlFor="demo-parent-concern"
                    className="block text-sm font-bold text-[#0B1D36]"
                  >
                    2. Reason for Concern / Context (Optional, Confidential)
                  </label>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Recorded separately from meeting-time selection. Sensitive details are never passed into student-facing support plans.
                  </p>
                  <select
                    id="demo-parent-concern"
                    value={selectedConcernCode}
                    onChange={(e) =>
                      setSelectedConcernCode(e.target.value as ParentReasonCode)
                    }
                    className="mt-2 h-10 w-full rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs text-[#0B1D36]"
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
                    htmlFor="demo-parent-note"
                    className="block text-xs font-semibold text-[#0B1D36]"
                  >
                    Optional Caregiver Note (Simulated)
                  </label>
                  <textarea
                    id="demo-parent-note"
                    rows={2}
                    value={parentNote}
                    onChange={(e) => setParentNote(e.target.value)}
                    placeholder="Optional short context from caregiver..."
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8E7] bg-white p-3 text-sm text-[#0B1D36] placeholder:text-[#7C8C9C] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#EDF1F0] pt-4">
                <button
                  type="submit"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
                >
                  <Send className="h-4 w-4" />
                  <span>Submit Simulated Parent Response</span>
                </button>

                {justSubmitted && (
                  <div className="flex flex-wrap items-center gap-2.5 text-sm text-[#0F766E]">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Response saved</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenWorkflowForStudent(activeStudent.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0B1D36] px-3 text-xs font-semibold text-[#0B1D36] hover:bg-[#F6F8F7] whitespace-nowrap"
                    >
                      <Workflow className="h-3.5 w-3.5" />
                      <span>Open Agent Workflow</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenSupportList}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0F766E] px-3 text-xs font-semibold text-[#0F766E] hover:bg-[#EAF7F4] whitespace-nowrap"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      <span>Open Teacher Support</span>
                    </button>
                  </div>
                )}
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
