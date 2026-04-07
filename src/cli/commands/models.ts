// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab models [model_name]`
// List supported models or show details for a specific model
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import { listModels, getModelInfo } from '../../core/model-registry';
import { getChalk, getBoxen, getFigures } from '../../ui/esm-loader';
import { renderTable } from '../../ui/table';
import { sectionHeader, keyValue } from '../../ui/format';
import { Colors, BoxChars } from '../../ui/theme';
import { ModelInfo, ModelType, TaskType } from '../../core/types';

const TASK_LABELS: Record<TaskType, string> = {
  regression: 'Regression',
  classification: 'Classification',
  timeseries_forecasting: 'Time Series Forecasting',
};

export function registerModelsCommand(program: Command): void {
  program
    .command('models [model_name]')
    .description('List supported models or show details for a specific model')
    .action(async (modelName?: string) => {
      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();

      try {
        if (modelName) {
          await showModelDetails(modelName as ModelType, chalk, boxen, figures);
        } else {
          await showAllModels(chalk);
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

async function showAllModels(
  chalk: any,
): Promise<void> {
  const models = listModels();

  // Header
  const header =
    chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Supported Models`) +
    chalk.hex(Colors.muted)(` (${models.length} architectures)`);
  console.log('\n' + header + '\n');

  // Build table
  const headers = ['Name', 'Architecture', 'Description', 'Supported Tasks'];
  const rows: string[][] = [];

  for (const model of models) {
    const taskBadges = model.supportedTasks
      .map(t => chalk.hex(Colors.accent)(TASK_LABELS[t] || t))
      .join(chalk.hex(Colors.muted)(', '));

    const seqBadge = model.requiresSequence
      ? chalk.hex(Colors.warning)(' [seq]')
      : '';

    rows.push([
      chalk.hex(Colors.accent).bold(model.name.toUpperCase()) + seqBadge,
      chalk.hex(Colors.text)(model.displayName),
      chalk.hex(Colors.muted)(truncate(model.description, 50)),
      taskBadges,
    ]);
  }

  const table = await renderTable(headers, rows);
  console.log(table);

  // Task summary
  console.log(
    chalk.hex(Colors.muted)(
      `  Tip: ${chalk.white('neurolab models <name>')} for detailed info. ` +
      `Models marked ${chalk.hex(Colors.warning)('[seq]')} require sequential input.\n`
    )
  );
}

async function showModelDetails(
  modelName: ModelType,
  chalk: any,
  boxen: any,
  figures: any,
): Promise<void> {
  const model: ModelInfo = getModelInfo(modelName);

  // Title box
  const titleContent =
    chalk.hex(Colors.primary).bold(`${BoxChars.diamond} ${model.displayName}`) +
    '\n' +
    chalk.hex(Colors.text)(model.description);

  console.log('\n' + boxen(titleContent, {
    padding: { top: 1, bottom: 1, left: 2, right: 2 },
    margin: { top: 0, bottom: 0, left: 1, right: 1 },
    borderStyle: 'round',
    borderColor: Colors.primary,
  }));

  // Details section
  console.log(await sectionHeader('Model Details'));
  console.log(await keyValue('Name', model.name));
  console.log(await keyValue('Display Name', model.displayName));
  console.log(await keyValue('Sequential Input', model.requiresSequence ? 'Yes' : 'No'));

  // Supported tasks
  console.log(await sectionHeader('Supported Tasks'));
  for (const task of model.supportedTasks) {
    const label = TASK_LABELS[task] || task;
    const icon = chalk.hex(Colors.success)(figures.tick);
    console.log(`  ${icon} ${chalk.hex(Colors.text)(label)}`);
  }

  // Default hyperparameters
  console.log(await sectionHeader('Default Hyperparameters'));
  const defaults = model.defaultConfig;
  const hpEntries = Object.entries(defaults).filter(
    ([, v]) => v !== undefined
  );

  const hpHeaders = ['Parameter', 'Default Value'];
  const hpRows: string[][] = hpEntries.map(([key, value]) => {
    let formatted: string;
    if (key === 'lr' && typeof value === 'number') {
      formatted = (value as number).toExponential(2);
    } else {
      formatted = String(value);
    }
    return [
      chalk.hex(Colors.text)(key),
      chalk.hex(Colors.metric)(formatted),
    ];
  });

  const hpTable = await renderTable(hpHeaders, hpRows, {
    colAligns: ['left', 'right'],
  });
  console.log(hpTable);

  // Quick start example
  const exampleTask = model.supportedTasks[0]!;
  const exampleCmd = `neurolab train data.csv --target col --model ${model.name} --task ${exampleTask}`;
  console.log(
    chalk.hex(Colors.muted)('  Quick start: ') +
    chalk.hex(Colors.accent)(exampleCmd) +
    '\n'
  );
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + '\u2026';
}
