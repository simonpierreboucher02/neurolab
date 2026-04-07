// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab show <run_id>`
// Display detailed information about a training run
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import * as fs from 'fs';
import {
  loadRunConfig,
  loadRunMetrics,
  loadTrainingHistory,
  getRunArtifacts,
} from '../../runs/manager';
import { getChalk, getBoxen, getFigures } from '../../ui/esm-loader';
import { renderTable } from '../../ui/table';
import { formatDuration, formatMetricValue, sectionHeader, keyValue } from '../../ui/format';
import { renderLossChart } from '../../ui/charts';
import { Colors, BoxChars, Layout } from '../../ui/theme';
import { RunConfig, RunMetrics, TrainingHistory } from '../../core/types';

function fmtNum(n: number, decimals = 6): string {
  if (Math.abs(n) < 0.0001 && n !== 0) return n.toExponential(2);
  return n.toFixed(decimals);
}

export function registerShowCommand(program: Command): void {
  program
    .command('show <run_id>')
    .description('Show detailed information about a training run')
    .action(async (runId: string) => {
      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();

      try {
        // Load all run data
        const config: RunConfig = loadRunConfig(runId);
        const metrics: RunMetrics = loadRunMetrics(runId);
        const artifacts = getRunArtifacts(runId);

        // Title box
        const titleContent =
          chalk.hex(Colors.primary).bold(`${BoxChars.diamond} Run: ${runId}`) +
          (config.runName ? chalk.hex(Colors.muted)(` (${config.runName})`) : '') +
          '\n' +
          chalk.hex(Colors.muted)(`  ${config.timestamp}`);

        console.log('\n' + boxen(titleContent, {
          padding: { top: 0, bottom: 0, left: 2, right: 2 },
          margin: { top: 0, bottom: 0, left: 1, right: 1 },
          borderStyle: 'round',
          borderColor: Colors.primary,
        }));

        // -- Configuration Section --
        console.log(await sectionHeader('Configuration'));
        console.log(await keyValue('Model', config.model.toUpperCase()));
        console.log(await keyValue('Task', config.task));
        console.log(await keyValue('Source', config.source));
        console.log(await keyValue('Target', config.target));
        if (config.features && config.features.length > 0) {
          console.log(await keyValue('Features', config.features.join(', ')));
        }
        if (config.exclude && config.exclude.length > 0) {
          console.log(await keyValue('Excluded', config.exclude.join(', ')));
        }
        console.log(await keyValue('Val Split', `${(config.valSplit * 100).toFixed(0)}%`));
        console.log(await keyValue('Test Split', `${(config.testSplit * 100).toFixed(0)}%`));
        console.log(await keyValue('Split Mode', config.splitMode));
        if (config.loss) {
          console.log(await keyValue('Loss Function', config.loss));
        }
        if (config.metric) {
          console.log(await keyValue('Metric', config.metric));
        }

        // -- Hyperparameters Section --
        console.log(await sectionHeader('Hyperparameters'));
        const hp = config.hyperparameters;
        const hpHeaders = ['Parameter', 'Value'];
        const hpRows: string[][] = [
          [chalk.hex(Colors.text)('Epochs'), chalk.hex(Colors.metric)(String(hp.epochs))],
          [chalk.hex(Colors.text)('Batch Size'), chalk.hex(Colors.metric)(String(hp.batchSize))],
          [chalk.hex(Colors.text)('Learning Rate'), chalk.hex(Colors.metric)(hp.lr.toExponential(2))],
          [chalk.hex(Colors.text)('Layers'), chalk.hex(Colors.metric)(String(hp.layers))],
          [chalk.hex(Colors.text)('Hidden Units'), chalk.hex(Colors.metric)(String(hp.hidden))],
          [chalk.hex(Colors.text)('Dropout'), chalk.hex(Colors.metric)(String(hp.dropout))],
          [chalk.hex(Colors.text)('Optimizer'), chalk.hex(Colors.metric)(hp.optimizer)],
          [chalk.hex(Colors.text)('Device'), chalk.hex(Colors.metric)(hp.device)],
          [chalk.hex(Colors.text)('Seed'), chalk.hex(Colors.metric)(String(hp.seed))],
          [chalk.hex(Colors.text)('Early Stopping'), chalk.hex(hp.earlyStopping ? Colors.success : Colors.muted)(hp.earlyStopping ? 'Yes' : 'No')],
        ];
        if (hp.earlyStopping) {
          hpRows.push([chalk.hex(Colors.text)('Patience'), chalk.hex(Colors.metric)(String(hp.patience))]);
        }
        if (hp.seqLen) {
          hpRows.push([chalk.hex(Colors.text)('Sequence Length'), chalk.hex(Colors.metric)(String(hp.seqLen))]);
        }
        if (hp.normalize) {
          hpRows.push([chalk.hex(Colors.text)('Normalize'), chalk.hex(Colors.success)('Yes')]);
        }
        if (hp.standardize) {
          hpRows.push([chalk.hex(Colors.text)('Standardize'), chalk.hex(Colors.success)('Yes')]);
        }

        const hpTable = await renderTable(hpHeaders, hpRows, {
          colAligns: ['left', 'right'],
        });
        console.log(hpTable);

        // -- Results Section --
        console.log(await sectionHeader('Results'));
        console.log(await keyValue('Train Loss', fmtNum(metrics.trainLoss)));
        console.log(await keyValue('Val Loss', fmtNum(metrics.valLoss)));
        console.log(
          await keyValue(
            'Best Val Loss',
            chalk.hex(Colors.success).bold(fmtNum(metrics.bestValLoss)) +
            chalk.hex(Colors.muted)(` (epoch ${metrics.bestEpoch})`)
          )
        );
        console.log(await keyValue('Duration', formatDuration(metrics.duration)));

        // Task-specific metrics
        const taskMetricKeys = Object.keys(metrics.taskMetrics);
        if (taskMetricKeys.length > 0) {
          console.log('');
          for (const key of taskMetricKeys) {
            const val = metrics.taskMetrics[key]!;
            console.log(await keyValue(key.toUpperCase(), formatMetricValue(val, key)));
          }
        }

        // -- Training History / Loss Curve --
        let history: TrainingHistory | null = null;
        try {
          history = loadTrainingHistory(runId);
        } catch {
          // History file may not exist
        }

        if (history && history.trainLoss.length > 0) {
          console.log(await sectionHeader('Training Loss Curve'));
          const chart = await renderLossChart(
            {
              trainLoss: history.trainLoss,
              valLoss: history.valLoss.length > 0 ? history.valLoss : undefined,
            },
            Layout.chartDefaultWidth,
            Layout.chartDefaultHeight,
          );
          console.log(chart);

          // Training history summary
          const firstTrainLoss = history.trainLoss[0]!;
          const lastTrainLoss = history.trainLoss[history.trainLoss.length - 1]!;
          const improvement = ((firstTrainLoss - lastTrainLoss) / firstTrainLoss * 100);

          console.log(
            chalk.hex(Colors.muted)('  Summary: ') +
            chalk.hex(Colors.text)(`${history.epochs.length} epochs trained`) +
            chalk.hex(Colors.muted)(' | ') +
            chalk.hex(Colors.text)(`Train loss: ${fmtNum(firstTrainLoss, 4)} ${BoxChars.arrowRight} ${fmtNum(lastTrainLoss, 4)}`) +
            chalk.hex(Colors.muted)(' | ') +
            chalk.hex(improvement > 0 ? Colors.success : Colors.warning)(`${improvement > 0 ? '-' : '+'}${Math.abs(improvement).toFixed(1)}%`)
          );
          console.log('');
        }

        // -- Artifacts Section --
        console.log(await sectionHeader('Artifacts'));
        const artifactEntries: Array<[string, string, boolean]> = [
          ['Config', artifacts.configPath, fs.existsSync(artifacts.configPath)],
          ['Metrics', artifacts.metricsPath, fs.existsSync(artifacts.metricsPath)],
          ['History', artifacts.historyPath, fs.existsSync(artifacts.historyPath)],
          ['Model', artifacts.modelPath, fs.existsSync(artifacts.modelPath)],
          ['Summary', artifacts.summaryPath, fs.existsSync(artifacts.summaryPath)],
          ['Plots', artifacts.plotsDir, fs.existsSync(artifacts.plotsDir)],
        ];

        for (const [label, filePath, exists] of artifactEntries) {
          const icon = exists
            ? chalk.hex(Colors.success)(figures.tick)
            : chalk.hex(Colors.muted)(figures.cross);
          const pathStr = exists
            ? chalk.hex(Colors.text)(filePath)
            : chalk.hex(Colors.muted)(filePath + ' (missing)');
          console.log(`  ${icon} ${chalk.hex(Colors.muted)(label.padEnd(10))} ${pathStr}`);
        }

        console.log('');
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
