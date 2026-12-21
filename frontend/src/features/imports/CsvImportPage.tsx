import { useState, type ChangeEvent, type DragEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  CsvColumnMapping,
  CsvMappingField,
  ImportBatchStatus,
  ImportBatchSummary,
  ImportPreviewResponse,
  ImportUploadResponse,
} from '../../types/api';
import { formatMoney } from '../../utils/format';
import { useAuth } from '../auth/authContext';

type WizardStage = 'upload' | 'map' | 'preview' | 'done';

const FIELD_DEFINITIONS: { key: CsvMappingField; label: string; required: boolean; hint: string }[] = [
  { key: 'invoice_number', label: 'Invoice Number', required: true, hint: 'Unique invoice ID (e.g., INV-2026-001)' },
  { key: 'customer_name', label: 'Customer Company', required: true, hint: 'Auto-matches or creates B2B account' },
  { key: 'due_date', label: 'Due Date', required: true, hint: 'Excel date cell, YYYY-MM-DD, or DD/MM/YYYY' },
  { key: 'total_amount', label: 'Total Amount', required: true, hint: 'Positive amount (currency symbols auto-stripped)' },
  { key: 'customer_email', label: 'Billing Email', required: false, hint: 'Recommended so reminders can be sent later' },
  { key: 'issue_date', label: 'Issue Date', required: false, hint: 'Defaults to 30 days prior to due date if unmapped' },
  { key: 'currency', label: 'Currency (ISO-3)', required: false, hint: 'Defaults to workspace base currency' },
  { key: 'external_reference', label: 'PO / Reference', required: false, hint: 'Optional purchase order reference' },
  { key: 'description', label: 'Description / Memo', required: false, hint: 'Optional line summary' },
];

const BATCH_STATUS_STYLES: Record<ImportBatchStatus, { label: string; classes: string }> = {
  pending: { label: 'Uploaded', classes: 'bg-slate-100 text-slate-700 border-slate-200' },
  previewed: { label: 'Previewed', classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  processing: { label: 'Processing', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  completed: { label: 'Committed', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  failed: { label: 'Failed', classes: 'bg-red-50 text-red-700 border-red-200' },
  reverted: { label: 'Reverted', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
};

const SAMPLE_TEMPLATE_CSV = [
  'Invoice #,Company,Billing Email,Issue Date,Due Date,Amount,Currency,PO Reference,Description',
  'INV-2026-9001,Northwind Trading,ap@northwind.example,2026-11-10,2026-12-10,3450.00,USD,PO-8841,Monthly Managed Services',
  'INV-2026-9002,Bluecrest Logistics,finance@bluecrest.example,2026-11-01,2026-11-21,5200.50,USD,PO-8849,Custom API Integration',
  'INV-2026-9003,Crestline Engineering,accounts@crestline.example,2026-12-01,2026-12-31,1850.00,USD,PO-8860,Q4 Support Retainer',
].join('\n');

export function CsvImportPage() {
  const { activeOrganization } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const cameFromOnboarding = searchParams.get('from') === 'onboarding';

  const [stage, setStage] = useState<WizardStage>('upload');
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [uploadData, setUploadData] = useState<ImportUploadResponse | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(null);
  const [committedBatch, setCommittedBatch] = useState<ImportBatchSummary | null>(null);
  const [confirmRevertId, setConfirmRevertId] = useState<number | null>(null);

  const { data: batches, isLoading: historyLoading } = useQuery({
    queryKey: ['import-batches', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ImportBatchSummary[] }>('/imports');
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const invalidateFinance = () => {
    queryClient.invalidateQueries({ queryKey: ['import-batches'] });
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
    queryClient.invalidateQueries({ queryKey: ['customers'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post<ImportUploadResponse>('/imports/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: (data) => {
      setError(null);
      setUploadData(data);
      setMapping(data.suggested_mapping);
      setPreviewData(null);
      setCommittedBatch(null);
      setStage('map');
      queryClient.invalidateQueries({ queryKey: ['import-batches'] });
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Unable to read spreadsheet file.')),
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (!uploadData || !mapping) {
        throw new Error('Missing upload batch or column mapping.');
      }
      const res = await apiClient.post<ImportPreviewResponse>(
        `/imports/${uploadData.batch.id}/preview`,
        { column_mapping: mapping }
      );
      return res.data;
    },
    onSuccess: (data) => {
      setError(null);
      setPreviewData(data);
      setStage('preview');
      queryClient.invalidateQueries({ queryKey: ['import-batches'] });
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Validation preview failed.')),
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!uploadData) {
        throw new Error('Missing upload batch.');
      }
      const res = await apiClient.post<{ batch: ImportBatchSummary }>(
        `/imports/${uploadData.batch.id}/commit`
      );
      return res.data.batch;
    },
    onSuccess: (batch) => {
      setError(null);
      setCommittedBatch(batch);
      setStage('done');
      invalidateFinance();
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Import commit failed.')),
  });

  const revertMutation = useMutation({
    mutationFn: async (batchId: number) => {
      await apiClient.post(`/imports/${batchId}/revert`);
    },
    onSuccess: () => {
      setError(null);
      setConfirmRevertId(null);
      invalidateFinance();
    },
    onError: (err) => {
      setConfirmRevertId(null);
      setError(getApiErrorMessage(err, 'Unable to revert batch.'));
    },
  });

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    uploadMutation.mutate(file);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    handleFilePicked(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFilePicked(e.dataTransfer.files?.[0]);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_TEMPLATE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'remitward-invoice-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetWizard = () => {
    setStage('upload');
    setUploadData(null);
    setMapping(null);
    setPreviewData(null);
    setCommittedBatch(null);
    setError(null);
  };

  const requiredMapped =
    mapping !== null &&
    Boolean(mapping.invoice_number) &&
    Boolean(mapping.customer_name) &&
    Boolean(mapping.due_date) &&
    Boolean(mapping.total_amount);

  const emailUnmapped = mapping !== null && !mapping.customer_email;

  return (
    <div className="space-y-6">
      {cameFromOnboarding ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50/70 px-4 py-2.5 text-xs text-brand-950">
          <span className="font-medium">
            Setup Step 2 of 4 · Upload your Excel or CSV invoice sheet below, then return to finish setup.
          </span>
          <Link
            to="/onboarding?step=data_ingest"
            className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Setup Wizard
          </Link>
        </div>
      ) : null}

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Smart Excel &amp; CSV Invoice Importer
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Upload any Excel (.xlsx) or CSV export—custom headers are auto-matched, dry-run validated, and reversible anytime before payments post.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          Download Sample Template
        </button>
      </div>

      {/* Stage Stepper */}
      <ol className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { key: 'upload', label: '1. Upload File' },
          { key: 'map', label: '2. Map Columns' },
          { key: 'preview', label: '3. Preview & Commit' },
        ].map((step, idx) => {
          const order = { upload: 0, map: 1, preview: 2, done: 3 }[stage];
          const isDone = order > idx;
          const isCurrent = order === idx;

          return (
            <li
              key={step.key}
              className={[
                'rounded-lg border px-3 py-2.5 text-xs font-semibold',
                isDone
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : isCurrent
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-line bg-surface text-ink-muted',
              ].join(' ')}
            >
              {step.label}
            </li>
          );
        })}
      </ol>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Wizard Body */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
        {stage === 'upload' ? (
          <div className="space-y-4">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={[
                'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors',
                dragging
                  ? 'border-brand-600 bg-brand-50/50'
                  : 'border-line bg-canvas hover:border-slate-300',
              ].join(' ')}
            >
              <input
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={uploadMutation.isPending}
                onChange={handleFileInput}
                className="sr-only"
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-ink">
                {uploadMutation.isPending ? 'Inspecting spreadsheet columns…' : 'Drop your Excel (.xlsx) or CSV file here, or click to browse'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Any column layout supported · Automatic header matching · Up to 2,000 rows per batch
              </p>
            </label>
          </div>
        ) : null}

        {stage === 'map' && uploadData && mapping ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-brand-600" />
                <div>
                  <h2 className="text-sm font-semibold text-ink">{uploadData.batch.filename}</h2>
                  <p className="text-xs text-ink-muted">
                    {uploadData.batch.total_rows} row(s) detected · {uploadData.headers.length} columns
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetWizard}
                className="text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Choose another file
              </button>
            </div>

            {emailUnmapped ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  <strong>Billing Email is currently unmapped:</strong> Your invoices will still import cleanly into the ledger, and you can add client billing emails on customer profiles later before sending reminders.
                </span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {FIELD_DEFINITIONS.map((field) => (
                <div key={field.key} className="rounded-lg border border-line bg-canvas p-3.5">
                  <label
                    htmlFor={`map-${field.key}`}
                    className="flex items-center justify-between text-xs font-semibold text-ink"
                  >
                    <span>{field.label}</span>
                    <span className={field.required ? 'text-red-600' : 'text-ink-muted'}>
                      {field.required ? 'Required' : 'Optional'}
                    </span>
                  </label>
                  <select
                    id={`map-${field.key}`}
                    value={mapping[field.key] ?? ''}
                    onChange={(e) =>
                      setMapping((prev) =>
                        prev
                          ? { ...prev, [field.key]: e.target.value || null }
                          : prev
                      )
                    }
                    className="mt-2 block w-full rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
                  >
                    <option value="">— Do not import —</option>
                    {uploadData.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-ink-muted">{field.hint}</p>
                </div>
              ))}
            </div>

            {/* Raw Sample Rows Reference */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Uploaded File Preview (First {uploadData.sample_rows.length} Rows)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="min-w-full divide-y divide-line text-left text-xs">
                  <thead className="bg-canvas font-semibold text-ink-muted">
                    <tr>
                      {uploadData.headers.map((h) => (
                        <th key={h} className="whitespace-nowrap px-3 py-2">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {uploadData.sample_rows.map((row, idx) => (
                      <tr key={idx}>
                        {uploadData.headers.map((h) => (
                          <td key={h} className="whitespace-nowrap px-3 py-2 text-ink">
                            {row[h] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={resetWizard}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!requiredMapped || previewMutation.isPending}
                onClick={() => previewMutation.mutate()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {previewMutation.isPending ? 'Validating rows…' : 'Run Dry-Run Preview'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}

        {stage === 'preview' && previewData ? (
          <div className="space-y-5">
            {/* Validation Summary Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <div className="rounded-lg border border-line bg-canvas p-3.5">
                <div className="text-[11px] font-semibold uppercase text-ink-muted">Total Rows</div>
                <div className="font-financial mt-1 text-xl font-semibold text-ink">
                  {previewData.summary.total_rows}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="text-[11px] font-semibold uppercase text-emerald-800">Ready to Import</div>
                <div className="font-financial mt-1 text-xl font-semibold text-emerald-700">
                  {previewData.summary.valid_rows}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="text-[11px] font-semibold uppercase text-amber-800">Skipped Duplicates</div>
                <div className="font-financial mt-1 text-xl font-semibold text-amber-800">
                  {previewData.summary.skipped_rows}
                </div>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/70 p-3.5">
                <div className="text-[11px] font-semibold uppercase text-red-800">Validation Errors</div>
                <div className="font-financial mt-1 text-xl font-semibold text-red-700">
                  {previewData.summary.failed_rows}
                </div>
              </div>
              <div className="col-span-2 rounded-lg border border-line bg-canvas p-3.5 lg:col-span-1">
                <div className="text-[11px] font-semibold uppercase text-ink-muted">Quota Remaining</div>
                <div
                  className={`font-financial mt-1 text-xl font-semibold ${
                    previewData.summary.exceeds_quota ? 'text-red-700' : 'text-ink'
                  }`}
                >
                  {previewData.summary.active_quota_remaining}
                </div>
              </div>
            </div>

            {previewData.summary.exceeds_quota ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  This file contains <strong>{previewData.summary.valid_rows}</strong> valid invoices, which exceeds your remaining active invoice quota (
                  <strong>{previewData.summary.active_quota_remaining}</strong>). Reduce the file or upgrade your plan before committing.
                </span>
              </div>
            ) : null}

            {/* Issues / Warnings Report */}
            {previewData.errors.length > 0 ? (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Skipped &amp; Failed Rows ({previewData.errors.length})
                </h3>
                <div className="max-h-56 overflow-auto rounded-lg border border-line">
                  <table className="min-w-full divide-y divide-line text-left text-xs">
                    <thead className="sticky top-0 bg-canvas font-semibold text-ink-muted">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Field</th>
                        <th className="px-3 py-2">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {previewData.errors.map((issue, idx) => (
                        <tr key={`${issue.row}-${idx}`}>
                          <td className="whitespace-nowrap px-3 py-2 font-financial font-semibold text-ink">
                            Row {issue.row}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                issue.type === 'error'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {issue.type}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-ink-muted">{issue.field}</td>
                          <td className="px-3 py-2 text-ink">{issue.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {/* Valid Rows Preview */}
            {previewData.preview_rows.length > 0 ? (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Valid Invoices Preview (Showing {previewData.preview_rows.length} of {previewData.summary.valid_rows})
                </h3>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="min-w-full divide-y divide-line text-left text-xs">
                    <thead className="bg-canvas font-semibold text-ink-muted">
                      <tr>
                        <th className="px-3 py-2">Invoice #</th>
                        <th className="px-3 py-2">Customer</th>
                        <th className="px-3 py-2">Issue Date</th>
                        <th className="px-3 py-2">Due Date</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {previewData.preview_rows.map((row) => (
                        <tr key={row.row}>
                          <td className="whitespace-nowrap px-3 py-2 font-financial font-semibold text-brand-700">
                            {row.invoice_number}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-ink">{row.customer_name}</div>
                            {row.customer_email ? (
                              <div className="text-[11px] text-ink-muted">{row.customer_email}</div>
                            ) : (
                              <div className="text-[11px] text-amber-700">No billing email</div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-financial text-ink-muted">{row.issue_date}</td>
                          <td className="whitespace-nowrap px-3 py-2 font-financial text-ink-muted">{row.due_date}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-financial font-semibold text-ink">
                            {formatMoney(row.total_amount_display, row.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setStage('map')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Adjust Mapping
              </button>
              <button
                type="button"
                disabled={
                  previewData.summary.valid_rows === 0 ||
                  previewData.summary.exceeds_quota ||
                  commitMutation.isPending
                }
                onClick={() => commitMutation.mutate()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {commitMutation.isPending
                  ? 'Committing batch…'
                  : `Commit ${previewData.summary.valid_rows} Invoice(s)`}
              </button>
            </div>
          </div>
        ) : null}

        {stage === 'done' && committedBatch ? (
          <div className="flex flex-col items-center py-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-lg font-semibold text-ink">
              Imported {committedBatch.imported_rows ?? 0} invoice(s) successfully
            </h2>
            <p className="mt-1 max-w-md text-sm text-ink-muted">
              Batch <strong>#{committedBatch.id}</strong> ({committedBatch.filename}) is now in your ledger. No emails have been sent—next, review your cadence or scan overdue invoices in the AI Approval Inbox.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {cameFromOnboarding ? (
                <Link
                  to="/onboarding?step=collection_policy"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Continue Setup (Step 3 of 4)
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  to="/queue"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  <Sparkles className="h-4 w-4" />
                  Open AI Approval Inbox
                </Link>
              )}
              <Link
                to="/invoices"
                className="inline-flex min-h-10 items-center rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
              >
                View Invoices &amp; Ledger
              </Link>
              <button
                type="button"
                onClick={resetWizard}
                className="inline-flex min-h-10 items-center rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
              >
                Import Another File
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Import Batch History & Rollback Controls */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="border-b border-line px-5 py-3.5">
          <h2 className="text-sm font-semibold text-ink">Import History &amp; Atomic Rollback</h2>
          <p className="text-xs text-ink-muted">
            Committed batches can be reverted cleanly as long as no payments have been recorded against their invoices.
          </p>
        </div>

        {historyLoading ? (
          <div className="p-5 text-sm text-ink-muted">Loading batch history…</div>
        ) : batches && batches.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-line md:hidden">
              {batches.map((batch) => {
                const badge = BATCH_STATUS_STYLES[batch.status] ?? BATCH_STATUS_STYLES.pending;
                return (
                  <div key={batch.id} className="space-y-2.5 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-ink">{batch.filename}</div>
                        <div className="text-ink-muted">
                          Batch #{batch.id} · {batch.uploaded_by ?? 'System'}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.classes}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-ink-muted">
                      <span className="font-financial">
                        {batch.imported_rows ?? 0} imported · {batch.skipped_rows ?? 0} skipped · {batch.failed_rows ?? 0} failed
                      </span>
                    </div>
                    {batch.status === 'completed' ? (
                      <div className="pt-1">
                        {confirmRevertId === batch.id ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={revertMutation.isPending}
                              onClick={() => revertMutation.mutate(batch.id)}
                              className="rounded bg-red-600 px-3 py-1.5 font-semibold text-white"
                            >
                              Confirm Revert
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevertId(null)}
                              className="rounded border border-line px-3 py-1.5 font-semibold text-ink"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevertId(batch.id)}
                            className="inline-flex items-center gap-1 rounded border border-line px-2.5 py-1.5 font-semibold text-ink hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Revert Batch
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-5 py-3">Batch</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Rows (Imported / Skipped / Failed)</th>
                    <th className="px-5 py-3">Uploaded By</th>
                    <th className="px-5 py-3 text-right">Rollback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {batches.map((batch) => {
                    const badge = BATCH_STATUS_STYLES[batch.status] ?? BATCH_STATUS_STYLES.pending;
                    return (
                      <tr key={batch.id}>
                        <td className="px-5 py-3">
                          <div className="font-medium text-ink">{batch.filename}</div>
                          <div className="font-financial text-xs text-ink-muted">
                            #{batch.id} · {batch.created_at ? batch.created_at.slice(0, 10) : ''}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.classes}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 font-financial text-xs">
                          <span className="font-semibold text-emerald-700">{batch.imported_rows ?? 0}</span>
                          {' / '}
                          <span className="text-amber-700">{batch.skipped_rows ?? 0}</span>
                          {' / '}
                          <span className="text-red-700">{batch.failed_rows ?? 0}</span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-ink-muted">
                          {batch.uploaded_by ?? 'System'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          {batch.status === 'completed' ? (
                            confirmRevertId === batch.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={revertMutation.isPending}
                                  onClick={() => revertMutation.mutate(batch.id)}
                                  className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRevertId(null)}
                                  className="rounded border border-line px-2.5 py-1 text-xs font-semibold text-ink"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRevertId(batch.id)}
                                className="inline-flex items-center gap-1 rounded border border-line px-2.5 py-1 text-xs font-semibold text-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Revert
                              </button>
                            )
                          ) : (
                            <span className="text-xs text-ink-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-6 text-center text-sm text-ink-muted">
            No spreadsheet imports yet. Drop an Excel (.xlsx) or CSV file above to run your first dry-run preview.
          </div>
        )}
      </section>
    </div>
  );
}