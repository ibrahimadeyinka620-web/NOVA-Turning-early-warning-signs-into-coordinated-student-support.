import React from 'react';

export interface TrendPoint {
  period: string;
  avgAttendance: number | null;
  avgAcademic: number | null;
}

export interface TrendChartProps {
  data: TrendPoint[];
  mode?: 'combined' | 'attendance' | 'academic';
  attendanceLabel?: string;
  academicLabel?: string;
  baselineAttendance?: number | null;
  baselineAcademic?: number | null;
  compact?: boolean;
}

export interface TrendYAxisScale {
  yMin: number;
  yMax: number;
  yTicks: number[];
}

export function computeTrendYAxisScale(params: {
  data: TrendPoint[];
  mode?: 'combined' | 'attendance' | 'academic';
  baselineAttendance?: number | null;
  baselineAcademic?: number | null;
}): TrendYAxisScale {
  const {
    data,
    mode = 'combined',
    baselineAttendance,
    baselineAcademic,
  } = params;

  const showAttendance = mode === 'combined' || mode === 'attendance';
  const showAcademic = mode === 'combined' || mode === 'academic';

  const values: number[] = [];
  for (const pt of data) {
    if (
      showAttendance &&
      typeof pt.avgAttendance === 'number' &&
      Number.isFinite(pt.avgAttendance)
    ) {
      values.push(pt.avgAttendance);
    }
    if (
      showAcademic &&
      typeof pt.avgAcademic === 'number' &&
      Number.isFinite(pt.avgAcademic)
    ) {
      values.push(pt.avgAcademic);
    }
  }

  if (
    showAttendance &&
    typeof baselineAttendance === 'number' &&
    Number.isFinite(baselineAttendance)
  ) {
    values.push(baselineAttendance);
  }
  if (
    showAcademic &&
    typeof baselineAcademic === 'number' &&
    Number.isFinite(baselineAcademic)
  ) {
    values.push(baselineAcademic);
  }

  const minVal = values.length > 0 ? Math.min(...values) : 50;
  let yMin = 50;
  if (minVal < 50) {
    const floored = Math.max(0, Math.floor(minVal / 10) * 10);
    yMin = floored < 20 ? 0 : floored;
  }

  const yMax = 100;
  const step = yMin <= 20 ? 20 : 10;
  const yTicks: number[] = [];
  for (let tick = yMin; tick <= yMax; tick += step) {
    yTicks.push(tick);
  }

  return { yMin, yMax, yTicks };
}

export function getTrendYCoordinate(
  val: number,
  yMin: number,
  yMax: number,
  padTop: number,
  chartH: number
): number {
  const clamped = Math.max(yMin, Math.min(yMax, val));
  return padTop + ((yMax - clamped) / (yMax - yMin)) * chartH;
}

export function computeSegmentedPath(
  values: Array<number | null>,
  getX: (index: number) => number,
  getY: (val: number) => number
): string {
  let dStr = '';
  let started = false;
  values.forEach((val, idx) => {
    if (val === null) {
      started = false;
      return;
    }
    const cmd = started ? 'L' : 'M';
    dStr += `${dStr ? ' ' : ''}${cmd} ${getX(idx).toFixed(1)} ${getY(val).toFixed(1)}`;
    started = true;
  });
  return dStr;
}

function computeAreaSegments(
  values: Array<number | null>,
  getX: (index: number) => number,
  getY: (val: number) => number,
  baseY: number
): string[] {
  const paths: string[] = [];
  let currentPoints: Array<{ x: number; y: number }> = [];

  const flush = () => {
    if (currentPoints.length >= 2) {
      const first = currentPoints[0];
      const last = currentPoints[currentPoints.length - 1];
      const line = currentPoints
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      paths.push(`${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`);
    }
    currentPoints = [];
  };

  values.forEach((val, idx) => {
    if (val === null) {
      flush();
      return;
    }
    currentPoints.push({ x: getX(idx), y: getY(val) });
  });
  flush();
  return paths;
}

export const TrendChart: React.FC<TrendChartProps> = ({
  data,
  mode = 'combined',
  attendanceLabel = 'Attendance Rate',
  academicLabel = 'Assessment Score',
  baselineAttendance,
  baselineAcademic,
  compact = false,
}) => {
  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[#E2E8E7] bg-[#F6F8F7] text-sm text-[#526376]">
        No trend data available.
      </div>
    );
  }

  const width = 580;
  const height = compact ? 185 : 220;
  const padLeft = 52;
  const padRight = 24;
  const plotPadX = 18;
  const padTop = 30;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const innerW = chartW - plotPadX * 2;
  const chartH = height - padTop - padBottom;
  const baseY = padTop + chartH;

  const { yMin, yMax, yTicks } = computeTrendYAxisScale({
    data,
    mode,
    baselineAttendance,
    baselineAcademic,
  });

  const getX = (index: number) => {
    if (data.length === 1) return padLeft + chartW / 2;
    return padLeft + plotPadX + (index / (data.length - 1)) * innerW;
  };

  const getY = (val: number) =>
    getTrendYCoordinate(val, yMin, yMax, padTop, chartH);

  const showAttendance = mode === 'combined' || mode === 'attendance';
  const showAcademic = mode === 'combined' || mode === 'academic';

  const attValues = data.map((d) => d.avgAttendance);
  const acadValues = data.map((d) => d.avgAcademic);

  const attendancePath = showAttendance
    ? computeSegmentedPath(attValues, getX, getY)
    : '';
  const academicPath = showAcademic
    ? computeSegmentedPath(acadValues, getX, getY)
    : '';

  const attendanceAreas = showAttendance
    ? computeAreaSegments(attValues, getX, getY, baseY)
    : [];
  const academicAreas = showAcademic
    ? computeAreaSegments(acadValues, getX, getY, baseY)
    : [];

  // Unique safe gradient IDs per mode
  const attGradId = `nova-att-fill-${mode}-${compact ? 'c' : 'f'}`;
  const acadGradId = `nova-acad-fill-${mode}-${compact ? 'c' : 'f'}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#526376]">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          {showAttendance && (
            <span className="flex items-center gap-1.5 font-medium text-[#0B1D36] whitespace-nowrap">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[#1D4ED8]"
                aria-hidden="true"
              />
              {attendanceLabel}
            </span>
          )}
          {showAcademic && (
            <span className="flex items-center gap-1.5 font-medium text-[#0F766E] whitespace-nowrap">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[#0D9488]"
                aria-hidden="true"
              />
              {academicLabel}
            </span>
          )}
          {(baselineAttendance !== null && baselineAttendance !== undefined && showAttendance) ||
          (baselineAcademic !== null && baselineAcademic !== undefined && showAcademic) ? (
            <span className="flex items-center gap-1.5 text-[#526376] whitespace-nowrap">
              <span
                className="inline-block h-0 w-3.5 border-t border-dashed border-slate-400"
                aria-hidden="true"
              />
              Baseline
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-[#526376] tabular-nums whitespace-nowrap">
          {yMin}%–{yMax}%
        </span>
      </div>

      <div className="w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${
            mode === 'attendance'
              ? 'Attendance'
              : mode === 'academic'
                ? 'Academic performance'
                : 'Attendance and academic performance'
          } trend chart`}
          className="h-auto w-full overflow-visible"
        >
          <defs>
            <linearGradient id={attGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id={acadGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0D9488" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0D9488" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E5ECEB"
                  strokeWidth="1"
                  strokeDasharray={tick === yMin ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#64748B] text-[11px]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {attendanceAreas.map((d, i) => (
            <path key={`aa-${i}`} d={d} fill={`url(#${attGradId})`} />
          ))}
          {academicAreas.map((d, i) => (
            <path key={`ca-${i}`} d={d} fill={`url(#${acadGradId})`} />
          ))}

          {showAttendance &&
            baselineAttendance !== null &&
            baselineAttendance !== undefined && (
              <line
                x1={padLeft}
                y1={getY(baselineAttendance)}
                x2={width - padRight}
                y2={getY(baselineAttendance)}
                stroke="#1D4ED8"
                strokeOpacity="0.45"
                strokeDasharray="5 4"
                strokeWidth="1.5"
              />
            )}

          {showAcademic &&
            baselineAcademic !== null &&
            baselineAcademic !== undefined && (
              <line
                x1={padLeft}
                y1={getY(baselineAcademic)}
                x2={width - padRight}
                y2={getY(baselineAcademic)}
                stroke="#0D9488"
                strokeOpacity="0.5"
                strokeDasharray="5 4"
                strokeWidth="1.5"
              />
            )}

          {attendancePath && (
            <path
              d={attendancePath}
              fill="none"
              stroke="#1D4ED8"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {academicPath && (
            <path
              d={academicPath}
              fill="none"
              stroke="#0D9488"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {data.map((point, idx) => {
            const x = getX(idx);
            const isLast = idx === data.length - 1;
            return (
              <g key={point.period}>
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-[#526376] text-[11px]"
                >
                  {point.period}
                </text>

                {showAttendance && point.avgAttendance !== null && (
                  <>
                    {isLast && (
                      <circle
                        cx={x}
                        cy={getY(point.avgAttendance)}
                        r="8"
                        fill="#1D4ED8"
                        fillOpacity="0.12"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={getY(point.avgAttendance)}
                      r={isLast ? '4.5' : '4'}
                      fill={isLast ? '#1D4ED8' : '#FFFFFF'}
                      stroke="#1D4ED8"
                      strokeWidth="2.25"
                    />
                    <text
                      x={x}
                      y={getY(point.avgAttendance) - 11}
                      textAnchor="middle"
                      className="fill-[#0B1D36] text-[10px] font-semibold"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {point.avgAttendance}%
                    </text>
                  </>
                )}

                {showAcademic && point.avgAcademic !== null && (
                  <>
                    {isLast && (
                      <circle
                        cx={x}
                        cy={getY(point.avgAcademic)}
                        r="8"
                        fill="#0D9488"
                        fillOpacity="0.14"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={getY(point.avgAcademic)}
                      r={isLast ? '4.5' : '4'}
                      fill={isLast ? '#0D9488' : '#FFFFFF'}
                      stroke="#0D9488"
                      strokeWidth="2.25"
                    />
                    <text
                      x={x}
                      y={
                        getY(point.avgAcademic) +
                        (mode === 'combined' ? 17 : -11)
                      }
                      textAnchor="middle"
                      className="fill-[#0F766E] text-[10px] font-semibold"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {point.avgAcademic}%
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
