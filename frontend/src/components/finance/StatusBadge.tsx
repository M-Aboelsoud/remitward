import type { InvoiceStatus } from '../../types/api';

const STATUS_STYLES: Record<InvoiceStatus, { label: string; classes: string }> = {
  draft: { label: 'Draft', classes: 'bg-slate-100 text-slate-700 border-slate-200' },
  open: { label: 'Open', classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  partially_paid: { label: 'Partial', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  paid: { label: 'Paid', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  overdue: { label: 'Overdue', classes: 'bg-red-50 text-red-700 border-red-200' },
  disputed: { label: 'Disputed', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  cancelled: { label: 'Cancelled', classes: 'bg-slate-100 text-slate-500 border-slate-200' },
  written_off: { label: 'Written Off', classes: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.open;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${style.classes}`}
    >
      {style.label}
    </span>
  );
}