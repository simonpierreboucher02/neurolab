// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — Formatting Utilities
// Human-readable numbers, styled messages, and layout helpers
// ─────────────────────────────────────────────────────────────────────────────

import { Colors, BoxChars, Layout } from './theme';
import { getChalk, getBoxen, getFigures } from './esm-loader';

// ── Number / Value Formatting (sync, no chalk needed) ────────────────────────

/**
 * Format a duration in milliseconds to a human-readable string.
 *
 * Examples: "1.2s", "3m 12s", "1h 5m 30s"
 */
export function formatDuration(ms: number): string {
  if (ms < 0) ms = 0;

  if (ms < 1000) return `${Math.round(ms)}ms`;

  const totalSeconds = Math.floor(ms / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Format a number with fixed decimal places and thousand separators.
 */
export function formatNumber(n: number, decimals: number = 2): string {
  if (!Number.isFinite(n)) return n.toString();

  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(decimals) + 'B';
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(decimals) + 'M';
  if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(decimals) + 'K';

  // Use locale formatting for readability
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Format a number as a percentage string.
 *
 * @param n  Value between 0 and 1 (or 0-100 if already percentage)
 */
export function formatPercent(n: number): string {
  // Heuristic: if > 1, assume it's already a percentage
  const pct = Math.abs(n) <= 1 ? n * 100 : n;
  return `${pct.toFixed(1)}%`;
}

/**
 * Format bytes to a human-readable file size.
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  const unit = units[exp]!;
  return `${value.toFixed(exp === 0 ? 0 : 1)} ${unit}`;
}

/**
 * Smart-format a metric value based on its name.
 *
 * - Metrics ending in "loss" / "error" -> 6 decimal places
 * - Metrics ending in "acc" / "accuracy" / "f1" / "auc" -> percentage-style
 * - "lr" / "learning_rate" -> scientific notation
 * - Default -> 4 decimal places
 */
export function formatMetricValue(value: number, metricName: string): string {
  const name = metricName.toLowerCase();

  if (name.includes('loss') || name.includes('error') || name.includes('mse') || name.includes('mae')) {
    return value.toFixed(6);
  }
  if (name.includes('acc') || name.includes('f1') || name.includes('auc') || name.includes('precision') || name.includes('recall')) {
    return formatPercent(value);
  }
  if (name === 'lr' || name.includes('learning_rate')) {
    return value.toExponential(2);
  }
  if (name.includes('epoch') || name.includes('step') || name.includes('batch')) {
    return Math.round(value).toString();
  }
  if (name.includes('time') || name.includes('duration')) {
    return formatDuration(value);
  }

  return value.toFixed(4);
}

// ── Styled Messages (async — need chalk) ─────────────────────────────────────

/**
 * Render a section header / divider.
 */
export async function sectionHeader(title: string): Promise<string> {
  const chalk = await getChalk();

  const w = Layout.sectionDividerWidth;
  const titleFormatted = ` ${title} `;
  const remaining = w - titleFormatted.length - 2; // 2 for diamond + space
  const leftLen = Math.max(2, Math.floor(remaining / 2));
  const rightLen = Math.max(2, remaining - leftLen);

  const left = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(leftLen));
  const right = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(rightLen));
  const label = chalk.hex(Colors.primary).bold(titleFormatted);
  const diamond = chalk.hex(Colors.primary)(BoxChars.diamond);

  return `\n${left}${diamond}${label}${right}\n`;
}

/**
 * Success message with icon.
 */
export async function successMessage(text: string): Promise<string> {
  const chalk = await getChalk();
  const figures = await getFigures();

  const icon = chalk.hex(Colors.success)(figures.tick);
  const msg = chalk.hex(Colors.success)(text);
  return `  ${icon} ${msg}`;
}

/**
 * Error message with title and optional detail.
 */
export async function errorMessage(title: string, detail?: string): Promise<string> {
  const chalk = await getChalk();
  const boxen = await getBoxen();
  const figures = await getFigures();

  const icon = chalk.hex(Colors.error)(figures.cross);
  const heading = chalk.hex(Colors.error).bold(title);

  if (!detail) {
    return `  ${icon} ${heading}`;
  }

  const body = `${icon} ${heading}\n\n${chalk.hex(Colors.text)(detail)}`;

  return boxen(body, {
    padding: { top: 0, bottom: 0, left: 1, right: 1 },
    margin: { top: 0, bottom: 0, left: 1, right: 1 },
    borderStyle: 'round',
    borderColor: Colors.error,
  });
}

/**
 * Warning message with icon.
 */
export async function warningMessage(text: string): Promise<string> {
  const chalk = await getChalk();
  const figures = await getFigures();

  const icon = chalk.hex(Colors.warning)(figures.warning);
  const msg = chalk.hex(Colors.warning)(text);
  return `  ${icon} ${msg}`;
}

/**
 * Info message with icon.
 */
export async function infoMessage(text: string): Promise<string> {
  const chalk = await getChalk();
  const figures = await getFigures();

  const icon = chalk.hex(Colors.info)(figures.info);
  const msg = chalk.hex(Colors.text)(text);
  return `  ${icon} ${msg}`;
}

/**
 * Render a list of suggested next-step commands.
 */
export async function suggestedCommands(
  commands: Array<{ command: string; description: string }>,
): Promise<string> {
  const chalk = await getChalk();

  const header = chalk.hex(Colors.primary).bold(`\n  ${BoxChars.diamond} Next Steps\n`);

  const maxCmdLen = Math.max(...commands.map(c => c.command.length));

  const rows = commands.map(({ command, description }) => {
    const arrow = chalk.hex(Colors.muted)(BoxChars.triangleRight);
    const cmd = chalk.hex(Colors.accent).bold(command.padEnd(maxCmdLen + 2));
    const desc = chalk.hex(Colors.muted)(description);
    return `    ${arrow} ${cmd} ${desc}`;
  }).join('\n');

  return `${header}\n${rows}\n`;
}

/**
 * Aligned key-value pair display.
 */
export async function keyValue(
  key: string,
  value: string,
  labelWidth: number = Layout.labelWidth,
): Promise<string> {
  const chalk = await getChalk();

  const label = chalk.hex(Colors.muted)(key.padEnd(labelWidth));
  const sep = chalk.hex(Colors.border)(BoxChars.vertical);
  return `  ${label} ${sep} ${chalk.hex(Colors.text)(value)}`;
}

/**
 * Dim / muted text.
 */
export async function dim(text: string): Promise<string> {
  const chalk = await getChalk();
  return chalk.hex(Colors.muted)(text);
}

/**
 * Bold text in primary color.
 */
export async function bold(text: string): Promise<string> {
  const chalk = await getChalk();
  return chalk.hex(Colors.text).bold(text);
}

// ── Model Summary ────────────────────────────────────────────────────────────

export interface ModelLayerInfo {
  name: string;
  type: string;
  outputShape: string;
  params: number;
  trainable: boolean;
}

export interface ModelInfo {
  name: string;
  type: string;
  task: string;
  totalParams: number;
  trainableParams: number;
  layers: ModelLayerInfo[];
  inputShape?: string;
  outputShape?: string;
}

/**
 * Render a model architecture summary — similar to Keras model.summary().
 */
export async function renderModelSummary(modelInfo: ModelInfo): Promise<string> {
  const chalk = await getChalk();

  const divider = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(Layout.sectionDividerWidth));
  const doubleDivider = chalk.hex(Colors.border)(BoxChars.heavyHorizontal.repeat(Layout.sectionDividerWidth));

  const lines: string[] = [];

  // Title
  lines.push('');
  lines.push(doubleDivider);
  lines.push(
    `  ${chalk.hex(Colors.primary).bold('Model:')} ${chalk.hex(Colors.accent).bold(modelInfo.name)}` +
    `  ${chalk.hex(Colors.muted)('|')}  ` +
    `${chalk.hex(Colors.primary).bold('Type:')} ${chalk.hex(Colors.text)(modelInfo.type)}` +
    `  ${chalk.hex(Colors.muted)('|')}  ` +
    `${chalk.hex(Colors.primary).bold('Task:')} ${chalk.hex(Colors.text)(modelInfo.task)}`,
  );
  lines.push(doubleDivider);

  if (modelInfo.inputShape) {
    lines.push(`  ${chalk.hex(Colors.muted)('Input Shape:'.padEnd(16))} ${chalk.hex(Colors.text)(modelInfo.inputShape)}`);
  }
  if (modelInfo.outputShape) {
    lines.push(`  ${chalk.hex(Colors.muted)('Output Shape:'.padEnd(16))} ${chalk.hex(Colors.text)(modelInfo.outputShape)}`);
  }

  // Layer table header
  lines.push(divider);
  const layerNameW = 22;
  const layerTypeW = 16;
  const shapeW = 16;
  const paramsW = 12;

  const headerRow = [
    chalk.hex(Colors.primary).bold('Layer'.padEnd(layerNameW)),
    chalk.hex(Colors.primary).bold('Type'.padEnd(layerTypeW)),
    chalk.hex(Colors.primary).bold('Output Shape'.padEnd(shapeW)),
    chalk.hex(Colors.primary).bold('Params'.padStart(paramsW)),
  ].join('  ');
  lines.push(`  ${headerRow}`);
  lines.push(divider);

  // Layers
  for (const layer of modelInfo.layers) {
    const name = chalk.hex(Colors.text)(layer.name.padEnd(layerNameW));
    const type = chalk.hex(Colors.accent)(layer.type.padEnd(layerTypeW));
    const shape = chalk.hex(Colors.text)(layer.outputShape.padEnd(shapeW));
    const params = layer.trainable
      ? chalk.hex(Colors.metric)(formatNumber(layer.params, 0).padStart(paramsW))
      : chalk.hex(Colors.muted)(formatNumber(layer.params, 0).padStart(paramsW));

    lines.push(`  ${name}  ${type}  ${shape}  ${params}`);
  }

  // Totals
  lines.push(doubleDivider);
  lines.push(
    `  ${chalk.hex(Colors.muted)('Total params:'.padEnd(20))} ${chalk.hex(Colors.text).bold(formatNumber(modelInfo.totalParams, 0))}`,
  );
  lines.push(
    `  ${chalk.hex(Colors.muted)('Trainable params:'.padEnd(20))} ${chalk.hex(Colors.success).bold(formatNumber(modelInfo.trainableParams, 0))}`,
  );
  lines.push(
    `  ${chalk.hex(Colors.muted)('Non-trainable:'.padEnd(20))} ${chalk.hex(Colors.muted)(formatNumber(modelInfo.totalParams - modelInfo.trainableParams, 0))}`,
  );
  lines.push(doubleDivider);
  lines.push('');

  return lines.join('\n');
}
