// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab CLI — inspect command
// Load a dataset and display rich schema, quality, and task analysis
// ─────────────────────────────────────────────────────────────────────────────

import { Command } from 'commander';

export function registerInspectCommand(program: Command): void {
  program
    .command('inspect')
    .argument('<source>', 'Path to dataset file (CSV / JSON) or URL')
    .description('Inspect a dataset: schema, statistics, quality warnings, and task suggestions')
    .option('--rows <n>', 'Maximum rows to sample for analysis', '10000')
    .action(async (source: string, _opts: { rows: string }) => {
      const { getChalk, getBoxen, getFigures } = await import('../../ui/esm-loader');
      const { renderCommandHeader } = await import('../../ui/banner');
      const {
        sectionHeader,

        warningMessage,
        infoMessage,
        suggestedCommands,
        keyValue,
      } = await import('../../ui/format');
      const { renderColumnsTable } = await import('../../ui/table');
      const { withSpinner } = await import('../../ui/progress');

      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();

      // ── Header ────────────────────────────────────────────────────────
      console.log(await renderCommandHeader('inspect'));

      // ── Load & inspect ────────────────────────────────────────────────
      let inspectResult: Awaited<ReturnType<typeof import('../../data/inspect').inspectDataset>>;

      try {
        const { inspectDataset } = await import('../../data/inspect');

        inspectResult = await withSpinner(
          `Loading and analyzing ${chalk.hex('#A78BFA').bold(source)}`,
          async () => inspectDataset(source),
        );
      } catch (err) {
        console.error();
        console.error(
          `  ${chalk.hex('#F87171')(figures.cross)} ${chalk.hex('#F87171').bold('Failed to load dataset')}`,
        );
        console.error(
          chalk.hex('#6B7280')(`  ${err instanceof Error ? err.message : String(err)}`),
        );
        console.error();
        process.exitCode = 1;
        return;
      }

      const { schema, warnings, suggestions, targetCandidates, likelyTask, duplicateRows, timeIndexCandidate } =
        inspectResult;

      // ── Source Summary Box ────────────────────────────────────────────
      const rowCountStr = schema.rowCount.toLocaleString();
      const colCountStr = schema.columns.length.toString();
      const numericCols = schema.columns.filter((c) => c.type === 'numeric').length;
      const categoricalCols = schema.columns.filter((c) => c.type === 'categorical').length;
      const datetimeCols = schema.columns.filter((c) => c.type === 'datetime').length;
      const missingTotal = schema.columns.reduce((sum, c) => sum + c.missing, 0);
      const totalCells = schema.rowCount * schema.columns.length;
      const missingPct = totalCells > 0 ? ((missingTotal / totalCells) * 100).toFixed(1) : '0.0';

      const summaryLines = [
        `${chalk.hex('#4ADE80')(figures.tick)}  ${chalk.hex('#5EAFF5').bold('Dataset Summary')}`,
        '',
        await keyValue('Source', chalk.hex('#A78BFA')(source)),
        await keyValue('Rows', chalk.hex('#E5E7EB')(rowCountStr)),
        await keyValue('Columns', chalk.hex('#E5E7EB')(colCountStr)),
        await keyValue('Numeric', chalk.hex('#FB923C')(numericCols.toString())),
        await keyValue('Categorical', chalk.hex('#A78BFA')(categoricalCols.toString())),
        await keyValue('Datetime', chalk.hex('#60A5FA')(datetimeCols.toString())),
        await keyValue('Missing Cells', missingTotal > 0
          ? chalk.hex('#FBBF24')(`${missingTotal.toLocaleString()} (${missingPct}%)`)
          : chalk.hex('#4ADE80')('0')),
        await keyValue('Duplicate Rows', duplicateRows > 0
          ? chalk.hex('#FBBF24')(duplicateRows.toLocaleString())
          : chalk.hex('#4ADE80')('0')),
      ];

      if (timeIndexCandidate) {
        summaryLines.push(
          await keyValue('Time Index', chalk.hex('#06B6D4')(timeIndexCandidate)),
        );
      }

      console.log(
        boxen(summaryLines.join('\n'), {
          padding: { top: 0, bottom: 0, left: 1, right: 1 },
          margin: { top: 1, bottom: 0, left: 1, right: 1 },
          borderStyle: 'round',
          borderColor: '#5EAFF5',
        }),
      );

      // ── Column Details Table ──────────────────────────────────────────
      console.log(await sectionHeader('Column Details'));

      const columnInfos = schema.columns.map((col) => ({
        name: col.name,
        dtype: col.type,
        nonNull: schema.rowCount - col.missing,
        totalRows: schema.rowCount,
        unique: col.unique,
        mean: col.mean,
        std: col.std,
        min: col.min,
        max: col.max,
      }));

      console.log(await renderColumnsTable(columnInfos));

      // ── Target Candidates ─────────────────────────────────────────────
      if (targetCandidates.length > 0) {
        console.log(await sectionHeader('Target Candidates'));

        const topN = targetCandidates.slice(0, 5);
        for (let i = 0; i < topN.length; i++) {
          const name = topN[i]!;
          const col = schema.columns.find((c) => c.name === name);
          const rank = i === 0
            ? chalk.hex('#4ADE80').bold(' (recommended)')
            : '';

          const typeStr = col
            ? chalk.hex('#6B7280')(` [${col.type}]`)
            : '';

          const icon = i === 0
            ? chalk.hex('#4ADE80')(figures.tick)
            : chalk.hex('#6B7280')('\u25CB');

          console.log(`  ${icon} ${chalk.hex('#E5E7EB').bold(name)}${typeStr}${rank}`);
        }
      }

      // ── Task Suggestion ───────────────────────────────────────────────
      if (likelyTask) {
        console.log(await sectionHeader('Suggested Task'));
        console.log(await infoMessage(`Likely task: ${chalk.hex('#A78BFA').bold(likelyTask)}`));

        if (targetCandidates[0]) {
          const target = targetCandidates[0];
          // Map the human-readable task to a neurolab TaskType
          let taskFlag = 'regression';
          if (likelyTask.includes('classification')) taskFlag = 'classification';
          if (likelyTask.includes('time-series forecasting') || likelyTask.includes('timeseries')) {
            taskFlag = 'timeseries_forecasting';
          }

          console.log(
            await infoMessage(
              `Quick start: ${chalk.hex('#A78BFA')(`neurolab train ${source} --target ${target} --task ${taskFlag}`)}`,
            ),
          );
        }
      }

      // ── Warnings ──────────────────────────────────────────────────────
      if (warnings.length > 0) {
        console.log(await sectionHeader('Warnings'));

        for (const warning of warnings) {
          console.log(await warningMessage(warning));
        }
      }

      // ── Suggestions ───────────────────────────────────────────────────
      if (suggestions.length > 0) {
        console.log(await sectionHeader('Suggestions'));

        for (const suggestion of suggestions) {
          console.log(await infoMessage(suggestion));
        }
      }

      // ── Next Steps ────────────────────────────────────────────────────
      const nextCmds: Array<{ command: string; description: string }> = [];

      if (targetCandidates[0]) {
        nextCmds.push({
          command: `neurolab train ${source} --target ${targetCandidates[0]}`,
          description: 'Train a model on this dataset',
        });
      } else {
        nextCmds.push({
          command: `neurolab train ${source} --target <column>`,
          description: 'Train a model (specify your target)',
        });
      }

      nextCmds.push({
        command: 'neurolab models',
        description: 'Browse available model architectures',
      });

      console.log(await suggestedCommands(nextCmds));
    });
}
