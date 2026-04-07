#!/usr/bin/env node

import { Command } from 'commander';
import { registerInitCommand } from './commands/init';
import { registerInspectCommand } from './commands/inspect';
import { registerTrainCommand } from './commands/train';
import { registerEvalCommand } from './commands/eval';
import { registerPredictCommand } from './commands/predict';
import { registerRunsCommand } from './commands/runs';
import { registerShowCommand } from './commands/show';
import { registerCompareCommand } from './commands/compare';
import { registerModelsCommand } from './commands/models';
import { registerPlotCommand } from './commands/plot';
import { registerAskCommand } from './commands/ask';
import { registerDoctorCommand } from './commands/doctor';
import { registerConfigCommand } from './commands/config';

const VERSION = '0.1.0';

async function main() {
  const program = new Command();

  program
    .name('neurolab')
    .description('Research-grade neural network laboratory for the terminal')
    .version(VERSION, '-v, --version', 'Display NeuroLab version')
    .configureHelp({
      sortSubcommands: false,
      sortOptions: false,
    });

  // Register all commands
  registerInitCommand(program);
  registerInspectCommand(program);
  registerTrainCommand(program);
  registerEvalCommand(program);
  registerPredictCommand(program);
  registerRunsCommand(program);
  registerShowCommand(program);
  registerCompareCommand(program);
  registerModelsCommand(program);
  registerPlotCommand(program);
  registerAskCommand(program);
  registerDoctorCommand(program);
  registerConfigCommand(program);

  // Show banner for bare "neurolab" command
  program.action(async () => {
    const { renderBanner } = await import('../ui/banner');
    console.log(await renderBanner(VERSION));

    const { getChalk } = await import('../ui/esm-loader');
    const chalk = await getChalk();

    console.log();
    console.log(chalk.bold('  Quick Start'));
    console.log(chalk.dim('  ──────────────────────────────────────'));
    console.log(`  ${chalk.cyan('neurolab init')}              Initialize a project`);
    console.log(`  ${chalk.cyan('neurolab inspect data.csv')}  Inspect a dataset`);
    console.log(`  ${chalk.cyan('neurolab train data.csv')}    Train a model`);
    console.log(`  ${chalk.cyan('neurolab ask "..."')}         AI command generation`);
    console.log(`  ${chalk.cyan('neurolab doctor')}            Check environment`);
    console.log();
    console.log(chalk.dim(`  Run ${chalk.white('neurolab <command> --help')} for detailed usage.`));
    console.log();
  });

  await program.parseAsync(process.argv);
}

main().catch(async (err) => {
  try {
    const { getChalk } = await import('../ui/esm-loader');
    const chalk = await getChalk();
    console.error();
    console.error(chalk.red.bold('  Error'));
    console.error(chalk.red(`  ${err instanceof Error ? err.message : String(err)}`));
    if (err instanceof Error && err.stack) {
      const stackLines = err.stack.split('\n').slice(1, 4);
      for (const line of stackLines) {
        console.error(chalk.dim(`  ${line.trim()}`));
      }
    }
    console.error();
  } catch {
    console.error('Error:', err instanceof Error ? err.message : String(err));
  }
  process.exit(1);
});
