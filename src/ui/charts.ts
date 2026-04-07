// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — Terminal Chart Rendering
// ASCII charts with color overlays using asciichart
// ─────────────────────────────────────────────────────────────────────────────

import * as asciichart from 'asciichart';
import { Colors, Layout, BoxChars } from './theme';
import { getChalk } from './esm-loader';

// ── Types ────────────────────────────────────────────────────────────────────

export interface LossHistory {
  trainLoss: number[];
  valLoss?: number[];
  epochs?: number[];
}

export interface ChartSeries {
  values: number[];
  label: string;
  color?: string;
}

// ── ANSI color sequences for asciichart ──────────────────────────────────────

/**
 * Convert a hex color to an ANSI 256-color escape sequence.
 * asciichart expects raw ANSI escape strings for its `colors` config.
 */
function hexToAnsi256(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);

  // Check grayscale
  if (r === g && g === b) {
    if (r < 8) return 16;
    if (r > 248) return 231;
    return Math.round((r - 8) / 247 * 24) + 232;
  }

  // Map to 6x6x6 cube
  const ri = Math.round(r / 255 * 5);
  const gi = Math.round(g / 255 * 5);
  const bi = Math.round(b / 255 * 5);
  return 16 + 36 * ri + 6 * gi + bi;
}

function ansiColor(hex: string): string {
  return `\x1b[38;5;${hexToAnsi256(hex)}m`;
}

/** Palette of ANSI color escape sequences for chart series. */
const CHART_COLORS = [
  ansiColor(Colors.primary),
  ansiColor(Colors.error),
  ansiColor(Colors.success),
  ansiColor(Colors.accent),
  ansiColor(Colors.warning),
  ansiColor(Colors.brand),
  ansiColor(Colors.metric),
  ansiColor(Colors.info),
];

// ── Chart Header / Frame ─────────────────────────────────────────────────────

async function chartFrame(
  title: string,
  chartBody: string,
  legend?: Array<{ label: string; color: string }>,
  width?: number,
): Promise<string> {
  const chalk = await getChalk();
  const w = width ?? Layout.chartDefaultWidth;

  const divider = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(w));
  const titleStr = chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} ${title}`);

  const lines: string[] = [
    '',
    divider,
    titleStr,
    divider,
    '',
    chartBody,
    '',
  ];

  // Legend
  if (legend && legend.length > 0) {
    const legendItems = legend.map(item => {
      const swatch = chalk.hex(item.color)('\u2501\u2501');
      const label = chalk.hex(Colors.text)(item.label);
      return `${swatch} ${label}`;
    });
    lines.push(`  ${legendItems.join('    ')}`);
    lines.push('');
  }

  lines.push(divider);

  return lines.join('\n');
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Render training loss curves (train + optional validation).
 */
export async function renderLossChart(
  history: LossHistory,
  width: number = Layout.chartDefaultWidth,
  height: number = Layout.chartDefaultHeight,
): Promise<string> {
  const series: number[][] = [history.trainLoss];
  const legend: Array<{ label: string; color: string }> = [
    { label: 'Train Loss', color: Colors.primary },
  ];
  const colors: string[] = [CHART_COLORS[0]!];

  if (history.valLoss && history.valLoss.length > 0) {
    // Ensure same length — pad shorter series with last value
    const maxLen = Math.max(history.trainLoss.length, history.valLoss.length);
    const padded = (arr: number[], len: number): number[] => {
      if (arr.length >= len) return arr;
      const last = arr[arr.length - 1] ?? 0;
      return [...arr, ...new Array<number>(len - arr.length).fill(last)];
    };
    series[0] = padded(history.trainLoss, maxLen);
    series.push(padded(history.valLoss, maxLen));
    legend.push({ label: 'Val Loss', color: Colors.error });
    colors.push(CHART_COLORS[1]!);
  }

  const cfg: asciichart.PlotConfig = {
    height,
    offset: 3,
    padding: '       ',
    colors,
    format: (x: number) => {
      if (Math.abs(x) < 0.001 && x !== 0) return x.toExponential(1).padStart(7);
      return x.toFixed(4).padStart(7);
    },
  };

  // Downsample if the series is wider than the chart
  const maxPoints = Math.max(width - 12, 20);
  const downsampled = series.map(s => downsample(s, maxPoints));

  const body = asciichart.plot(downsampled, cfg);

  return chartFrame('Loss Curve', body, legend, width);
}

/**
 * Render a single metric chart.
 */
export async function renderMetricChart(
  values: number[],
  label: string,
  width: number = Layout.chartDefaultWidth,
  height: number = Layout.chartDefaultHeight,
): Promise<string> {
  const color = CHART_COLORS[2]!; // success green

  const maxPoints = Math.max(width - 12, 20);
  const data = downsample(values, maxPoints);

  const cfg: asciichart.PlotConfig = {
    height,
    offset: 3,
    padding: '       ',
    colors: [color],
    format: (x: number) => x.toFixed(4).padStart(7),
  };

  const body = asciichart.plot(data, cfg);

  return chartFrame(
    label,
    body,
    [{ label, color: Colors.success }],
    width,
  );
}

/**
 * Render multiple overlaid series for comparison.
 */
export async function renderComparisonChart(
  series: ChartSeries[],
  width: number = Layout.chartDefaultWidth,
  height: number = Layout.chartDefaultHeight,
): Promise<string> {
  if (series.length === 0) return '';

  const maxPoints = Math.max(width - 12, 20);

  // Ensure all series are the same length (pad with last value)
  const maxLen = Math.max(...series.map(s => s.values.length));
  const padded = series.map(s => {
    const vals = s.values;
    if (vals.length >= maxLen) return vals;
    const last = vals[vals.length - 1] ?? 0;
    return [...vals, ...new Array<number>(maxLen - vals.length).fill(last)];
  });

  const downsampled = padded.map(s => downsample(s, maxPoints));

  const colors = series.map((s, i) => {
    if (s.color) return ansiColor(s.color);
    return CHART_COLORS[i % CHART_COLORS.length]!;
  });

  const legend = series.map((s, i) => ({
    label: s.label,
    color: s.color ?? colorForIndex(i),
  }));

  const cfg: asciichart.PlotConfig = {
    height,
    offset: 3,
    padding: '       ',
    colors,
    format: (x: number) => x.toFixed(4).padStart(7),
  };

  const body = asciichart.plot(downsampled, cfg);

  return chartFrame('Comparison', body, legend, width);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Downsample an array to at most `maxPoints` using LTTB-like selection
 * (simplified: take evenly-spaced samples, always keep first and last).
 */
function downsample(data: number[], maxPoints: number): number[] {
  if (data.length <= maxPoints) return data;

  const result: number[] = [data[0]!];
  const step = (data.length - 1) / (maxPoints - 1);

  for (let i = 1; i < maxPoints - 1; i++) {
    const idx = Math.round(i * step);
    result.push(data[idx]!);
  }

  result.push(data[data.length - 1]!);
  return result;
}

function colorForIndex(i: number): string {
  const palette = [
    Colors.primary, Colors.error, Colors.success, Colors.accent,
    Colors.warning, Colors.brand, Colors.metric, Colors.info,
  ];
  return palette[i % palette.length]!;
}
