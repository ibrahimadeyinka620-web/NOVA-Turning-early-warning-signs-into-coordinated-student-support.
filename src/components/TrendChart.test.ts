import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSegmentedPath,
  computeTrendYAxisScale,
  getTrendYCoordinate,
  TrendPoint,
} from './TrendChart';

const PAD_TOP = 28;
const CHART_H = 158; // height 220 - padTop 28 - padBottom 34

test('Retains 50%–100% scale when all relevant values and baselines are >= 50%', () => {
  const data: TrendPoint[] = [
    { period: 'P1', avgAttendance: 95, avgAcademic: 82 },
    { period: 'P2', avgAttendance: 88, avgAcademic: 54 },
  ];

  const scale = computeTrendYAxisScale({
    data,
    mode: 'combined',
    baselineAttendance: 95,
    baselineAcademic: 78,
  });

  assert.equal(scale.yMin, 50);
  assert.equal(scale.yMax, 100);
  assert.deepEqual(scale.yTicks, [50, 60, 70, 80, 90, 100]);

  const y54 = getTrendYCoordinate(54, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y50 = getTrendYCoordinate(50, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y100 = getTrendYCoordinate(100, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  assert.ok(y54 < y50 && y54 > y100);
});

test('Expands Y-axis for 35% and plots 35% strictly between 30% and 50%', () => {
  const data: TrendPoint[] = [
    { period: 'P1', avgAttendance: 90, avgAcademic: 75 },
    { period: 'P2', avgAttendance: 85, avgAcademic: 35 },
  ];

  const scale = computeTrendYAxisScale({
    data,
    mode: 'academic',
    baselineAcademic: 75,
  });

  assert.equal(scale.yMin, 30);
  assert.equal(scale.yMax, 100);
  assert.deepEqual(scale.yTicks, [30, 40, 50, 60, 70, 80, 90, 100]);

  const y30 = getTrendYCoordinate(30, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y35 = getTrendYCoordinate(35, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y50 = getTrendYCoordinate(50, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  assert.ok(y35 > y50 && y35 < y30, '35% must plot below 50% and above 30%');
});

test('Expands Y-axis for 20% and plots 20% at the 20% floor rather than 50%', () => {
  const data: TrendPoint[] = [
    { period: 'P1', avgAttendance: 80, avgAcademic: 70 },
    { period: 'P2', avgAttendance: 20, avgAcademic: 68 },
  ];

  const scale = computeTrendYAxisScale({
    data,
    mode: 'attendance',
    baselineAttendance: 80,
  });

  assert.equal(scale.yMin, 20);
  assert.deepEqual(scale.yTicks, [20, 40, 60, 80, 100]);

  const y20 = getTrendYCoordinate(20, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y50 = getTrendYCoordinate(50, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  assert.equal(y20, PAD_TOP + CHART_H);
  assert.ok(y20 > y50, '20% must sit strictly lower on screen than 50%');
});

test('Displays 0% without clipping and maps 0%, 50%, and 100% proportionally', () => {
  const data: TrendPoint[] = [
    { period: 'P1', avgAttendance: 100, avgAcademic: 50 },
    { period: 'P2', avgAttendance: 0, avgAcademic: 0 },
  ];

  const scale = computeTrendYAxisScale({ data, mode: 'combined' });
  assert.equal(scale.yMin, 0);
  assert.equal(scale.yMax, 100);
  assert.deepEqual(scale.yTicks, [0, 20, 40, 60, 80, 100]);

  const y0 = getTrendYCoordinate(0, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y50 = getTrendYCoordinate(50, scale.yMin, scale.yMax, PAD_TOP, CHART_H);
  const y100 = getTrendYCoordinate(100, scale.yMin, scale.yMax, PAD_TOP, CHART_H);

  assert.equal(y0, PAD_TOP + CHART_H);
  assert.equal(y100, PAD_TOP);
  assert.equal(y50, PAD_TOP + CHART_H / 2);
});

test('Missing values (null) stay as path gaps and do not force Y-axis down to 0%', () => {
  const data: TrendPoint[] = [
    { period: 'P1', avgAttendance: 95, avgAcademic: 80 },
    { period: 'P2', avgAttendance: null, avgAcademic: null },
    { period: 'P3', avgAttendance: 90, avgAcademic: 78 },
  ];

  const scale = computeTrendYAxisScale({ data, mode: 'attendance' });
  assert.equal(scale.yMin, 50);

  const path = computeSegmentedPath(
    data.map((d) => d.avgAttendance),
    (i) => 48 + i * 100,
    (v) => getTrendYCoordinate(v, scale.yMin, scale.yMax, PAD_TOP, CHART_H)
  );

  // Two separate M segments (broken across null), zero drops to 0%
  assert.equal((path.match(/\bM\b/g) ?? []).length, 2);
});

test('Includes relevant baseline reference lines in scale range and ignores inactive mode series', () => {
  const data: TrendPoint[] = [
    { period: 'P1', avgAttendance: 30, avgAcademic: 65 },
    { period: 'P2', avgAttendance: 35, avgAcademic: 62 },
  ];

  // Academic-only chart ignores low attendance (30%) yet expands for low academic baseline (44%)
  const academicScale = computeTrendYAxisScale({
    data,
    mode: 'academic',
    baselineAttendance: 25,
    baselineAcademic: 44,
  });
  assert.equal(academicScale.yMin, 40);

  const yBaseline = getTrendYCoordinate(
    44,
    academicScale.yMin,
    academicScale.yMax,
    PAD_TOP,
    CHART_H
  );
  const y62 = getTrendYCoordinate(
    62,
    academicScale.yMin,
    academicScale.yMax,
    PAD_TOP,
    CHART_H
  );
  assert.ok(yBaseline > y62);
});
