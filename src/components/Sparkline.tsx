import React from 'react';

export const Sparkline: React.FC<{
  values: number[];
  color?: string;
  width?: number;
  height?: number;
  label: string;
  format?: (v: number) => string;
  lowerIsBetter?: boolean;
}> = ({
  values,
  color = '#38bdf8',
  width = 88,
  height = 24,
  label,
  format = (v) => v.toFixed(0),
  lowerIsBetter = false,
}) => {
  if (values.length < 2) {
    return (
      <span
        className="inline-flex items-center justify-center text-[10px] text-slate-500"
        style={{ width, height }}
        aria-label={`${label}: collecting samples`}
      >
        —
      </span>
    );
  }

  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = Math.max(1e-4, max - min);
  const pad = 2;
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const first = values[0];
  const last = values[values.length - 1];
  const delta = last - first;
  const improving = lowerIsBetter ? delta < -0.1 : delta > 0.1;
  const worsening = lowerIsBetter ? delta > 0.1 : delta < -0.1;
  const stroke = improving ? '#22c55e' : worsening ? '#f59e0b' : color;
  const lastPt = pts[pts.length - 1].split(',');
  const fillPts = `${pad},${height - pad} ${pts.join(' ')} ${width - pad},${height - pad}`;
  const gradId = `spk-${label.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <span
      className="inline-flex items-center gap-1.5"
      title={`${label}: ${format(first)} → ${format(last)} (min ${format(min)}, max ${format(max)})`}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="shrink-0 overflow-visible"
        role="img"
        aria-label={`${label} trend from ${format(first)} to ${format(last)}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={fillPts} fill={`url(#${gradId})`} />
        <polyline
          points={pts.join(' ')}
          fill="none"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={lastPt[0]} cy={lastPt[1]} r="2" fill={stroke} />
      </svg>
    </span>
  );
};
