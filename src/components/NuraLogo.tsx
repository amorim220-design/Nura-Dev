interface NuraLogoProps {
  compact?: boolean;
}

export function NuraLogo({ compact = false }: NuraLogoProps) {
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="7"
          fill="#0F1624"
          stroke="#263348"
          strokeWidth="1.5"
        />
        <path
          d="M9.5 22.5V9.5L22.5 22.5V9.5"
          stroke="#38BDF8"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="9.5" cy="9.5" r="1.75" fill="#22D3EE" />
        <circle cx="22.5" cy="22.5" r="1.75" fill="#22D3EE" />
      </svg>
      {!compact && (
        <div className="min-w-0">
          <span className="font-display text-[15px] font-bold tracking-tight text-slate-100 whitespace-nowrap block leading-none">
            NURA <span className="text-sky-400">DEV</span>
          </span>
        </div>
      )}
    </div>
  );
}
