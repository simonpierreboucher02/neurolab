// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab compare <run_ids...>`
// Compare multiple training runs side by side
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import { loadComparison } from '../../runs/manager';
import { getChalk } from '../../ui/esm-loader';
import { renderTable } from '../../ui/table';
import { formatDuration } from '../../ui/format';
import { Colors, BoxChars } from '../../ui/theme';
import { ComparisonEntry } from '../../core/types';

function fmtNum(n: number, decimals = 6): string {
  if (Math.abs(n) < 0.0001 && n !== 0) return n.toExponential(2);
  return n.toFixed(decimals);
}

export function registerCompareCommand(program: Command): void {
  program
    .command('compare <run_ids...>')
    .description('Compare multiple training runs side by side')
    .action(async (runIds: string[]) => {
      const chalk = await getChalk();

      try {
        if (runIds.length < 2) {
          console.error(
            chalk.hex(Colors.error).bold('\n  Error: ') +
            chalk.hex(Colors.error)('At least two run IDs are required for comparison.') +
            '\n' +
            chalk.hex(Colors.muted)('  Usage: neurolab compare run_001 run_002 [run_003 ...]') +
            '\n'
          );
          process.exitCode = 1;
          return;
        }

        const entries: ComparisonEntry[] = loadComparison(runIds);

        // Header
        const header =
          chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Run Comparison`) +
          chalk.hex(Colors.muted)(` (${entries.length} runs)`);
        console.log('\n' + header + '\n');

        // Determine best values for highlighting
        const bestValLoss = Math.min(...entries.map(e => e.valLoss));
        const bestTrainLoss = Math.min(...entries.map(e => e.trainLoss));
        const shortestDuration = Math.min(...entries.map(e => e.duration));

        // Collect all task metric names
        const allMetricNames = new Set<string>();
        for (const entry of entries) {
          for (const key of Object.keys(entry.taskMetrics)) {
            allMetricNames.add(key);
          }
        }

        // Build property rows (transposed layout: properties as rows, runs as columns)
        const headers = ['Property', ...entries.map(e => e.runId)];
        const rows: string[][] = [];

        // Model row
        rows.push([
          chalk.hex(Colors.muted)('Model'),
          ...entries.map(e => chalk.hex(Colors.text)(e.model.toUpperCase())),
        ]);

        // Task row
        rows.push([
          chalk.hex(Colors.muted)('Task'),
          ...entries.map(e => chalk.hex(Colors.text)(e.task)),
        ]);

        // Epochs row
        rows.push([
          chalk.hex(Colors.muted)('Epochs'),
          ...entries.map(e => chalk.hex(Colors.text)(String(e.epochs))),
        ]);

        // Best epoch row
        rows.push([
          chalk.hex(Colors.muted)('Best Epoch'),
          ...entries.map(e => chalk.hex(Colors.metric)(String(e.bestEpoch))),
        ]);

        // Train loss row (highlight best = lowest)
        rows.push([
          chalk.hex(Colors.muted)('Train Loss'),
          ...entries.map(e => {
            const val = fmtNum(e.trainLoss);
            return e.trainLoss === bestTrainLoss
              ? chalk.hex(Colors.success).bold(val)
              : chalk.hex(Colors.text)(val);
          }),
        ]);

        // Val loss row (highlight best = lowest)
        rows.push([
          chalk.hex(Colors.muted)('Val Loss'),
          ...entries.map(e => {
            const val = fmtNum(e.valLoss);
            return e.valLoss === bestValLoss
              ? chalk.hex(Colors.success).bold(val)
              : chalk.hex(Colors.text)(val);
          }),
        ]);

        // Duration row (highlight shortest)
        rows.push([
          chalk.hex(Colors.muted)('Duration'),
          ...entries.map(e => {
            const val = formatDuration(e.duration);
            return e.duration === shortestDuration
              ? chalk.hex(Colors.success).bold(val)
              : chalk.hex(Colors.text)(val);
          }),
        ]);

        // Parameter count row (if available)
        if (entries.some(e => e.parameterCount !== undefined)) {
          rows.push([
            chalk.hex(Colors.muted)('Parameters'),
            ...entries.map(e => {
              if (e.parameterCount === undefined) return chalk.hex(Colors.muted)('\u2014');
              return chalk.hex(Colors.text)(e.parameterCount.toLocaleString());
            }),
          ]);
        }

        // Task-specific metrics rows
        for (const metricName of allMetricNames) {
          const values = entries.map(e => e.taskMetrics[metricName]);
          const numericValues = values.filter((v): v is number => v !== undefined);

          // Determine if higher or lower is better
          const name = metricName.toLowerCase();
          const higherIsBetter =
            name.includes('acc') || name.includes('f1') || name.includes('auc') ||
            name.includes('r2') || name.includes('precision') || name.includes('recall');
          const bestValue = numericValues.length > 0
            ? (higherIsBetter ? Math.max(...numericValues) : Math.min(...numericValues))
            : null;

          rows.push([
            chalk.hex(Colors.muted)(metricName.toUpperCase()),
            ...values.map(v => {
              if (v === undefined) return chalk.hex(Colors.muted)('\u2014');
              const formatted = fmtNum(v, 4);
              return v === bestValue
                ? chalk.hex(Colors.success).bold(formatted)
                : chalk.hex(Colors.text)(formatted);
            }),
          ]);
        }

        // Hyperparameter rows
        const hpKeys: Array<{ key: string; label: string }> = [
          { key: 'lr', label: 'Learning Rate' },
          { key: 'hidden', label: 'Hidden Units' },
          { key: 'layers', label: 'Layers' },
          { key: 'dropout', label: 'Dropout' },
          { key: 'batchSize', label: 'Batch Size' },
          { key: 'optimizer', label: 'Optimizer' },
        ];

        // Add separator label
        rows.push([
          chalk.hex(Colors.primary).bold('Hyperparams'),
          ...entries.map(() => chalk.hex(Colors.border)(BoxChars.horizontal.repeat(10))),
        ]);

        for (const { key, label } of hpKeys) {
          const hpValues = entries.map(e => {
            const val = e.hyperparameters[key as keyof typeof e.hyperparameters];
            if (val === undefined) return chalk.hex(Colors.muted)('\u2014');
            if (typeof val === 'number' && key === 'lr') {
              return chalk.hex(Colors.text)((val as number).toExponential(2));
            }
            return chalk.hex(Colors.text)(String(val));
          });
          rows.push([chalk.hex(Colors.muted)(label), ...hpValues]);
        }

        const table = await renderTable(headers, rows, {
          colAligns: ['left', ...entries.map(() => 'right' as const)],
        });
        console.log(table);

        // Winner summary
        const winner = entries.reduce((best, e) => e.valLoss < best.valLoss ? e : best);
        console.log(
          chalk.hex(Colors.success).bold(`  ${BoxChars.diamond} Best run: `) +
          chalk.hex(Colors.accent).bold(winner.runId) +
          chalk.hex(Colors.muted)(' | ') +
          chalk.hex(Colors.text)(`${winner.model.toUpperCase()} | Val Loss: ${fmtNum(winner.valLoss)}`) +
          '\n'
        );
      } catch (err) {
        console.error(
          chalk.hex(Colors.error).bold('\n  Error: ') +
          chalk.hex(Colors.error)(err instanceof Error ? err.message : String(err)) +
          '\n'
        );
        process.exitCode = 1;
      }
    });
}
