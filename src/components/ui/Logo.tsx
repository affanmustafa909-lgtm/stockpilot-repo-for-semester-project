export function Logo({ light = false, size = 'md' }: { light?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const iconDim = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-hidden="true"
      >
        <rect
          width="36"
          height="36"
          rx="8"
          fill={light ? '#1E293B' : '#0F172A'}
        />
        <path
          d="M18 7L27 12.2V23.8L18 29L9 23.8V12.2L18 7Z"
          stroke="#10B981"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M9 12.2L18 17.4L27 12.2M18 17.4V29"
          stroke="#10B981"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`font-display font-bold tracking-tight whitespace-nowrap ${textSize} ${
          light ? 'text-white' : 'text-slate-900'
        }`}
      >
        StockPilot
      </span>
    </div>
  );
}
