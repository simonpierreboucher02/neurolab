// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab CLI — predict command
// Run inference with a saved model and display or export predictions
// ─────────────────────────────────────────────────────────────────────────────

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';

export function registerPredictCommand(program: Command): void {
  program
    .command('predict')
    .argument('<run_id>', 'Run ID of the trained model (e.g. run_001)')
    .description('Run predictions using a trained model')
    .requiredOption('--data <path>', 'Path to input data for prediction (CSV / JSON)')
    .option('--output <path>', 'Save predictions to file instead of printing to terminal')
    .option('--format <fmt>', 'Output format: csv or json (default: csv)', 'csv')
    .option('--device <dev>', 'Compute device: cpu, cuda, mps', 'cpu')
    .action(async (
      runId: string,
      opts: { data: string; output?: string; format: string; device: string },
    ) => {
      const { getChalk, getBoxen } = await import('../../ui/esm-loader');
      const { renderCommandHeader } = await import('../../ui/banner');
      const {
        sectionHeader,
        errorMessage,
        successMessage,
        keyValue,
        suggestedCommands,
      } = await import('../../ui/format');
      const { renderTable } = await import('../../ui/table');
      const { withSpinner } = await import('../../ui/progress');

      const chalk = await getChalk();
      const boxen = await getBoxen();

      // ── Header ──────────────────────────────────────────────────────
      console.log(await renderCommandHeader('predict'));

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

      // Verify input data exists
      if (!fs.existsSync(opts.data)) {
        console.error(await errorMessage(
          'Input data not found',
          `File not found: ${opts.data}`,
        ));
        process.exitCode = 1;
        return;
      }

      // Validate output format
      const format = opts.format.toLowerCase();
      if (format !== 'csv' && format !== 'json') {
        console.error(await errorMessage(
          'Invalid output format',
          `Supported formats: csv, json. Got: "${opts.format}"`,
        ));
        process.exitCode = 1;
        return;
      }

      // ── Show prediction info ──────────────────────────────────────
      const infoBox = boxen(
        [
          `${chalk.hex('#5EAFF5').bold('Prediction')} ${chalk.hex('#6B7280')('with')} ${chalk.hex('#A78BFA').bold(runId)}`,
          '',
          await keyValue('Model', chalk.hex('#A78BFA')(runConfig.model.toUpperCase())),
          await keyValue('Task', chalk.hex('#E5E7EB')(runConfig.task)),
          await keyValue('Target', chalk.hex('#E5E7EB')(runConfig.target)),
          await keyValue('Input', chalk.hex('#06B6D4')(opts.data)),
          opts.output
            ? await keyValue('Output', chalk.hex('#4ADE80')(opts.output))
            : await keyValue('Output', chalk.hex('#6B7280')('Terminal')),
        ].join('\n'),
        {
          padding: { top: 0, bottom: 0, left: 1, right: 1 },
          margin: { top: 0, bottom: 0, left: 1, right: 1 },
          borderStyle: 'round',
          borderColor: '#5EAFF5',
        },
      );
      console.log(infoBox);

      // ── Load and preprocess input data ────────────────────────────
      let inputData: number[][];
      let featureCount: number;
      let rawHeaders: string[];
      let rawRows: string[][];

      try {
        const { loadData } = await import('../../data/loader');
        const { preprocessDataset } = await import('../../data/preprocess');

        const rawResult = await withSpinner(
          `Loading input data from ${chalk.hex('#A78BFA').bold(opts.data)}`,
          async () => loadData(opts.data),
        );

        rawHeaders = rawResult.headers;
        rawRows = rawResult.rows;

        // For prediction, we may not have the target column in the input data.
        // If the target column exists, include it for preprocessing compatibility,
        // then discard it. If not, create a dummy column.
        let headersForPreprocess = rawHeaders;
        let rowsForPreprocess = rawRows;

        if (!rawHeaders.includes(runConfig.target)) {
          // Add a dummy target column with zeros
          headersForPreprocess = [...rawHeaders, runConfig.target];
          rowsForPreprocess = rawRows.map((row) => [...row, '0']);
        }

        const split = preprocessDataset(headersForPreprocess, rowsForPreprocess, {
          target: runConfig.target,
          features: runConfig.features,
          exclude: runConfig.exclude,
          normalize: runConfig.hyperparameters.normalize,
          standardize: runConfig.hyperparameters.standardize,
          timeCol: runConfig.timeCol,
          seqLen: runConfig.hyperparameters.seqLen,
          lookahead: runConfig.hyperparameters.lookahead,
        });

        // Combine all data from the split for prediction
        inputData = [...split.train, ...split.val, ...split.test];
        featureCount = split.featureNames.length;
      } catch (err) {
        console.error(await errorMessage(
          'Failed to preprocess input data',
          err instanceof Error ? err.message : String(err),
        ));
        process.exitCode = 1;
        return;
      }

      if (inputData.length === 0) {
        console.error(await errorMessage(
          'No prediction samples',
          'The input dataset is empty after preprocessing.',
        ));
        process.exitCode = 1;
        return;
      }

      console.log(await successMessage(
        `Prepared ${chalk.hex('#E5E7EB').bold(inputData.length.toLocaleString())} samples for prediction`,
      ));

      // ── Save input data to temp files for the Python backend ──────
      const tmpDir = path.join(require('os').tmpdir(), `neurolab-predict-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      const inputDataPath = path.join(tmpDir, 'predict_data.json');
      fs.writeFileSync(inputDataPath, JSON.stringify(inputData));

      // ── Determine output size ─────────────────────────────────────
      let outputSize = 1;
      let numClasses: number | undefined;
      if (runConfig.task === 'classification') {
        // Read numClasses from the run's training metrics if available
        try {
          const { loadRunMetrics } = await import('../../runs/manager');
          const metrics = loadRunMetrics(runId);
          // Estimate from task metrics or default
          const classKeys = Object.keys(metrics.taskMetrics).filter((k) =>
            k.toLowerCase().includes('class'),
          );
          // Fallback: check model config or use a reasonable default
          numClasses = classKeys.length > 0 ? classKeys.length : 2;
        } catch {
          numClasses = 2;
        }
        outputSize = numClasses;
      }

      // ── Run prediction ────────────────────────────────────────────
      let predictions: number[];

      try {
        const { runPrediction } = await import('../../core/bridge');
        const { getModelInfo } = await import('../../core/model-registry');

        const modelInfo = getModelInfo(runConfig.model);

        const result = await withSpinner(
          'Running inference',
          async () =>
            runPrediction({
              modelPath: runArtifacts.modelPath,
              model: runConfig.model,
              task: runConfig.task,
              data: inputDataPath,
              inputSize: featureCount,
              outputSize,
              seqLen: modelInfo.requiresSequence ? runConfig.hyperparameters.seqLen : undefined,
              layers: runConfig.hyperparameters.layers,
              hidden: runConfig.hyperparameters.hidden,
              device: opts.device,
              numClasses,
            }),
        );

        predictions = result.predictions;
      } catch (err) {
        console.error(await errorMessage(
          'Prediction failed',
          err instanceof Error ? err.message : String(err),
        ));
        // Clean up temp files
        fs.rmSync(tmpDir, { recursive: true, force: true });
        process.exitCode = 1;
        return;
      }

      // Clean up temp files
      fs.rmSync(tmpDir, { recursive: true, force: true });

      // ── Output predictions ────────────────────────────────────────
      if (opts.output) {
        // Save to file
        const outputPath = path.resolve(opts.output);
        const outputDir = path.dirname(outputPath);

        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }

        if (format === 'json') {
          const jsonOutput = predictions.map((pred, i) => ({
            index: i,
            prediction: pred,
          }));
          fs.writeFileSync(outputPath, JSON.stringify(jsonOutput, null, 2), 'utf-8');
        } else {
          // CSV
          const lines = ['index,prediction'];
          for (let i = 0; i < predictions.length; i++) {
            lines.push(`${i},${predictions[i]}`);
          }
          fs.writeFileSync(outputPath, lines.join('\n') + '\n', 'utf-8');
        }

        console.log();
        console.log(await successMessage(
          `Predictions saved to ${chalk.hex('#A78BFA').bold(outputPath)}`,
        ));
        console.log(
          `    ${chalk.hex('#6B7280')('Format:')} ${chalk.hex('#E5E7EB')(format.toUpperCase())}` +
          `  ${chalk.hex('#6B7280')('Samples:')} ${chalk.hex('#E5E7EB')(predictions.length.toLocaleString())}`,
        );
        console.log();
      } else {
        // Display in terminal
        console.log(await sectionHeader('Predictions'));

        // Show summary statistics
        const numPredictions = predictions.length;
        const minPred = Math.min(...predictions);
        const maxPred = Math.max(...predictions);
        const meanPred = predictions.reduce((a, b) => a + b, 0) / numPredictions;

        const statsRows = [
          [chalk.hex('#E5E7EB')('Count'), chalk.hex('#FB923C')(numPredictions.toLocaleString())],
          [chalk.hex('#E5E7EB')('Min'), chalk.hex('#FB923C')(minPred.toFixed(4))],
          [chalk.hex('#E5E7EB')('Max'), chalk.hex('#FB923C')(maxPred.toFixed(4))],
          [chalk.hex('#E5E7EB')('Mean'), chalk.hex('#FB923C')(meanPred.toFixed(4))],
        ];

        console.log(await renderTable(['Statistic', 'Value'], statsRows, {
          colAligns: ['left', 'right'],
        }));

        // Show first N predictions in a table
        const displayLimit = Math.min(predictions.length, 25);
        const predRows: string[][] = [];

        for (let i = 0; i < displayLimit; i++) {
          const pred = predictions[i]!;
          const formattedPred = runConfig.task === 'classification'
            ? `Class ${Math.round(pred)}`
            : pred.toFixed(6);

          predRows.push([
            chalk.hex('#6B7280')((i + 1).toString()),
            chalk.hex('#E5E7EB')(formattedPred),
          ]);
        }

        console.log(await renderTable(['#', `Predicted ${runConfig.target}`], predRows, {
          colAligns: ['right', 'right'],
        }));

        if (predictions.length > displayLimit) {
          console.log(
            chalk.hex('#6B7280')(
              `  ... and ${(predictions.length - displayLimit).toLocaleString()} more predictions.` +
              ` Use --output to save all predictions to a file.`,
            ),
          );
          console.log();
        }
      }

      // ── Next steps ────────────────────────────────────────────────
      const nextCmds: Array<{ command: string; description: string }> = [];

      if (!opts.output) {
        nextCmds.push({
          command: `neurolab predict ${runId} --data ${opts.data} --output predictions.csv`,
          description: 'Save predictions to file',
        });
      }

      nextCmds.push({
        command: `neurolab eval ${runId}`,
        description: 'Evaluate model performance',
      });
      nextCmds.push({
        command: `neurolab show ${runId}`,
        description: 'View run details',
      });

      console.log(await suggestedCommands(nextCmds));
    });
}
