// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — Table Rendering Utilities
// Clean, color-coded tables using cli-table3
// ─────────────────────────────────────────────────────────────────────────────

import Table from 'cli-table3';
import { Colors, TableChars, MinimalTableChars } from './theme';
import { getChalk } from './esm-loader';

// ── Types ────────────────────────────────────────────────────────────────────

export interface TableOptions {
  /** Use minimal (borderless) style instead of boxed */
  minimal?: boolean;
  /** Column alignments */
  colAligns?: Array<'left' | 'center' | 'right'>;
  /** Fixed column widths (null = auto) */
  colWidths?: Array<number | null>;
  /** Omit header row */
  noHeader?: boolean;
  /** Head style colors (chalk color names) */
  headStyle?: string[];
  /** Border style colors */
  borderStyle?: string[];
}

export interface MetricEntry {
  name: string;
  value: number;
  /** Optional target / threshold for comparison */
  target?: number;
  /** Higher is better (e.g. accuracy) vs lower is better (e.g. loss) */
  higherIsBetter?: boolean;
  unit?: string;
}

export interface ColumnInfo {
  name: string;
  dtype: string;
  nonNull: number;
  totalRows: number;
  unique?: number;
  mean?: number;
  std?: number;
  min?: number;
  max?: number;
}

export interface RunSummary {
  runId: string;
  model: string;
  epochs: number;
  trainLoss: number;
  valLoss: number;
  metrics: Record<string, number>;
  duration?: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

type CharName = 'top' | 'top-mid' | 'top-left' | 'top-right' | 'bottom' | 'bottom-mid'
  | 'bottom-left' | 'bottom-right' | 'left' | 'left-mid' | 'mid' | 'mid-mid'
  | 'right' | 'right-mid' | 'middle';

function pickChars(minimal: boolean): Partial<Record<CharName, string>> {
  return minimal
    ? { ...(MinimalTableChars as unknown as Record<CharName, string>) }
    : { ...(TableChars as unknown as Record<CharName, string>) };
}

function fmtNum(n: number, decimals = 4): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e6) return n.toString();
  if (Math.abs(n) < 0.0001 && n !== 0) return n.toExponential(2);
  return n.toFixed(decimals);
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * General-purpose table renderer.
 */
export async function renderTable(
  headers: string[],
  rows: string[][],
  options: TableOptions = {},
): Promise<string> {
  const chalk = await getChalk();
  const minimal = options.minimal ?? false;

  const styledHeaders = headers.map(h =>
    chalk.hex(Colors.primary).bold(h),
  );

  const tableOpts: Record<string, unknown> = {
    head: options.noHeader ? [] : styledHeaders,
    chars: pickChars(minimal),
    style: {
      head: [],
      border: [],
      'padding-left': 1,
      'padding-right': 1,
    },
  };

  if (options.colAligns) {
    tableOpts['colAligns'] = options.colAligns;
  }
  if (options.colWidths) {
    tableOpts['colWidths'] = options.colWidths;
  }

  const table = new Table(tableOpts);

  for (const row of rows) {
    table.push(row);
  }

  return table.toString();
}

/**
 * Metrics table — shows metric name, value, target delta, and status icon.
 */
export async function renderMetricsTable(metrics: MetricEntry[]): Promise<string> {
  const chalk = await getChalk();

  const table = new Table({
    head: [
      chalk.hex(Colors.primary).bold('Metric'),
      chalk.hex(Colors.primary).bold('Value'),
      chalk.hex(Colors.primary).bold('Target'),
      chalk.hex(Colors.primary).bold('Status'),
    ],
    chars: pickChars(false),
    colAligns: ['left', 'right', 'right', 'center'],
    style: {
      head: [],
      border: [],
      'padding-left': 1,
      'padding-right': 1,
    },
  });

  for (const m of metrics) {
    const valueStr = fmtNum(m.value);
    const targetStr = m.target !== undefined ? fmtNum(m.target) : chalk.hex(Colors.muted)('\u2014');

    let status: string;
    if (m.target === undefined) {
      status = chalk.hex(Colors.muted)('\u25CB');
    } else {
      const met = m.higherIsBetter
        ? m.value >= m.target
        : m.value <= m.target;
      status = met
        ? chalk.hex(Colors.success)('\u2713')
        : chalk.hex(Colors.error)('\u2717');
    }

    // Color the value based on target proximity
    let coloredValue: string;
    if (m.target !== undefined) {
      const met = m.higherIsBetter
        ? m.value >= m.target
        : m.value <= m.target;
      coloredValue = met
        ? chalk.hex(Colors.success)(valueStr)
        : chalk.hex(Colors.warning)(valueStr);
    } else {
      coloredValue = chalk.hex(Colors.text)(valueStr);
    }

    const unitSuffix = m.unit ? chalk.hex(Colors.muted)(` ${m.unit}`) : '';

    table.push([
      chalk.hex(Colors.text)(m.name),
      coloredValue + unitSuffix,
      targetStr,
      status,
    ]);
  }

  return table.toString();
}

/**
 * Column info table — for data inspection / describe.
 */
export async function renderColumnsTable(columns: ColumnInfo[]): Promise<string> {
  const chalk = await getChalk();

  const headers = [
    'Column', 'Type', 'Non-Null', 'Unique', 'Mean', 'Std', 'Min', 'Max',
  ].map(h => chalk.hex(Colors.primary).bold(h));

  const table = new Table({
    head: headers,
    chars: pickChars(false),
    colAligns: ['left', 'center', 'right', 'right', 'right', 'right', 'right', 'right'],
    style: {
      head: [],
      border: [],
      'padding-left': 1,
      'padding-right': 1,
    },
  });

  const dash = chalk.hex(Colors.muted)('\u2014');

  for (const col of columns) {
    const pct = ((col.nonNull / col.totalRows) * 100);
    const nonNullStr = `${col.nonNull}/${col.totalRows}`;
    const nonNullColor = pct === 100
      ? Colors.success
      : pct >= 90
        ? Colors.warning
        : Colors.error;

    table.push([
      chalk.hex(Colors.text).bold(col.name),
      chalk.hex(Colors.accent)(col.dtype),
      chalk.hex(nonNullColor)(nonNullStr),
      col.unique !== undefined ? chalk.hex(Colors.text)(col.unique.toString()) : dash,
      col.mean !== undefined ? chalk.hex(Colors.metric)(fmtNum(col.mean, 2)) : dash,
      col.std !== undefined ? chalk.hex(Colors.text)(fmtNum(col.std, 2)) : dash,
      col.min !== undefined ? chalk.hex(Colors.text)(fmtNum(col.min, 2)) : dash,
      col.max !== undefined ? chalk.hex(Colors.text)(fmtNum(col.max, 2)) : dash,
    ]);
  }

  return table.toString();
}

/**
 * Comparison table — compare multiple training runs side-by-side.
 */
export async function renderComparisonTable(runs: RunSummary[]): Promise<string> {
  const chalk = await getChalk();

  if (runs.length === 0) return '';

  // Collect all unique metric names across runs
  const allMetrics = new Set<string>();
  for (const run of runs) {
    for (const key of Object.keys(run.metrics)) {
      allMetrics.add(key);
    }
  }

  // Build headers: first col is "Property", then one col per run
  const headers = [
    chalk.hex(Colors.primary).bold('Property'),
    ...runs.map(r => chalk.hex(Colors.accent).bold(r.runId)),
  ];

  const table = new Table({
    head: headers,
    chars: pickChars(false),
    colAligns: ['left', ...runs.map(() => 'right' as const)],
    style: {
      head: [],
      border: [],
      'padding-left': 1,
      'padding-right': 1,
    },
  });

  // Model row
  table.push([
    chalk.hex(Colors.muted)('Model'),
    ...runs.map(r => chalk.hex(Colors.text)(r.model)),
  ]);

  // Epochs row
  table.push([
    chalk.hex(Colors.muted)('Epochs'),
    ...runs.map(r => chalk.hex(Colors.text)(r.epochs.toString())),
  ]);

  // Train loss — highlight the best (lowest)
  const trainLosses = runs.map(r => r.trainLoss);
  const bestTrainLoss = Math.min(...trainLosses);
  table.push([
    chalk.hex(Colors.muted)('Train Loss'),
    ...runs.map(r => {
      const val = fmtNum(r.trainLoss);
      return r.trainLoss === bestTrainLoss
        ? chalk.hex(Colors.success).bold(val)
        : chalk.hex(Colors.text)(val);
    }),
  ]);

  // Val loss
  const valLosses = runs.map(r => r.valLoss);
  const bestValLoss = Math.min(...valLosses);
  table.push([
    chalk.hex(Colors.muted)('Val Loss'),
    ...runs.map(r => {
      const val = fmtNum(r.valLoss);
      return r.valLoss === bestValLoss
        ? chalk.hex(Colors.success).bold(val)
        : chalk.hex(Colors.text)(val);
    }),
  ]);

  // Each metric
  for (const metricName of allMetrics) {
    const values = runs.map(r => r.metrics[metricName]);
    const numericValues = values.filter((v): v is number => v !== undefined);
    const bestMetric = numericValues.length > 0 ? Math.max(...numericValues) : null;

    table.push([
      chalk.hex(Colors.muted)(metricName),
      ...values.map(v => {
        if (v === undefined) return chalk.hex(Colors.muted)('\u2014');
        const val = fmtNum(v);
        return v === bestMetric
          ? chalk.hex(Colors.success).bold(val)
          : chalk.hex(Colors.text)(val);
      }),
    ]);
  }

  // Duration row (if any run has it)
  if (runs.some(r => r.duration)) {
    table.push([
      chalk.hex(Colors.muted)('Duration'),
      ...runs.map(r => chalk.hex(Colors.text)(r.duration ?? '\u2014')),
    ]);
  }

  return table.toString();
}
