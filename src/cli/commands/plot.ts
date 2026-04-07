// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab plot <run_id>`
// Plot run metrics in the terminal using ASCII charts
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import { loadTrainingHistory, loadRunConfig, loadRunMetrics } from '../../runs/manager';
import { getChalk } from '../../ui/esm-loader';
import { renderLossChart, renderMetricChart } from '../../ui/charts';
import { formatDuration } from '../../ui/format';
import { Colors, BoxChars, Layout } from '../../ui/theme';
import { TrainingHistory, RunConfig, RunMetrics } from '../../core/types';

export function registerPlotCommand(program: Command): void {
  program
    .command('plot <run_id>')
    .description('Plot run metrics in the terminal')
    .option('-m, --metric <name>', 'Metric to plot (loss, val_loss, or any task metric)', 'loss')
    .option('-w, --width <n>', 'Chart width in characters', parseInt)
    .option('-H, --height <n>', 'Chart height in lines', parseInt)
    .action(async (runId: string, opts: { metric: string; width?: number; height?: number }) => {
      const chalk = await getChalk();

      try {
        const config: RunConfig = loadRunConfig(runId);
        const metrics: RunMetrics = loadRunMetrics(runId);
        let history: TrainingHistory;

        try {
          history = loadTrainingHistory(runId);
        } catch {
          console.error(
            chalk.hex(Colors.error).bold('\n  Error: ') +
            chalk.hex(Colors.error)(`No training history found for run "${runId}". Cannot plot.`) +
            '\n' +
            chalk.hex(Colors.muted)('  Training history is saved during training. Re-train to generate it.') +
            '\n'
          );
          process.exitCode = 1;
          return;
        }

        if (history.trainLoss.length === 0) {
          console.error(
            chalk.hex(Colors.error).bold('\n  Error: ') +
            chalk.hex(Colors.error)('Training history is empty. No data to plot.') +
            '\n'
          );
          process.exitCode = 1;
          return;
        }

        const width = opts.width ?? Layout.chartDefaultWidth;
        const height = opts.height ?? Layout.chartDefaultHeight;
        const metricName = opts.metric.toLowerCase();

        // Header info
        console.log(
          '\n' +
          chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Plot: `) +
          chalk.hex(Colors.accent).bold(runId) +
          chalk.hex(Colors.muted)(` | ${config.model.toUpperCase()} | ${config.task}`) +
          chalk.hex(Colors.muted)(` | ${history.epochs.length} epochs`)
        );

        if (metricName === 'loss' || metricName === 'train_loss') {
          // Plot loss curves (train + val)
          const chart = await renderLossChart(
            {
              trainLoss: history.trainLoss,
              valLoss: history.valLoss.length > 0 ? history.valLoss : undefined,
            },
            width,
            height,
          );
          console.log(chart);

          // Summary stats
          printLossSummary(chalk, history, metrics);

        } else if (metricName === 'val_loss') {
          // Plot only validation loss
          if (history.valLoss.length === 0) {
            console.error(
              chalk.hex(Colors.warning)('\n  Warning: No validation loss data available.') +
              '\n'
            );
            process.exitCode = 1;
            return;
          }

          const chart = await renderMetricChart(
            history.valLoss,
            'Validation Loss',
            width,
            height,
          );
          console.log(chart);

        } else if (metricName === 'lr' || metricName === 'learning_rate') {
          // Plot learning rate schedule
          if (history.lr.length === 0) {
            console.error(
              chalk.hex(Colors.warning)('\n  Warning: No learning rate data available.') +
              '\n'
            );
            process.exitCode = 1;
            return;
          }

          const chart = await renderMetricChart(
            history.lr,
            'Learning Rate Schedule',
            width,
            height,
          );
          console.log(chart);

        } else if (metricName === 'all') {
          // Plot everything
          const lossChart = await renderLossChart(
            {
              trainLoss: history.trainLoss,
              valLoss: history.valLoss.length > 0 ? history.valLoss : undefined,
            },
            width,
            height,
          );
          console.log(lossChart);

          // Plot each task metric
          for (const [name, values] of Object.entries(history.metrics)) {
            if (values.length > 0) {
              const mChart = await renderMetricChart(
                values,
                name.toUpperCase(),
                width,
                height,
              );
              console.log(mChart);
            }
          }

          // Plot learning rate if available
          if (history.lr.length > 0) {
            const lrChart = await renderMetricChart(
              history.lr,
              'Learning Rate',
              width,
              height,
            );
            console.log(lrChart);
          }

          printLossSummary(chalk, history, metrics);

        } else {
          // Try to find the metric in task metrics
          const metricValues = history.metrics[metricName] ?? history.metrics[metricName.toUpperCase()];

          if (!metricValues || metricValues.length === 0) {
            // List available metrics
            const available = [
              'loss',
              'val_loss',
              ...(history.lr.length > 0 ? ['lr'] : []),
              ...Object.keys(history.metrics),
              'all',
            ];

            console.error(
              chalk.hex(Colors.error).bold('\n  Error: ') +
              chalk.hex(Colors.error)(`Metric "${opts.metric}" not found in training history.`) +
              '\n\n' +
              chalk.hex(Colors.muted)('  Available metrics:\n') +
              available.map(m => chalk.hex(Colors.accent)(`    - ${m}`)).join('\n') +
              '\n'
            );
            process.exitCode = 1;
            return;
          }

          const chart = await renderMetricChart(
            metricValues,
            metricName.toUpperCase(),
            width,
            height,
          );
          console.log(chart);
        }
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

function printLossSummary(chalk: any, history: TrainingHistory, metrics: RunMetrics): void {
  const firstTrain = history.trainLoss[0]!;
  const lastTrain = history.trainLoss[history.trainLoss.length - 1]!;
  const minTrain = Math.min(...history.trainLoss);

  const lines: string[] = [];
  lines.push(chalk.hex(Colors.muted)('  ' + BoxChars.horizontal.repeat(50)));
  lines.push(
    chalk.hex(Colors.muted)('  Train Loss: ') +
    chalk.hex(Colors.text)(`${firstTrain.toFixed(6)} ${BoxChars.arrowRight} ${lastTrain.toFixed(6)}`) +
    chalk.hex(Colors.muted)(' (min: ') +
    chalk.hex(Colors.success)(minTrain.toFixed(6)) +
    chalk.hex(Colors.muted)(')')
  );

  if (history.valLoss.length > 0) {
    const firstVal = history.valLoss[0]!;
    const lastVal = history.valLoss[history.valLoss.length - 1]!;
    const minVal = Math.min(...history.valLoss);

    lines.push(
      chalk.hex(Colors.muted)('  Val Loss:   ') +
      chalk.hex(Colors.text)(`${firstVal.toFixed(6)} ${BoxChars.arrowRight} ${lastVal.toFixed(6)}`) +
      chalk.hex(Colors.muted)(' (min: ') +
      chalk.hex(Colors.success)(minVal.toFixed(6)) +
      chalk.hex(Colors.muted)(')')
    );
  }

  lines.push(
    chalk.hex(Colors.muted)('  Best Epoch: ') +
    chalk.hex(Colors.metric)(String(metrics.bestEpoch)) +
    chalk.hex(Colors.muted)(' | Duration: ') +
    chalk.hex(Colors.text)(formatDuration(metrics.duration))
  );
  lines.push('');

  console.log(lines.join('\n'));
}
