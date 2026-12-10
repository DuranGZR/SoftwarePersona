interface ScoreRingProps {
  percent: number;
  size?: number;
  label?: string;
}

export function ScoreRing({ percent, size = 44, label }: ScoreRingProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const stroke = 3;
  const radius = (size - stroke * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      {label && (
        <span className="text-[10px] leading-tight text-right uppercase tracking-wider text-white/75 font-mono max-w-[46px]">
          {label}
        </span>
      )}
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="rgba(0,0,0,0.45)"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#ffffff"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300 ease-out"
          />
        </svg>
        <span className="absolute text-[11px] font-mono font-semibold text-white tabular-nums">
          {clamped}
          <span className="text-[8px] opacity-75">%</span>
        </span>
      </div>
    </div>
  );
}
