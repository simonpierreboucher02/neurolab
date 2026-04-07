// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab runs`
// List saved training runs in a beautiful table
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import { listRuns } from '../../runs/manager';
import { getChalk, getBoxen } from '../../ui/esm-loader';
import { renderTable } from '../../ui/table';
import { formatDuration } from '../../ui/format';
import { Colors, BoxChars } from '../../ui/theme';
import { RunSummary } from '../../core/types';

function formatDate(timestamp: string): string {
  try {
    const d = new Date(timestamp);
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return timestamp;
  }
}

function formatLoss(val: number): string {
  if (Math.abs(val) < 0.0001 && val !== 0) return val.toExponential(2);
  return val.toFixed(6);
}

export function registerRunsCommand(program: Command): void {
  program
    .command('runs')
    .description('List saved training runs')
    .option('-r, --recent <n>', 'Show only the N most recent runs', parseInt)
    .action(async (opts: { recent?: number }) => {
      const chalk = await getChalk();
      const boxen = await getBoxen();

      try {
        const runs: RunSummary[] = listRuns({
          recent: opts.recent,
        });

        if (runs.length === 0) {
          const msg =
            chalk.hex(Colors.warning).bold('No training runs found.\n\n') +
            chalk.hex(Colors.text)('Train a model first:\n') +
            chalk.hex(Colors.accent)('  neurolab train data.csv --target col --model mlp --task regression');

          console.log('\n' + boxen(msg, {
            padding: { top: 1, bottom: 1, left: 2, right: 2 },
            margin: { top: 1, bottom: 1, left: 1, right: 1 },
            borderStyle: 'round',
            borderColor: Colors.warning,
          }));
          return;
        }

        // Header
        const header =
          chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Training Runs`) +
          chalk.hex(Colors.muted)(` (${runs.length} total${opts.recent ? `, showing ${Math.min(opts.recent, runs.length)} most recent` : ''})`);
        console.log('\n' + header + '\n');

        // Build table rows
        const headers = ['Run ID', 'Model', 'Task', 'Target', 'Best Val Loss', 'Duration', 'Date'];
        const rows: string[][] = [];

        // Find best val loss for highlighting
        const bestValLoss = Math.min(...runs.map(r => r.bestValLoss));

        for (const run of runs) {
          const isBest = run.bestValLoss === bestValLoss && runs.length > 1;
          const valLossStr = formatLoss(run.bestValLoss);

          rows.push([
            chalk.hex(Colors.accent).bold(run.runId),
            chalk.hex(Colors.text)(run.model.toUpperCase()),
            chalk.hex(Colors.text)(run.task),
            chalk.hex(Colors.text)(run.target),
            isBest
              ? chalk.hex(Colors.success).bold(valLossStr)
              : chalk.hex(Colors.metric)(valLossStr),
            chalk.hex(Colors.text)(formatDuration(run.duration)),
            chalk.hex(Colors.muted)(formatDate(run.timestamp)),
          ]);
        }

        const table = await renderTable(headers, rows, {
          colAligns: ['left', 'center', 'left', 'left', 'right', 'right', 'right'],
        });
        console.log(table);

        // Hint
        console.log(
          chalk.hex(Colors.muted)(
            `  Tip: ${chalk.white('neurolab show <run_id>')} for details, ` +
            `${chalk.white('neurolab compare <id1> <id2>')} to compare runs.\n`
          )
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
