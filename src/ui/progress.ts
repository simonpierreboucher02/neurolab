// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — Progress Display Utilities
// Spinners, progress bars, and training epoch renderers
// ─────────────────────────────────────────────────────────────────────────────

import type { Ora } from 'ora';
import { Colors, ProgressChars, Layout, BoxChars } from './theme';
import { getChalk, getOra } from './esm-loader';

// ── Types ────────────────────────────────────────────────────────────────────

export interface TrainingConfig {
  model: string;
  task: string;
  epochs: number;
  batchSize: number;
  learningRate: number;
  optimizer: string;
  device: string;
  datasetRows?: number;
  features?: string[];
  targetColumn?: string;
}

export interface EpochMetrics {
  [key: string]: number;
}

// ── Spinner ──────────────────────────────────────────────────────────────────

/**
 * Create a themed ora spinner.
 */
export async function createSpinner(text: string): Promise<Ora> {
  const chalk = await getChalk();
  const ora = await getOra();

  return ora({
    text: chalk.hex(Colors.text)(text),
    color: 'cyan',
    spinner: 'dots',
    prefixText: '',
  });
}

/**
 * Show a spinner, execute an async task, then stop.
 */
export async function withSpinner<T>(
  text: string,
  task: (spinner: Ora) => Promise<T>,
): Promise<T> {
  const spinner = await createSpinner(text);
  spinner.start();
  try {
    const result = await task(spinner);
    spinner.succeed();
    return result;
  } catch (err) {
    spinner.fail();
    throw err;
  }
}

// ── Progress Bar ─────────────────────────────────────────────────────────────

/**
 * Render an ASCII progress bar.
 *
 * @param current  Current value
 * @param total    Maximum value
 * @param width    Bar width in characters (default 30)
 * @returns        Colored progress bar string
 */
export async function renderProgressBar(
  current: number,
  total: number,
  width: number = Layout.progressBarWidth,
): Promise<string> {
  const chalk = await getChalk();

  const ratio = Math.min(Math.max(current / total, 0), 1);
  const percentage = (ratio * 100).toFixed(1);

  // Calculate filled and partial blocks
  const totalBlocks = width;
  const filledExact = ratio * totalBlocks;
  const filledFull = Math.floor(filledExact);
  const partialIndex = Math.round((filledExact - filledFull) * (ProgressChars.partials.length - 1));
  const emptyBlocks = totalBlocks - filledFull - (partialIndex > 0 ? 1 : 0);

  // Pick color based on progress
  const color = ratio >= 1.0
    ? Colors.success
    : ratio >= 0.6
      ? Colors.primary
      : ratio >= 0.3
        ? Colors.warning
        : Colors.error;

  const filled = chalk.hex(color)(ProgressChars.filled.repeat(filledFull));
  const partial = partialIndex > 0
    ? chalk.hex(color)(ProgressChars.partials[partialIndex]!)
    : '';
  const empty = chalk.hex(Colors.muted)(ProgressChars.empty.repeat(Math.max(0, emptyBlocks)));

  const pct = chalk.hex(color).bold(`${percentage}%`);
  const counter = chalk.hex(Colors.muted)(`${current}/${total}`);

  return `${filled}${partial}${empty} ${pct} ${counter}`;
}

// ── Epoch Progress ───────────────────────────────────────────────────────────

/**
 * Render a single epoch progress line — used during training loops.
 *
 * Example output:
 *   Epoch  3/100  ████████░░░░░░░  3.0%  train_loss: 0.4231  val_loss: 0.5012  acc: 0.872
 */
export async function renderEpochProgress(
  epoch: number,
  totalEpochs: number,
  trainLoss: number,
  valLoss: number | null,
  metrics: EpochMetrics = {},
): Promise<string> {
  const chalk = await getChalk();

  // Epoch counter
  const epochPad = totalEpochs.toString().length;
  const epochStr = chalk.hex(Colors.primary).bold(
    `Epoch ${epoch.toString().padStart(epochPad)}/${totalEpochs}`,
  );

  // Progress bar (compact)
  const bar = await renderProgressBar(epoch, totalEpochs, 20);

  // Losses
  const tl = formatLoss(chalk, 'train', trainLoss);
  const vl = valLoss !== null
    ? '  ' + formatLoss(chalk, 'val', valLoss)
    : '';

  // Extra metrics
  const extras = Object.entries(metrics)
    .map(([key, val]) => {
      const label = chalk.hex(Colors.muted)(`${key}: `);
      const value = chalk.hex(Colors.accent)(val.toFixed(4));
      return `  ${label}${value}`;
    })
    .join('');

  return `  ${epochStr}  ${bar}${tl}${vl}${extras}`;
}

/**
 * Format a single loss value with directional coloring.
 */
function formatLoss(
  chalk: Awaited<ReturnType<typeof getChalk>>,
  label: string,
  value: number,
): string {
  const color = value < 0.1
    ? Colors.success
    : value < 0.5
      ? Colors.primary
      : value < 1.0
        ? Colors.warning
        : Colors.error;

  return (
    chalk.hex(Colors.muted)(`  ${label}: `) +
    chalk.hex(color).bold(value.toFixed(4))
  );
}

// ── Training Header ──────────────────────────────────────────────────────────

/**
 * Render the training configuration block shown before training starts.
 */
export async function renderTrainingHeader(config: TrainingConfig): Promise<string> {
  const chalk = await getChalk();

  const divider = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(Layout.sectionDividerWidth));
  const title = chalk.hex(Colors.primary).bold(`${BoxChars.diamond} Training Configuration`);

  const rows: Array<[string, string]> = [
    ['Model', chalk.hex(Colors.accent).bold(config.model)],
    ['Task', chalk.hex(Colors.text)(config.task)],
    ['Epochs', chalk.hex(Colors.text)(config.epochs.toString())],
    ['Batch Size', chalk.hex(Colors.text)(config.batchSize.toString())],
    ['Learning Rate', chalk.hex(Colors.metric)(config.learningRate.toExponential(1))],
    ['Optimizer', chalk.hex(Colors.text)(config.optimizer)],
    ['Device', chalk.hex(Colors.accent)(config.device)],
  ];

  if (config.datasetRows !== undefined) {
    rows.push(['Dataset Rows', chalk.hex(Colors.text)(config.datasetRows.toLocaleString())]);
  }
  if (config.targetColumn) {
    rows.push(['Target', chalk.hex(Colors.accent)(config.targetColumn)]);
  }
  if (config.features && config.features.length > 0) {
    const featureList = config.features.length <= 5
      ? config.features.join(', ')
      : `${config.features.slice(0, 5).join(', ')} (+${config.features.length - 5} more)`;
    rows.push(['Features', chalk.hex(Colors.text)(featureList)]);
  }

  const labelWidth = 16;
  const formattedRows = rows.map(([label, value]) => {
    const paddedLabel = chalk.hex(Colors.muted)(label!.padEnd(labelWidth));
    return `  ${paddedLabel} ${chalk.hex(Colors.muted)(BoxChars.vertical)} ${value}`;
  }).join('\n');

  return [
    '',
    divider,
    `  ${title}`,
    divider,
    formattedRows,
    divider,
    '',
  ].join('\n');
}

// ── Training Summary ─────────────────────────────────────────────────────────

export interface TrainingSummary {
  totalEpochs: number;
  bestEpoch: number;
  bestTrainLoss: number;
  bestValLoss: number | null;
  finalTrainLoss: number;
  finalValLoss: number | null;
  totalDuration: string;
  metrics?: EpochMetrics;
}

/**
 * Render end-of-training summary block.
 */
export async function renderTrainingSummary(summary: TrainingSummary): Promise<string> {
  const chalk = await getChalk();

  const divider = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(Layout.sectionDividerWidth));
  const title = chalk.hex(Colors.success).bold(`${BoxChars.checkMark} Training Complete`);

  const lines: string[] = [
    '',
    divider,
    `  ${title}`,
    divider,
  ];

  const kv = (label: string, value: string): string => {
    const pad = chalk.hex(Colors.muted)(label.padEnd(18));
    return `  ${pad} ${chalk.hex(Colors.muted)(BoxChars.vertical)} ${value}`;
  };

  lines.push(kv('Total Epochs', chalk.hex(Colors.text)(summary.totalEpochs.toString())));
  lines.push(kv('Best Epoch', chalk.hex(Colors.accent).bold(summary.bestEpoch.toString())));
  lines.push(kv('Best Train Loss', chalk.hex(Colors.success)(summary.bestTrainLoss.toFixed(6))));

  if (summary.bestValLoss !== null) {
    lines.push(kv('Best Val Loss', chalk.hex(Colors.success)(summary.bestValLoss.toFixed(6))));
  }

  lines.push(kv('Final Train Loss', chalk.hex(Colors.text)(summary.finalTrainLoss.toFixed(6))));

  if (summary.finalValLoss !== null) {
    lines.push(kv('Final Val Loss', chalk.hex(Colors.text)(summary.finalValLoss.toFixed(6))));
  }

  lines.push(kv('Duration', chalk.hex(Colors.muted)(summary.totalDuration)));

  if (summary.metrics) {
    lines.push(divider);
    for (const [key, val] of Object.entries(summary.metrics)) {
      lines.push(kv(key, chalk.hex(Colors.accent)(val.toFixed(4))));
    }
  }

  lines.push(divider);
  lines.push('');

  return lines.join('\n');
}
