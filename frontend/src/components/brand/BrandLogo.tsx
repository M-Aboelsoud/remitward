interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showSubtitle?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, { box: string; icon: string; title: string }> = {
  sm: { box: 'h-7 w-7 rounded-md', icon: 'h-4 w-4', title: 'text-sm' },
  md: { box: 'h-8 w-8 rounded-lg', icon: 'h-5 w-5', title: 'text-sm' },
  lg: { box: 'h-10 w-10 rounded-xl', icon: 'h-6 w-6', title: 'text-base' },
};

export function BrandLogo({
  size = 'md',
  showWordmark = true,
  showSubtitle = false,
  subtitle = 'Financial Operations',
  className = '',
}: BrandLogoProps) {
  const dims = SIZE_CLASSES[size];

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <div
        className={`flex shrink-0 items-center justify-center bg-brand-600 text-white shadow-xs ${dims.box}`}
        aria-hidden={showWordmark ? 'true' : undefined}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={dims.icon}
          role={showWordmark ? undefined : 'img'}
          aria-label={showWordmark ? undefined : 'RemitWard'}
        >
          {/* Protective Shield Frame */}
          <path
            d="M16 3.25L26.25 7.4V15.35C26.25 21.72 21.88 26.86 16 28.75C10.12 26.86 5.75 21.72 5.75 15.35V7.4L16 3.25Z"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Inbound Settlement Check / Cashflow Vector */}
          <path
            d="M11.25 16.35L14.5 19.6L21.1 12.6"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {showWordmark ? (
        <div className="leading-tight">
          <div className={`font-semibold tracking-tight text-ink ${dims.title}`}>
            Remit<span className="text-brand-600">Ward</span>
          </div>
          {showSubtitle ? (
            <div className="text-[11px] font-medium text-ink-muted">{subtitle}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}