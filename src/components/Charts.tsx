import React from 'react';

interface Series {
  label: string;
  color: string;
  values: number[];
}

export const LineChart: React.FC<{
  series: Series[];
  height?: number;
  unit?: string;
  emptyText?: string;
}> = ({ series, height = 180, unit = '', emptyText = 'Waiting for simulation samples…' }) => {
  const maxLen = Math.max(0, ...series.map((s) => s.values.length));
  if (maxLen < 2) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-[#1e2c42] bg-[#0d1420] text-xs text-slate-400"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  let maxVal = 1;
  for (const s of series) {
    for (const v of s.values) {
      if (v > maxVal) maxVal = v;
    }
  }
  maxVal *= 1.1;

  const w = 640;
  const h = height;
  const padL = 44;
  const padR = 14;
  const padT = 12;
  const padB = 20;
  const iw = w - padL - padR;
  const ih = h - padT - padB;

  const toX = (i: number, len: number) => padL + (i / Math.max(1, len - 1)) * iw;
  const toY = (v: number) => padT + ih - (Math.max(0, v) / maxVal) * ih;

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full overflow-visible"
        style={{ height }}
      >
        {ticks.map((t) => {
          const y = padT + ih - t * ih;
          const val = maxVal * t;
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="#1d2a3f"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="#64748b"
                className="font-mono tabular-nums"
              >
                {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : Math.round(val)}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = s.values
            .map((v, i) => `${toX(i, s.values.length).toFixed(1)},${toY(v).toFixed(1)}`)
            .join(' ');
          return (
            <polyline
              key={s.label}
              points={pts}
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        {series.map((s) => {
          const last = s.values[s.values.length - 1] ?? 0;
          return (
            <div key={s.label} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-xs"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.label}:</span>
              <span className="font-mono tabular-nums text-slate-200">
                {last.toFixed(1)}
                {unit}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const UtilBar: React.FC<{
  label: string;
  pct: number;
  detail?: string;
  color?: string;
}> = ({ label, pct, detail, color }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const barColor =
    color ??
    (clamped > 85 ? '#ef4444' : clamped > 68 ? '#f59e0b' : '#38bdf8');
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono tabular-nums text-slate-100">
          {clamped.toFixed(1)}%
          {detail ? <span className="ml-2 text-[11px] text-slate-400">{detail}</span> : null}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-xs bg-[#182334]">
        <div
          className="h-full transition-all duration-200"
          style={{ width: `${clamped}%`, backgroundColor: barColor }}
        />
      </div>
    </div>
  );
};

export const MiniBarComparison: React.FC<{
  items: { label: string; value: number; color: string; display: string }[];
}> = ({ items }) => {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2">
      {items.map((item) => (
        <div key={item.label} className="space-y-1">
          <div className="flex items-baseline justify-between text-xs">
            <span className="truncate text-slate-300">{item.label}</span>
            <span className="font-mono tabular-nums text-slate-100">{item.display}</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-xs bg-[#182334]">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.max(2, (item.value / maxVal) * 100)}%`,
                backgroundColor: item.color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};
