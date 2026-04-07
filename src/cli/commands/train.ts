// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab CLI — train command
// The primary training pipeline: load, preprocess, train, visualize, summarize
// ─────────────────────────────────────────────────────────────────────────────

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import type { TaskType, ModelType } from '../../core/types';
import type { TrainOptions } from '../../core/orchestrator';
import type { EpochUpdate } from '../../core/bridge';

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Parse a comma-separated string into a trimmed string array.
 * Returns undefined if the input is falsy.
 */
function parseList(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Merge CLI options with values from a JSON config file.
 * CLI flags take precedence over config values.
 */
function mergeWithConfigFile(
  cliOpts: Record<string, unknown>,
  configPath: string | undefined,
): Record<string, unknown> {
  if (!configPath) return cliOpts;

  const resolved = path.resolve(configPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Config file not found: ${resolved}`);
  }

  let fileConfig: Record<string, unknown>;
  try {
    fileConfig = JSON.parse(fs.readFileSync(resolved, 'utf-8')) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `Failed to parse config file ${resolved}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Config file can carry a "defaults" key (from neurolab.config.json)
  const defaults = (fileConfig.defaults ?? fileConfig) as Record<string, unknown>;

  // Only apply defaults for keys that were not explicitly set via CLI
  const merged = { ...cliOpts };
  for (const [key, value] of Object.entries(defaults)) {
    if (merged[key] === undefined || merged[key] === null) {
      merged[key] = value;
    }
  }

  return merged;
}

/**
 * Try to load the project neurolab.config.json and return its defaults.
 */
function loadProjectDefaults(): Record<string, unknown> {
  const configPath = path.join(process.cwd(), 'neurolab.config.json');
  if (!fs.existsSync(configPath)) return {};

  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    return (raw.defaults ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// ── Command Registration ────────────────────────────────────────────────────

export function registerTrainCommand(program: Command): void {
  program
    .command('train')
    .argument('<source>', 'Path to training data (CSV / JSON) or URL')
    .description('Train a neural network model on your dataset')

    // Data options
    .option('--target <column>', 'Target column name (required)')
    .option('--features <cols>', 'Comma-separated feature column names (default: all except target)')
    .option('--exclude <cols>', 'Comma-separated columns to exclude from features')

    // Task & model
    .option('--task <type>', 'Task type: regression, classification, timeseries_forecasting', 'regression')
    .option('--model <type>', 'Model architecture: mlp, lstm, transformer, rnn, gru, cnn', 'mlp')

    // Hyperparameters
    .option('--epochs <n>', 'Number of training epochs', '100')
    .option('--batch-size <n>', 'Mini-batch size', '32')
    .option('--lr <rate>', 'Learning rate', '0.001')
    .option('--layers <n>', 'Number of hidden layers', '3')
    .option('--hidden <n>', 'Hidden layer size', '128')
    .option('--dropout <rate>', 'Dropout rate', '0.2')
    .option('--optimizer <name>', 'Optimizer: adam, sgd, adamw, rmsprop', 'adam')
    .option('--loss <fn>', 'Loss function (auto-detected from task if omitted)')
    .option('--metric <fn>', 'Evaluation metric (auto-detected from task if omitted)')

    // Splits
    .option('--val-split <frac>', 'Validation split fraction', '0.15')
    .option('--test-split <frac>', 'Test split fraction', '0.15')
    .option('--split <mode>', 'Split mode: random or chronological', 'random')

    // Time-series options
    .option('--seq-len <n>', 'Sequence length for recurrent / transformer models')
    .option('--lookahead <n>', 'Steps ahead for time-series forecasting', '1')
    .option('--time-col <col>', 'Datetime column for chronological splitting')

    // Preprocessing
    .option('--normalize', 'Min-max normalize features to [0, 1]', false)
    .option('--standardize', 'Z-score standardize features', false)

    // Runtime
    .option('--device <dev>', 'Compute device: cpu, cuda, mps', 'cpu')
    .option('--seed <n>', 'Random seed for reproducibility', '42')

    // Training control
    .option('--early-stopping', 'Enable early stopping on validation loss', false)
    .option('--patience <n>', 'Early stopping patience (epochs)', '10')

    // Output
    .option('--save', 'Save model after training (always saved to run dir)', true)
    .option('--run-name <name>', 'Human-readable name for this run')
    .option('--config <path>', 'Path to JSON config file with default values')
    .option('--live', 'Show live epoch-by-epoch progress (default: true)', true)
    .option('--no-live', 'Disable live epoch-by-epoch progress')

    .action(async (source: string, opts: Record<string, unknown>) => {
      const { getChalk } = await import('../../ui/esm-loader');
      const { renderCommandHeader } = await import('../../ui/banner');
      const {
        sectionHeader,
        errorMessage,
        successMessage,
        suggestedCommands,
        formatDuration,
      } = await import('../../ui/format');
      const {
        renderTrainingHeader,
        renderEpochProgress,
        renderTrainingSummary,
        withSpinner,
      } = await import('../../ui/progress');
      const { renderLossChart } = await import('../../ui/charts');
      const { renderTable } = await import('../../ui/table');

      const chalk = await getChalk();

      // ── Header ──────────────────────────────────────────────────────
      console.log(await renderCommandHeader('train'));

      // ── Resolve options (CLI > config file > project defaults) ─────
      const projectDefaults = loadProjectDefaults();
      const mergedProjectOpts: Record<string, unknown> = { ...opts };
      for (const [k, v] of Object.entries(projectDefaults)) {
        if (mergedProjectOpts[k] === undefined || mergedProjectOpts[k] === null) {
          mergedProjectOpts[k] = v;
        }
      }

      const resolved = mergeWithConfigFile(mergedProjectOpts, opts.config as string | undefined);

      // ── Validate target ─────────────────────────────────────────────
      const target = resolved.target as string | undefined;
      if (!target) {
        console.error(await errorMessage(
          'Missing required option: --target',
          'You must specify the target column for training.\n' +
          `Use ${chalk.hex('#A78BFA')('neurolab inspect ' + source)} to discover column names.`,
        ));
        process.exitCode = 1;
        return;
      }

      // ── Parse all options ─────────────────────────────────────────
      const task = (resolved.task as string) as TaskType;
      const model = (resolved.model as string) as ModelType;
      const epochs = parseInt(String(resolved.epochs), 10);
      const batchSize = parseInt(String(resolved.batchSize ?? resolved['batch-size'] ?? 32), 10);
      const lr = parseFloat(String(resolved.lr));
      const layers = parseInt(String(resolved.layers), 10);
      const hidden = parseInt(String(resolved.hidden), 10);
      const dropout = parseFloat(String(resolved.dropout));
      const optimizer = String(resolved.optimizer ?? 'adam');
      const loss = resolved.loss as string | undefined;
      const metric = resolved.metric as string | undefined;
      const valSplit = parseFloat(String(resolved.valSplit ?? resolved['val-split'] ?? 0.15));
      const testSplit = parseFloat(String(resolved.testSplit ?? resolved['test-split'] ?? 0.15));
      const splitMode = (resolved.split as string ?? 'random') as 'random' | 'chronological';
      const seqLen = resolved.seqLen ?? resolved['seq-len']
        ? parseInt(String(resolved.seqLen ?? resolved['seq-len']), 10)
        : undefined;
      const lookahead = parseInt(String(resolved.lookahead ?? 1), 10);
      const timeCol = (resolved.timeCol ?? resolved['time-col']) as string | undefined;
      const normalize = Boolean(resolved.normalize);
      const standardize = Boolean(resolved.standardize);
      const device = String(resolved.device ?? 'cpu');
      const seed = parseInt(String(resolved.seed ?? 42), 10);
      const earlyStopping = Boolean(resolved.earlyStopping ?? resolved['early-stopping'] ?? false);
      const patience = parseInt(String(resolved.patience ?? 10), 10);
      const runName = resolved.runName ?? resolved['run-name'];
      const liveProgress = resolved.live !== false;

      const features = parseList(resolved.features as string | undefined);
      const exclude = parseList(resolved.exclude as string | undefined);

      // ── Validate model/task compatibility ─────────────────────────
      try {
        const { validateModelTask } = await import('../../core/model-registry');
        validateModelTask(model, task);
      } catch (err) {
        console.error(await errorMessage(
          'Invalid model/task combination',
          err instanceof Error ? err.message : String(err),
        ));
        process.exitCode = 1;
        return;
      }

      // ── Load data ─────────────────────────────────────────────────
      let headers: string[];
      let rows: string[][];

      try {
        const { loadData } = await import('../../data/loader');

        const result = await withSpinner(
          `Loading data from ${chalk.hex('#A78BFA').bold(source)}`,
          async () => loadData(source),
        );
        headers = result.headers;
        rows = result.rows;
      } catch (err) {
        console.error(await errorMessage(
          'Failed to load data',
          err instanceof Error ? err.message : String(err),
        ));
        process.exitCode = 1;
        return;
      }

      // Validate target column exists in headers
      if (!headers.includes(target)) {
        console.error(await errorMessage(
          `Target column "${target}" not found`,
          `Available columns: ${headers.join(', ')}\n` +
          `Use ${chalk.hex('#A78BFA')('neurolab inspect ' + source)} to see column details.`,
        ));
        process.exitCode = 1;
        return;
      }

      // ── Preprocess ────────────────────────────────────────────────
      let split: Awaited<ReturnType<typeof import('../../data/preprocess').preprocessDataset>>;
      let numClasses: number | undefined;

      try {
        const { preprocessDataset } = await import('../../data/preprocess');
        const { inferSchema } = await import('../../data/schema');

        split = await withSpinner(
          'Preprocessing dataset',
          async () => {
            return preprocessDataset(headers, rows, {
              target,
              features,
              exclude,
              normalize,
              standardize,
              timeCol,
              seqLen,
              lookahead,
            });
          },
        );

        // Determine number of classes for classification
        if (task === 'classification') {
          const schema = inferSchema(headers, rows);
          const targetCol = schema.columns.find((c) => c.name === target);
          if (targetCol) {
            numClasses = targetCol.unique;
          } else {
            // Fallback: count unique target values
            const uniqueTargets = new Set(split.trainTargets);
            numClasses = uniqueTargets.size;
          }
        }
      } catch (err) {
        console.error(await errorMessage(
          'Preprocessing failed',
          err instanceof Error ? err.message : String(err),
        ));
        process.exitCode = 1;
        return;
      }

      // ── Show training configuration ───────────────────────────────
      const totalSamples = split.train.length + split.val.length + split.test.length;
      console.log(
        await renderTrainingHeader({
          model: model.toUpperCase(),
          task,
          epochs,
          batchSize,
          learningRate: lr,
          optimizer,
          device,
          datasetRows: totalSamples,
          targetColumn: target,
          features: split.featureNames.length <= 20 ? split.featureNames : split.featureNames.slice(0, 20),
        }),
      );

      // Show split info
      const splitInfo = [
        `  ${chalk.hex('#6B7280')('Train:')} ${chalk.hex('#4ADE80')(split.train.length.toLocaleString())} samples`,
        `  ${chalk.hex('#6B7280')('Val:  ')} ${chalk.hex('#FBBF24')(split.val.length.toLocaleString())} samples`,
        `  ${chalk.hex('#6B7280')('Test: ')} ${chalk.hex('#60A5FA')(split.test.length.toLocaleString())} samples`,
        `  ${chalk.hex('#6B7280')('Features:')} ${chalk.hex('#E5E7EB')(split.featureNames.length.toString())} columns`,
      ];
      if (numClasses !== undefined) {
        splitInfo.push(`  ${chalk.hex('#6B7280')('Classes:')} ${chalk.hex('#A78BFA')(numClasses.toString())}`);
      }
      console.log(splitInfo.join('\n'));
      console.log();

      // ── Train ─────────────────────────────────────────────────────
      const trainOptions: TrainOptions = {
        source,
        target,
        features,
        exclude,
        task,
        model,
        epochs,
        batchSize,
        lr,
        layers,
        hidden,
        dropout,
        optimizer,
        loss,
        metric,
        valSplit,
        testSplit,
        seqLen,
        lookahead,
        normalize,
        standardize,
        device,
        seed,
        earlyStopping,
        patience,
        runName: runName as string | undefined,
        splitMode: timeCol ? 'chronological' : splitMode,
        timeCol,
      };

      console.log(await sectionHeader('Training'));

      // Track epochs for live display
      const epochUpdates: EpochUpdate[] = [];
      let lastLineLength = 0;

      const onEpoch = async (update: EpochUpdate): Promise<void> => {
        epochUpdates.push(update);

        if (liveProgress) {
          const line = await renderEpochProgress(
            update.epoch,
            epochs,
            update.train_loss,
            update.val_loss,
            update.metrics,
          );

          // Clear previous line and write new one
          if (lastLineLength > 0) {
            process.stdout.write('\r' + ' '.repeat(lastLineLength) + '\r');
          }
          process.stdout.write(line);
          lastLineLength = line.replace(/\x1b\[[0-9;]*m/g, '').length;

          // Print newline every 10 epochs or on last epoch for readability
          if (update.epoch % 10 === 0 || update.epoch === epochs) {
            process.stdout.write('\n');
            lastLineLength = 0;
          }
        }
      };

      let result: Awaited<ReturnType<typeof import('../../core/orchestrator').executeTraining>>;

      try {
        const { executeTraining } = await import('../../core/orchestrator');

        result = await executeTraining(
          trainOptions,
          split.train,
          split.val,
          split.test,
          split.trainTargets,
          split.valTargets,
          split.testTargets,
          split.featureNames,
          (update: EpochUpdate) => {
            // Fire-and-forget the async rendering
            onEpoch(update).catch(() => {});
          },
          numClasses,
        );
      } catch (err) {
        // Ensure we end up on a new line after live progress
        if (lastLineLength > 0) {
          process.stdout.write('\n');
        }
        console.error();
        console.error(await errorMessage(
          'Training failed',
          err instanceof Error ? err.message : String(err),
        ));
        process.exitCode = 1;
        return;
      }

      // Ensure we end up on a new line
      if (lastLineLength > 0) {
        process.stdout.write('\n');
      }

      // ── Loss chart ────────────────────────────────────────────────
      if (result.history.trainLoss.length > 1) {
        console.log(
          await renderLossChart({
            trainLoss: result.history.trainLoss,
            valLoss: result.history.valLoss.length > 0 ? result.history.valLoss : undefined,
          }),
        );
      }

      // ── Training summary ──────────────────────────────────────────
      const bestTrainIdx = result.summary.bestEpoch - 1;
      const bestTrainLoss = result.history.trainLoss[bestTrainIdx] ?? result.summary.trainLoss;

      console.log(
        await renderTrainingSummary({
          totalEpochs: result.history.epochs.length,
          bestEpoch: result.summary.bestEpoch,
          bestTrainLoss,
          bestValLoss: result.summary.bestValLoss,
          finalTrainLoss: result.summary.trainLoss,
          finalValLoss: result.summary.valLoss,
          totalDuration: formatDuration(result.summary.duration),
          metrics: Object.keys(result.summary.taskMetrics).length > 0
            ? result.summary.taskMetrics
            : undefined,
        }),
      );

      // ── Task metrics table ────────────────────────────────────────
      const taskMetrics = result.summary.taskMetrics;
      if (Object.keys(taskMetrics).length > 0) {
        console.log(await sectionHeader('Evaluation Metrics'));

        const metricsRows = Object.entries(taskMetrics).map(([name, value]) => {
          const formatted = name.toLowerCase().includes('acc') ||
            name.toLowerCase().includes('f1') ||
            name.toLowerCase().includes('auc')
            ? `${(value * 100).toFixed(2)}%`
            : value.toFixed(6);
          return [
            chalk.hex('#E5E7EB')(name),
            chalk.hex('#FB923C')(formatted),
          ];
        });

        console.log(await renderTable(['Metric', 'Value'], metricsRows, {
          colAligns: ['left', 'right'],
        }));
      }

      // ── Run saved info ────────────────────────────────────────────
      console.log(await successMessage(
        `Run saved: ${chalk.hex('#A78BFA').bold(result.runId)}` +
        (trainOptions.runName ? ` (${chalk.hex('#E5E7EB')(trainOptions.runName)})` : ''),
      ));
      console.log(
        `    ${chalk.hex('#6B7280')('Run directory:')} ${chalk.hex('#E5E7EB')(result.runDir)}`,
      );
      console.log();

      // ── Next steps ────────────────────────────────────────────────
      console.log(await suggestedCommands([
        {
          command: `neurolab show ${result.runId}`,
          description: 'View detailed run results',
        },
        {
          command: `neurolab eval ${result.runId}`,
          description: 'Evaluate on test data',
        },
        {
          command: `neurolab predict ${result.runId} --data new_data.csv`,
          description: 'Run predictions with this model',
        },
        {
          command: `neurolab plot ${result.runId}`,
          description: 'Generate training plots',
        },
      ]));
    });
}
