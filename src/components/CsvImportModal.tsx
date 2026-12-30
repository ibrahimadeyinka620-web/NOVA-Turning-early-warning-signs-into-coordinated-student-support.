import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { CSVParseResult, PeriodMetric, StudentRecord } from '../types/nova';
import {
  parseStudentCSV,
  REQUIRED_CSV_COLUMNS,
  SAMPLE_CSV_TEMPLATE,
} from '../utils/csvParser';

export function formatCsvPreviewValue(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return 'NA';
  }
  return `${value}%`;
}

export function formatCsvHistoryPreview(history: PeriodMetric[]): {
  summary: string;
  missingCount: number;
} {
  const first = history[0]?.value ?? null;
  const last = history[history.length - 1]?.value ?? null;
  const missingCount = history.filter((item) => item.value === null).length;
  return {
    summary: `${formatCsvPreviewValue(first)} → ${formatCsvPreviewValue(last)}`,
    missingCount,
  };
}

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportStudents: (students: StudentRecord[]) => void;
}

const INVALID_DEMO_CSV = `student_id,student_name,class,guardian_name,att_p1,att_p2,att_p3,att_p4,att_p5,score_p1,score_p2,score_p3,score_p4,score_p5
STU-120,Kofi Mensah,Grade 7B,Mrs. Ama Mensah,96,94,88,81,76,84,82,78,74,70
STU-121,,Grade 7A,Mr. Musa Bello,95,95,94,94,95,80,81,80,82,81
STU-122,Lydia Osei,Grade 7B,Mrs. Grace Osei,95,94,112,88,85,78,79,80,78,77`;

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  onImportStudents,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawCsv, setRawCsv] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [parseResult, setParseResult] = useState<CSVParseResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (!isOpen) return null;

  const handleAnalyzeCsv = (text: string, name: string) => {
    setRawCsv(text);
    setFileName(name);
    setParseResult(parseStudentCSV(text));
  };

  const readFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      handleAnalyzeCsv(content, file.name);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readFile(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      readFile(file);
    }
  };

  const handleDownloadTemplate = () => {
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

  const handleConfirmImport = () => {
    if (!parseResult || parseResult.validStudents.length === 0) return;
    onImportStudents(parseResult.validStudents);
    setRawCsv('');
    setFileName('');
    setParseResult(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1D36]/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E2E8E7] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8E7] px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F766E]">
              Data Import
            </p>
            <h2
              id="csv-import-title"
              className="mt-1 font-display text-xl font-bold text-[#0B1D36]"
            >
              Upload Student Records CSV
            </h2>
            <p className="mt-1 text-sm text-[#526376]">
              Import attendance and assessment scores across five periods. Every row is validated before updating your roster.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV upload dialog"
            className="rounded-lg p-2 text-[#526376] transition-colors hover:bg-[#F6F8F7] hover:text-[#0B1D36]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Drag & Drop Dropzone */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              isDragging
                ? 'border-[#0D9488] bg-[#EAF7F4]'
                : 'border-[#CBD5D4] bg-[#F6F8F7]'
            }`}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#0F766E] border border-[#E2E8E7]">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#0B1D36]">
              {isDragging
                ? 'Drop your CSV file to validate'
                : 'Drag and drop a CSV file here, or browse'}
            </p>
            <p className="mt-1 text-xs text-[#526376]">
              Use <span className="font-mono font-semibold text-[#0B1D36]">NA</span> for unrecorded periods — kept distinct from genuine{' '}
              <span className="font-mono font-semibold text-[#0B1D36]">0%</span> values.
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] whitespace-nowrap">
                <Upload className="h-3.5 w-3.5" />
                <span>Select CSV File</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#0B1D36] hover:bg-[#EAF7F4] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Template</span>
              </button>
              <button
                type="button"
                onClick={() => handleAnalyzeCsv(SAMPLE_CSV_TEMPLATE, 'example_valid_students.csv')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-[#0F766E] hover:bg-[#EAF7F4] whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Load Example CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleAnalyzeCsv(INVALID_DEMO_CSV, 'sample_with_errors.csv')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5D4] bg-white px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50 whitespace-nowrap"
              >
                <AlertCircle className="h-3.5 w-3.5" />
                <span>Test Validation Errors</span>
              </button>
            </div>

            <p className="mt-4 font-mono text-[11px] text-[#64748B] break-words">
              Required columns: {REQUIRED_CSV_COLUMNS.join(', ')}
            </p>
          </div>

          {/* Editable CSV Paste Area */}
          <div>
            <label
              htmlFor="csv-paste-input"
              className="block text-xs font-semibold text-[#0B1D36]"
            >
              CSV Content{' '}
              <span className="font-normal text-[#526376]">
                {fileName ? `(${fileName})` : '(upload a file above or paste CSV text)'}
              </span>
            </label>
            <textarea
              id="csv-paste-input"
              rows={5}
              value={rawCsv}
              onChange={(e) => handleAnalyzeCsv(e.target.value, fileName || 'pasted_records.csv')}
              placeholder="Paste CSV rows here or drop a file above..."
              className="mt-1.5 w-full rounded-xl border border-[#E2E8E7] bg-white p-3 font-mono text-xs text-[#0B1D36] placeholder:text-[#7C8C9C] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
            />
          </div>

          {/* Validation Results */}
          {parseResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F766E] tabular-nums">
                  <CheckCircle2 className="h-4 w-4" />
                  {parseResult.validStudents.length} valid student record
                  {parseResult.validStudents.length === 1 ? '' : 's'} ready
                </span>
                {parseResult.errors.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 tabular-nums">
                    <AlertCircle className="h-4 w-4" />
                    {parseResult.errors.length} validation issue
                    {parseResult.errors.length === 1 ? '' : 's'} found
                  </span>
                )}
              </div>

              {parseResult.errors.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
                  <h3 className="text-xs font-semibold text-rose-900">
                    Validation Issues (Fix these rows or import only valid rows)
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-rose-800">
                    {parseResult.errors.map((err, index) => (
                      <li key={`${err.rowNumber}-${index}`} className="font-mono">
                        Row {err.rowNumber}
                        {err.studentId ? ` (${err.studentId})` : ''}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {parseResult.validStudents.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#0B1D36]">
                    Preview of Valid Records ({parseResult.validStudents.length})
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-[#E2E8E7]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E2E8E7] bg-[#F6F8F7] text-[#526376]">
                        <tr>
                          <th className="px-3 py-2.5">ID</th>
                          <th className="px-3 py-2.5">Student Name</th>
                          <th className="px-3 py-2.5">Class</th>
                          <th className="px-3 py-2.5">Caregiver</th>
                          <th className="px-3 py-2.5 text-right">Attendance (P1 → P5)</th>
                          <th className="px-3 py-2.5 text-right">Scores (P1 → P5)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF1F0]">
                        {parseResult.validStudents.map((s) => {
                          const attPreview = formatCsvHistoryPreview(s.attendanceHistory);
                          const acadPreview = formatCsvHistoryPreview(s.assessmentHistory);
                          const attFirst = s.attendanceHistory[0]?.value;
                          const attLast = s.attendanceHistory[s.attendanceHistory.length - 1]?.value;
                          const acadFirst = s.assessmentHistory[0]?.value;
                          const acadLast = s.assessmentHistory[s.assessmentHistory.length - 1]?.value;

                          return (
                            <tr key={s.id}>
                              <td className="px-3 py-2.5 font-mono text-[#526376]">{s.id}</td>
                              <td className="px-3 py-2.5 font-semibold text-[#0B1D36]">{s.name}</td>
                              <td className="px-3 py-2.5 text-[#526376]">{s.className}</td>
                              <td className="px-3 py-2.5 text-[#526376]">{s.guardianName}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#0B1D36]">
                                <div>
                                  <span
                                    className={attFirst === null ? 'italic text-[#64748B]' : undefined}
                                    title={attFirst === null ? 'Not recorded' : undefined}
                                  >
                                    {formatCsvPreviewValue(attFirst)}
                                  </span>
                                  <span className="mx-1 text-[#94A3B8]">→</span>
                                  <span
                                    className={attLast === null ? 'italic text-[#64748B]' : undefined}
                                    title={attLast === null ? 'Not recorded' : undefined}
                                  >
                                    {formatCsvPreviewValue(attLast)}
                                  </span>
                                </div>
                                {attPreview.missingCount > 0 && (
                                  <div className="font-sans text-[11px] text-[#64748B]">
                                    {attPreview.missingCount} period
                                    {attPreview.missingCount === 1 ? '' : 's'} not recorded
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#0F766E]">
                                <div>
                                  <span
                                    className={acadFirst === null ? 'italic text-[#64748B]' : undefined}
                                    title={acadFirst === null ? 'Not recorded' : undefined}
                                  >
                                    {formatCsvPreviewValue(acadFirst)}
                                  </span>
                                  <span className="mx-1 text-[#94A3B8]">→</span>
                                  <span
                                    className={acadLast === null ? 'italic text-[#64748B]' : undefined}
                                    title={acadLast === null ? 'Not recorded' : undefined}
                                  >
                                    {formatCsvPreviewValue(acadLast)}
                                  </span>
                                </div>
                                {acadPreview.missingCount > 0 && (
                                  <div className="font-sans text-[11px] text-[#64748B]">
                                    {acadPreview.missingCount} period
                                    {acadPreview.missingCount === 1 ? '' : 's'} not recorded
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E2E8E7] bg-[#F6F8F7] px-6 py-4 rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[#CBD5D4] bg-white px-4 text-xs font-semibold text-[#526376] hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parseResult || parseResult.validStudents.length === 0}
            onClick={handleConfirmImport}
            className="h-9 rounded-lg bg-[#0F766E] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0B1D36] disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            Import {parseResult?.validStudents.length ?? 0} Valid Record
            {parseResult?.validStudents.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
};
