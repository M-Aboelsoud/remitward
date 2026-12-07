interface MilestonePlaceholderProps {
  title: string;
  milestone: string;
  description: string;
}

export function MilestonePlaceholderPage({ title, milestone, description }: MilestonePlaceholderProps) {
  return (
    <div className="rounded-xl border border-line bg-surface p-6 shadow-xs sm:p-8">
      <span className="inline-flex rounded-md bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
        Scheduled for {milestone}
      </span>
      <h1 className="mt-3 text-xl font-semibold text-ink">{title}</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{description}</p>
    </div>
  );
}