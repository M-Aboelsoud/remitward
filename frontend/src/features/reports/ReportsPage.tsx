import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { apiClient } from '../../api/client';
import type {
  CustomerListItem,
  CustomerStatementResponse,
  MonthlyReportResponse,
} from '../../types/api';
import { formatMoney } from '../../utils/format';
import { useAuth } from '../auth/authContext';

export function ReportsPage() {
  const { activeOrganization } = useAuth();
  const [months, setMonths] = useState<6 | 12 | 24>(12);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Customer Statement controls
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { data: report, isLoading: reportLoading } = useQuery({
    queryKey: ['reports-monthly', activeOrganization?.id, months],
    queryFn: async () => {
      const res = await apiClient.get<MonthlyReportResponse>('/reports/monthly-summary', {
        params: { months },
      });
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: customers } = useQuery({
    queryKey: ['customers-for-statements', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: CustomerListItem[] }>('/customers', {
        params: { per_page: 100 },
      });
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: statement, isLoading: statementLoading } = useQuery({
    queryKey: ['customer-statement', activeOrganization?.id, selectedCustomerId, fromDate, toDate],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      const res = await apiClient.get<CustomerStatementResponse>(
        `/reports/customers/${selectedCustomerId}/statement`,
        { params }
      );
      return res.data;
    },
    enabled: Boolean(activeOrganization && selectedCustomerId),
  });

  const handleDownloadAgingCsv = async () => {
    setExportingCsv(true);
    try {
      const res = await apiClient.get<Blob>('/reports/export/aging-csv', {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `remitward-ar-aging-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  const currency = report?.currency ?? 'USD';

  const handlePrintStatement = () => {
  if (!statement) return;
  const previousTitle = document.title;
  const safeCompany = statement.customer.company_name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  document.title = `Statement_${safeCompany}_${statement.generated_at}`;
  window.print();
  document.title = previousTitle;
};

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Reports &amp; Customer Statements
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Historical monthly collections performance, accountant AR aging exports, and printable client statements.
          </p>
        </div>

        <button
          type="button"
          disabled={exportingCsv}
          onClick={() => {
            void handleDownloadAgingCsv();
          }}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-50 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5 text-brand-600" />
          {exportingCsv ? 'Exporting CSV…' : 'Export AR Aging CSV'}
        </button>
      </div>

      {/* Historical Monthly Rollup */}
      <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Invoiced vs. Collected History</h2>
            <p className="text-xs text-ink-muted">
              {report ? `${report.period_start} to ${report.period_end}` : 'Exact ledger totals'}
            </p>
          </div>

          <div className="flex rounded-md border border-line bg-canvas p-0.5 text-xs font-semibold">
            {([6, 12, 24] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMonths(m)}
                className={`rounded px-3 py-1 transition-colors ${
                  months === m ? 'bg-surface text-brand-700 shadow-2xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>
        </div>

        {/* Period Totals */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-line bg-canvas p-3.5">
            <div className="text-[11px] font-semibold uppercase text-ink-muted">Period Invoiced</div>
            <div className="font-financial mt-1 text-lg font-semibold text-ink">
              {reportLoading || !report ? '—' : formatMoney(report.totals.invoiced_amount, currency)}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3.5">
            <div className="text-[11px] font-semibold uppercase text-ink-muted">Period Collected</div>
            <div className="font-financial mt-1 text-lg font-semibold text-emerald-700">
              {reportLoading || !report ? '—' : formatMoney(report.totals.collected_amount, currency)}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3.5">
            <div className="text-[11px] font-semibold uppercase text-ink-muted">Collection Efficiency</div>
            <div className="font-financial mt-1 text-lg font-semibold text-brand-700">
              {reportLoading || !report ? '—' : `${report.totals.collection_rate_percent}%`}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3.5">
            <div className="text-[11px] font-semibold uppercase text-ink-muted">Current Open Balance</div>
            <div className="font-financial mt-1 text-lg font-semibold text-ink">
              {reportLoading || !report ? '—' : formatMoney(report.totals.current_outstanding, currency)}
            </div>
          </div>
        </div>

        {/* Monthly Breakdown Table */}
        {report && report.series.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="min-w-full divide-y divide-line text-left text-xs">
              <thead className="bg-canvas font-semibold uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5 text-right">Invoiced</th>
                  <th className="px-4 py-2.5 text-right">Collected</th>
                  <th className="px-4 py-2.5 text-right">Net Variance</th>
                  <th className="px-4 py-2.5 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {report.series
                  .slice()
                  .reverse()
                  .map((row) => (
                    <tr key={row.month}>
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-ink">
                        {row.label}{' '}
                        <span className="text-ink-muted">
                          ({row.invoice_count} inv · {row.payment_count} pmt)
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-financial text-ink">
                        {formatMoney(row.invoiced_amount, currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-financial font-semibold text-emerald-700">
                        {formatMoney(row.collected_amount, currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-financial text-ink-muted">
                        {formatMoney(row.net_gap, currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-financial font-semibold text-ink">
                        {row.collection_rate_percent}%
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {/* Customer Statement of Account Generator */}
      <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs print:border-0 print:p-0 print:shadow-none">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-brand-600" />
              <h2 className="text-sm font-semibold text-ink">Customer Statement of Account</h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Generate a chronological running-balance statement ready to print or save as PDF for client AP teams.
            </p>
          </div>

          {statement ? (
            <button
              type="button"
              onClick={handlePrintStatement}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          ) : null}
        </div>

        {/* Selector Controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 print:hidden">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Select Customer
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
            >
              <option value="">Choose a B2B customer…</option>
              {(customers ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name} ({c.currency})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              From Date (Optional)
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="font-financial mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              To Date (Optional)
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="font-financial mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Rendered Statement Document */}
        {statementLoading ? (
          <div className="py-6 text-xs text-ink-muted">Building customer statement…</div>
        ) : statement ? (
          <div className="space-y-5 rounded-lg border border-line bg-white p-5 sm:p-6 print:border-0 print:p-0">
            {/* Statement Letterhead */}
            <div className="flex flex-col justify-between gap-4 border-b border-line pb-4 sm:flex-row sm:items-start print:flex-row print:items-start">
              <div className="flex items-start gap-3">
                {statement.organization.logo_url ? (
                  <img
                    src={statement.organization.logo_url}
                    alt={statement.organization.name}
                    className="h-12 w-12 rounded border border-line object-contain p-1"
                  />
                ) : null}
                <div>
                  <div className="text-base font-bold text-ink">{statement.organization.name}</div>
                  {statement.organization.tax_id ? (
                    <div className="font-financial text-xs text-ink-muted">
                      Tax / CR: {statement.organization.tax_id}
                    </div>
                  ) : null}
                  {statement.organization.reply_to_email ? (
                    <div className="text-xs text-ink-muted">{statement.organization.reply_to_email}</div>
                  ) : null}
                </div>
              </div>

              <div className="text-left sm:text-right">
                <div className="text-sm font-bold uppercase tracking-wide text-brand-700">
                  Statement of Account
                </div>
                <div className="font-financial text-xs text-ink-muted">
                  Statement Date: {statement.generated_at}
                </div>
                <div className="mt-2 text-xs font-semibold text-ink">
                  Bill To: {statement.customer.company_name}
                </div>
                {statement.customer.email ? (
                  <div className="text-xs text-ink-muted">{statement.customer.email}</div>
                ) : null}
              </div>
            </div>

            {/* Balance Strip */}
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-canvas p-3.5 sm:grid-cols-4 print:grid-cols-4">
              <div>
                <div className="text-[10px] font-semibold uppercase text-ink-muted">Opening Balance</div>
                <div className="font-financial mt-0.5 text-sm font-semibold text-ink">
                  {formatMoney(statement.summary.opening_balance, statement.summary.currency)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-ink-muted">Invoiced</div>
                <div className="font-financial mt-0.5 text-sm font-semibold text-ink">
                  {formatMoney(statement.summary.total_invoiced, statement.summary.currency)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-ink-muted">Payments Applied</div>
                <div className="font-financial mt-0.5 text-sm font-semibold text-emerald-700">
                  {formatMoney(statement.summary.total_paid, statement.summary.currency)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-ink-muted">Balance Due</div>
                <div className="font-financial mt-0.5 text-sm font-bold text-ink">
                  {formatMoney(statement.summary.closing_balance, statement.summary.currency)}
                </div>
              </div>
            </div>

            {/* Running Balance Table */}
         {statement.entries.length > 0 ? (
           <div className="overflow-x-auto rounded-lg border border-line print:overflow-visible">
             <table className="w-full min-w-[640px] table-fixed divide-y divide-line text-left text-xs print:min-w-0 print:text-[10px]">
               <colgroup>
                 <col className="w-[13%]" />
                 <col className="w-[16%]" />
                 <col className="w-[32%]" />
                 <col className="w-[13%]" />
                 <col className="w-[13%]" />
                 <col className="w-[13%]" />
               </colgroup>
               <thead className="bg-canvas font-semibold uppercase tracking-wide text-ink-muted print:table-header-group">
                 <tr>
                   <th className="px-3 py-2.5 print:px-2 print:py-1.5">Date</th>
                   <th className="px-3 py-2.5 print:px-2 print:py-1.5">Reference</th>
                   <th className="px-3 py-2.5 print:px-2 print:py-1.5">Description</th>
                   <th className="px-3 py-2.5 text-right print:px-2 print:py-1.5">Charges</th>
                   <th className="px-3 py-2.5 text-right print:px-2 print:py-1.5">Credits</th>
                   <th className="px-3 py-2.5 text-right print:px-2 print:py-1.5">Balance</th>
                 </tr>
               </thead>
               <tbody className="divide-y divide-line">
                 {statement.entries.map((entry, idx) => (
                   <tr key={`${entry.reference}-${idx}`} className="break-inside-avoid">
                     <td className="whitespace-nowrap px-3 py-2 font-financial text-ink-muted print:px-2 print:py-1.5">
                       {entry.date}
                     </td>
                     <td className="break-words px-3 py-2 font-financial font-semibold text-ink print:px-2 print:py-1.5">
                       {entry.reference}
                     </td>
                     <td className="break-words px-3 py-2 text-ink print:px-2 print:py-1.5">
                       {entry.description}
                     </td>
                     <td className="whitespace-nowrap px-3 py-2 text-right font-financial text-ink print:px-2 print:py-1.5">
                       {Number(entry.debit) > 0 ? formatMoney(entry.debit, statement.summary.currency) : '—'}
                     </td>
                     <td className="whitespace-nowrap px-3 py-2 text-right font-financial text-emerald-700 print:px-2 print:py-1.5">
                       {Number(entry.credit) > 0 ? formatMoney(entry.credit, statement.summary.currency) : '—'}
                     </td>
                     <td className="whitespace-nowrap px-3 py-2 text-right font-financial font-semibold text-ink print:px-2 print:py-1.5">
                       {formatMoney(entry.running_balance, statement.summary.currency)}
                     </td>
                   </tr>
                 ))}
               </tbody>
             </table>
           </div>
         ) : (
           <p className="text-xs text-ink-muted">No ledger activity recorded in the selected date range.</p>
         )}

            {/* Settlement Footer */}
            {statement.organization.payment_instructions || statement.organization.payment_link ? (
              <div className="rounded-lg border border-line bg-canvas p-3.5 text-xs">
                <div className="font-semibold text-ink">Remittance &amp; Payment Instructions</div>
                {statement.organization.payment_instructions ? (
                  <p className="mt-1 whitespace-pre-wrap text-ink-muted">
                    {statement.organization.payment_instructions}
                  </p>
                ) : null}
                {statement.organization.payment_link ? (
                  <p className="mt-1 font-medium text-brand-700">
                    Online Payment Portal: {statement.organization.payment_link}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-line bg-canvas p-6 text-center text-xs text-ink-muted">
            Select a customer above to preview and print their Statement of Account.
          </div>
        )}
      </section>
    </div>
  );
}