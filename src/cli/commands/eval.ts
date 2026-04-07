// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab CLI — eval command
// Evaluate a saved run on test data (or a custom evaluation dataset)
// ─────────────────────────────────────────────────────────────────────────────

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';

export function registerEvalCommand(program: Command): void {
  program
    .command('eval')
    .argument('<run_id>', 'Run ID to evaluate (e.g. run_001)')
    .description('Evaluate a trained model on test data or a custom dataset')
    .option('--data <path>', 'Path to custom evaluation dataset (CSV / JSON). Uses saved test data if omitted.')
    .option('--device <dev>', 'Compute device: cpu, cuda, mps', 'cpu')
    .action(async (runId: string, opts: { data?: string; device: string }) => {
      const { getChalk, getBoxen } = await import('../../ui/esm-loader');
      const { renderCommandHeader } = await import('../../ui/banner');
      const {
        sectionHeader,
        errorMessage,
        successMessage,
        keyValue,
        suggestedCommands,
        formatMetricValue,
      } = await import('../../ui/format');
      const { renderTable, renderMetricsTable } = await import('../../ui/table');
      const { withSpinner } = await import('../../ui/progress');

      const chalk = await getChalk();
      const boxen = await getBoxen();

      // ── Header ──────────────────────────────────────────────────────
      console.log(await renderCommandHeader('eval'));

      // ── Load run artifacts ────────────────────────────────────────
      let runConfig: import('../../core/types').RunConfig;
      let runArtifacts: import('../../core/types').RunArtifacts;

      try {
        const { loadRunConfig, getRunArtifacts } = await import('../../runs/manager');

        runConfig = loadRunConfig(runId);
        runArtifacts = getRunArtifacts(runId);
      } catch (err) {
        console.error(await errorMessage(
          `Run "${runId}" not found`,
          `${err instanceof Error ? err.message : String(err)}\n` +
          `Use ${chalk.hex('#A78BFA')('neurolab runs')} to list available runs.`,
        ));
        process.exitCode = 1;
        return;
      }

      // Verify model file exists
      if (!fs.existsSync(runArtifacts.modelPath)) {
        console.error(await errorMessage(
          'Model file not found',
          `Expected model at: ${runArtifacts.modelPath}\n` +
          'The model may not have been saved during training.',
        ));
        process.exitCode = 1;
        return;
      }

      // ── Show run info ─────────────────────────────────────────────
      const infoBox = boxen(
        [
          `${chalk.hex('#5EAFF5').bold('Evaluating Run')} ${chalk.hex('#A78BFA').bold(runId)}`,
          '',
          await keyValue('Model', chalk.hex('#A78BFA')(runConfig.model.toUpperCase())),
          await keyValue('Task', chalk.hex('#E5E7EB')(runConfig.task)),
          await keyValue('Target', chalk.hex('#E5E7EB')(runConfig.target)),
          await keyValue('Source', chalk.hex('#6B7280')(runConfig.source)),
          opts.data
            ? await keyValue('Eval Data', chalk.hex('#06B6D4')(opts.data))
            : await keyValue('Eval Data', chalk.hex('#6B7280')('Saved test split')),
        ].join('\n'),
        {
          padding: { top: 0, bottom: 0, left: 1, right: 1 },
          margin: { top: 0, bottom: 0, left: 1, right: 1 },
          borderStyle: 'round',
          borderColor: '#5EAFF5',
        },
      );
      console.log(infoBox);

      // ── Prepare evaluation data ───────────────────────────────────
      let evalData: number[][];
      let evalTargets: number[];
      let featureCount: number;

      if (opts.data) {
        // Load and preprocess custom evaluation data
        try {
          const { loadData } = await import('../../data/loader');
          const { preprocessDataset } = await import('../../data/preprocess');

          const rawData = await withSpinner(
            `Loading evaluation data from ${chalk.hex('#A78BFA').bold(opts.data)}`,
            async () => loadData(opts.data!),
          );

          // Validate target column exists in the eval dataset
          if (!rawData.headers.includes(runConfig.target)) {
            console.error(await errorMessage(
              `Target column "${runConfig.target}" not found in evaluation data`,
              `Available columns: ${rawData.headers.join(', ')}`,
            ));
            process.exitCode = 1;
            return;
          }

          const split = preprocessDataset(rawData.headers, rawData.rows, {
            target: runConfig.target,
            features: runConfig.features,
            exclude: runConfig.exclude,
            normalize: runConfig.hyperparameters.normalize,
            standardize: runConfig.hyperparameters.standardize,
            timeCol: runConfig.timeCol,
            seqLen: runConfig.hyperparameters.seqLen,
            lookahead: runConfig.hyperparameters.lookahead,
          });

          // Use entire dataset for evaluation (combine all splits)
          evalData = [...split.train, ...split.val, ...split.test];
          evalTargets = [...split.trainTargets, ...split.valTargets, ...split.testTargets];
          featureCount = split.featureNames.length;
        } catch (err) {
          console.error(await errorMessage(
            'Failed to load evaluation data',
            err instanceof Error ? err.message : String(err),
          ));
          process.exitCode = 1;
          return;
        }
      } else {
        // Use saved test data from the run directory
        const { getRunDir } = await import('../../runs/manager');
        const runDir = getRunDir(runId);
        const testDataPath = path.join(runDir, 'data', 'test_data.json');
        const testTargetsPath = path.join(runDir, 'data', 'test_targets.json');

        if (!fs.existsSync(testDataPath) || !fs.existsSync(testTargetsPath)) {
          console.error(await errorMessage(
            'No saved test data found',
            'Use --data <path> to specify a custom evaluation dataset.',
          ));
          process.exitCode = 1;
          return;
        }

        try {
          evalData = JSON.parse(fs.readFileSync(testDataPath, 'utf-8')) as number[][];
          evalTargets = JSON.parse(fs.readFileSync(testTargetsPath, 'utf-8')) as number[];
          featureCount = evalData[0]?.length ?? 0;
        } catch (err) {
          console.error(await errorMessage(
            'Failed to read saved test data',
            err instanceof Error ? err.message : String(err),
          ));
          process.exitCode = 1;
          return;
        }
      }

      if (evalData.length === 0) {
        console.error(await errorMessage(
          'No evaluation samples',
          'The evaluation dataset is empty after preprocessing.',
        ));
        process.exitCode = 1;
        return;
      }

      console.log(await successMessage(
        `Loaded ${chalk.hex('#E5E7EB').bold(evalData.length.toLocaleString())} evaluation samples`,
      ));

      // ── Save eval data to temp files for the Python backend ───────
      const tmpDir = path.join(require('os').tmpdir(), `neurolab-eval-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      const evalDataPath = path.join(tmpDir, 'eval_data.json');
      const evalTargetsPath = path.join(tmpDir, 'eval_targets.json');
      fs.writeFileSync(evalDataPath, JSON.stringify(evalData));
      fs.writeFileSync(evalTargetsPath, JSON.stringify(evalTargets));

      // ── Determine output size ─────────────────────────────────────
      let outputSize = 1;
      let numClasses: number | undefined;
      if (runConfig.task === 'classification') {
        const uniqueTargets = new Set(evalTargets);
        numClasses = uniqueTargets.size;
        outputSize = numClasses;
      }

      // ── Run evaluation ────────────────────────────────────────────
      let evalResult: import('../../core/bridge').EvalResult;

      try {
        const { runEvaluation } = await import('../../core/bridge');
        const { getModelInfo } = await import('../../core/model-registry');

        const modelInfo = getModelInfo(runConfig.model);

        evalResult = await withSpinner(
          'Running evaluation',
          async () =>
            runEvaluation({
              modelPath: runArtifacts.modelPath,
              model: runConfig.model,
              task: runConfig.task,
              data: evalDataPath,
              targets: evalTargetsPath,
              inputSize: featureCount,
              outputSize,
              seqLen: modelInfo.requiresSequence ? runConfig.hyperparameters.seqLen : undefined,
              layers: runConfig.hyperparameters.layers,
              hidden: runConfig.hyperparameters.hidden,
              device: opts.device,
              numClasses,
            }),
        );
      } catch (err) {
        console.error(await errorMessage(
          'Evaluation failed',
          err instanceof Error ? err.message : String(err),
        ));
        // Clean up temp files
        fs.rmSync(tmpDir, { recursive: true, force: true });
        process.exitCode = 1;
        return;
      }

      // Clean up temp files
      fs.rmSync(tmpDir, { recursive: true, force: true });

      // ── Display results ───────────────────────────────────────────
      console.log(await sectionHeader('Evaluation Results'));

      const metricEntries = Object.entries(evalResult.metrics).map(([name, value]) => {
        const isHigherBetter = name.toLowerCase().includes('acc') ||
          name.toLowerCase().includes('f1') ||
          name.toLowerCase().includes('auc') ||
          name.toLowerCase().includes('r2') ||
          name.toLowerCase().includes('precision') ||
          name.toLowerCase().includes('recall');

        return {
          name,
          value,
          higherIsBetter: isHigherBetter,
        };
      });

      console.log(await renderMetricsTable(metricEntries));

      // ── Comparison with training metrics ──────────────────────────
      try {
        const { loadRunMetrics } = await import('../../runs/manager');
        const trainMetrics = loadRunMetrics(runId);

        if (Object.keys(trainMetrics.taskMetrics).length > 0) {
          console.log(await sectionHeader('Training vs Evaluation'));

          const compRows: string[][] = [];
          for (const [name, evalValue] of Object.entries(evalResult.metrics)) {
            const trainValue = trainMetrics.taskMetrics[name];
            if (trainValue !== undefined) {
              const delta = evalValue - trainValue;
              const deltaStr = delta >= 0
                ? chalk.hex('#4ADE80')(`+${delta.toFixed(4)}`)
                : chalk.hex('#F87171')(delta.toFixed(4));

              compRows.push([
                chalk.hex('#E5E7EB')(name),
                chalk.hex('#FB923C')(formatMetricValue(trainValue, name)),
                chalk.hex('#A78BFA')(formatMetricValue(evalValue, name)),
                deltaStr,
              ]);
            }
          }

          if (compRows.length > 0) {
            console.log(await renderTable(
              ['Metric', 'Training', 'Evaluation', 'Delta'],
              compRows,
              { colAligns: ['left', 'right', 'right', 'right'] },
            ));
          }
        }
      } catch {
        // Training metrics not available, skip comparison
      }

      // ── Next steps ────────────────────────────────────────────────
      console.log(await suggestedCommands([
        {
          command: `neurolab predict ${runId} --data data.csv`,
          description: 'Run predictions with this model',
        },
        {
          command: `neurolab show ${runId}`,
          description: 'View full run details',
        },
        {
          command: `neurolab plot ${runId}`,
          description: 'Generate training plots',
        },
      ]));
    });
}
