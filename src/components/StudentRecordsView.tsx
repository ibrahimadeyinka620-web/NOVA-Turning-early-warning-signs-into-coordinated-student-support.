import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Search,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  EarlyWarning,
  EarlyWarningThresholds,
  StudentRecord,
} from '../types/nova';
import { SAMPLE_CSV_TEMPLATE } from '../utils/csvParser';
import { computeWindowComparisonForDisplay } from '../utils/warningEngine';
import { StudentAvatar } from './StudentAvatar';

interface StudentRecordsViewProps {
  students: StudentRecord[];
  thresholds: EarlyWarningThresholds;
  warningsByStudent: Record<string, EarlyWarning>;
  onSelectStudent: (studentId: string) => void;
  onOpenCsvModal: () => void;
}

export function formatLimitedHistoryCell(latestValue: number | null): string {
  if (latestValue === null) {
    return 'No records yet';
  }
  return `Latest ${latestValue}% (limited history)`;
}

export const StudentRecordsView: React.FC<StudentRecordsViewProps> = ({
  students,
  thresholds,
  warningsByStudent,
  onSelectStudent,
  onOpenCsvModal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClass, setSelectedClass] = useState('ALL');

  const classOptions = useMemo(() => {
    const classes = Array.from(new Set(students.map((s) => s.className))).sort();
    return ['ALL', ...classes];
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const matchesClass = selectedClass === 'ALL' || s.className === selectedClass;
      const matchesQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.primarySubject.toLowerCase().includes(q);
      return matchesClass && matchesQuery;
    });
  }, [students, searchQuery, selectedClass]);

  const handleDownloadSampleTemplate = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nova_student_records_template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 nova-enter">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8E7] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
            School Workspace · Roster &amp; Longitudinal History
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1D36] sm:text-3xl">
            Student Records
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#526376]">
            Compare personal baselines against recent attendance and same-subject scores, or import records via CSV. Displayed profiles are illustrative fictional records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadSampleTemplate}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8E7] bg-white px-3.5 text-xs font-semibold text-[#0B1D36] transition-colors hover:bg-[#EAF7F4] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-[#0F766E]" />
            <span>CSV Template</span>
          </button>
          <button
            type="button"
            onClick={onOpenCsvModal}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload CSV Records</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <label htmlFor="student-search-input" className="sr-only">
              Search students by name or ID
            </label>
            <input
              id="student-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student name, ID, or subject..."
              className="h-10 w-full rounded-lg border border-[#E2E8E7] bg-white pl-9 pr-3 text-sm text-[#0B1D36] placeholder:text-[#7C8C9C] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="class-filter-select"
              className="text-xs font-semibold text-[#526376]"
            >
              Class
            </label>
            <select
              id="class-filter-select"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="h-10 rounded-lg border border-[#E2E8E7] bg-white px-3 text-sm text-[#0B1D36] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
            >
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls === 'ALL' ? 'All Classes' : cls}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="text-xs font-medium text-[#526376] tabular-nums">
          Showing {filteredStudents.length} of {students.length} students
        </div>
      </div>

      {/* Records Table */}
      <div className="nova-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8E7] bg-[#F6F8F7] text-xs font-semibold text-[#526376]">
              <tr>
                <th className="px-4 py-3.5">Student</th>
                <th className="px-4 py-3.5">Class · Subject</th>
                <th className="px-4 py-3.5 text-right">Attendance (Baseline → Recent)</th>
                <th className="px-4 py-3.5 text-right">Academic (Baseline → Recent)</th>
                <th className="px-4 py-3.5">Detection Status</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F0]">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-sm text-[#526376]"
                  >
                    No students match &ldquo;{searchQuery}&rdquo;. Try clearing your search or class filter.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const comp = computeWindowComparisonForDisplay(student, thresholds);
                  const warning = warningsByStudent[student.id];

                  return (
                    <tr
                      key={student.id}
                      className="transition-colors hover:bg-[#EAF7F4]/35"
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <StudentAvatar name={student.name} size="sm" />
                          <div>
                            <button
                              type="button"
                              onClick={() => onSelectStudent(student.id)}
                              className="font-semibold text-[#0B1D36] hover:text-[#0F766E] hover:underline text-left"
                            >
                              {student.name}
                            </button>
                            <div className="font-mono text-[11px] text-[#64748B]">
                              {student.id}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#526376] whitespace-nowrap">
                        <div className="font-semibold text-[#0B1D36]">
                          {student.className}
                        </div>
                        <div>{student.primarySubject}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {comp.attendanceBaseline !== null ? (
                          <>
                            <span className="text-[#64748B]">
                              {comp.attendanceBaseline}% →{' '}
                            </span>
                            <span className="font-semibold text-[#0B1D36]">
                              {comp.attendanceRecent}%
                            </span>
                            {comp.attendanceDelta !== null && (
                              <span
                                className={`ml-1.5 ${
                                  comp.attendanceDelta <= -thresholds.attendanceDropThreshold
                                    ? 'font-semibold text-rose-700'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                ({comp.attendanceDelta > 0 ? `+${comp.attendanceDelta}` : comp.attendanceDelta})
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="font-sans text-[#64748B]">
                            {formatLimitedHistoryCell(comp.attendanceLatest)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {comp.academicBaseline !== null ? (
                          <>
                            <span className="text-[#64748B]">
                              {comp.academicBaseline}% →{' '}
                            </span>
                            <span className="font-semibold text-[#0B1D36]">
                              {comp.academicRecent}%
                            </span>
                            {comp.academicDelta !== null && (
                              <span
                                className={`ml-1.5 ${
                                  comp.academicDelta <= -thresholds.academicDropThreshold
                                    ? 'font-semibold text-rose-700'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                ({comp.academicDelta > 0 ? `+${comp.academicDelta}` : comp.academicDelta})
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="font-sans text-[#64748B]">
                            {formatLimitedHistoryCell(comp.academicLatest)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {!warning ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Stable pattern</span>
                          </div>
                        ) : warning.classification === 'insufficient_data' ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#526376]">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                            <span>Insufficient data</span>
                          </div>
                        ) : warning.classification === 'recovery_observed' ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                            <span>Recovery observed</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            <AlertTriangle
                              className={`h-3.5 w-3.5 shrink-0 ${
                                warning.reviewPriority === 'prompt_review_recommended'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                              }`}
                            />
                            <span
                              className={
                                warning.reviewPriority === 'prompt_review_recommended'
                                  ? 'text-rose-700'
                                  : 'text-amber-800'
                              }
                            >
                              May need support · {warning.signalLabel}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectStudent(student.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8E7] bg-white px-3 text-xs font-semibold text-[#0B1D36] transition-colors hover:border-[#0D9488]/40 hover:bg-[#EAF7F4] whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#0F766E]" />
                          <span>View History</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
