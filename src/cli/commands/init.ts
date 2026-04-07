// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab CLI — init command
// Initialize a new NeuroLab project with config, directories, and scaffolding
// ─────────────────────────────────────────────────────────────────────────────

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';

/** Default project configuration written to neurolab.config.json. */
const DEFAULT_CONFIG = {
  $schema: 'https://neurolab.dev/schema/config.json',
  project: 'my-neurolab-project',
  runsDir: '.neurolab/runs',
  exportsDir: 'exports',
  modelsDir: 'models',
  plotsDir: 'plots',
  defaults: {
    model: 'mlp',
    task: 'regression',
    epochs: 100,
    batchSize: 32,
    lr: 0.001,
    layers: 3,
    hidden: 128,
    dropout: 0.2,
    optimizer: 'adam',
    valSplit: 0.15,
    testSplit: 0.15,
    normalize: false,
    standardize: false,
    device: 'cpu',
    seed: 42,
    earlyStopping: false,
    patience: 10,
  },
};

/** Directories to scaffold during init. */
const PROJECT_DIRS = [
  'data',
  '.neurolab/runs',
  'exports',
  'models',
  'plots',
];

const CONFIG_FILENAME = 'neurolab.config.json';

export function registerInitCommand(program: Command): void {
  program
    .command('init')
    .description('Initialize a new NeuroLab project in the current directory')
    .option('-f, --force', 'Overwrite existing configuration', false)
    .option('-n, --name <name>', 'Project name')
    .action(async (opts: { force: boolean; name?: string }) => {
      const { getChalk, getBoxen, getFigures } = await import('../../ui/esm-loader');
      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();

      const cwd = process.cwd();
      const configPath = path.join(cwd, CONFIG_FILENAME);

      // ── Guard: config already exists ──────────────────────────────────
      if (fs.existsSync(configPath) && !opts.force) {
        console.error();
        console.error(
          `  ${chalk.hex('#F87171')(figures.cross)} ${chalk.hex('#F87171').bold('Project already initialized')}`,
        );
        console.error(
          chalk.hex('#6B7280')(`  ${configPath} already exists. Use ${chalk.white('--force')} to overwrite.`),
        );
        console.error();
        process.exitCode = 1;
        return;
      }

      // ── Write config ──────────────────────────────────────────────────
      const config = { ...DEFAULT_CONFIG };
      if (opts.name) {
        config.project = opts.name;
      } else {
        // Derive from directory name
        config.project = path.basename(cwd);
      }

      fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');

      // ── Create directories ────────────────────────────────────────────
      const createdDirs: string[] = [];
      const existingDirs: string[] = [];

      for (const dir of PROJECT_DIRS) {
        const fullPath = path.join(cwd, dir);
        if (fs.existsSync(fullPath)) {
          existingDirs.push(dir);
        } else {
          fs.mkdirSync(fullPath, { recursive: true });
          createdDirs.push(dir);
        }
      }

      // ── Write .gitkeep files so empty dirs are tracked ────────────────
      for (const dir of PROJECT_DIRS) {
        const gitkeep = path.join(cwd, dir, '.gitkeep');
        if (!fs.existsSync(gitkeep)) {
          fs.writeFileSync(gitkeep, '', 'utf-8');
        }
      }

      // ── Success output ────────────────────────────────────────────────
      const tick = chalk.hex('#4ADE80')(figures.tick);
      const bullet = chalk.hex('#6B7280')('\u2022');

      const header = chalk.hex('#06B6D4').bold('NeuroLab Project Initialized');
      const projectLine = chalk.hex('#6B7280')('Project: ') + chalk.hex('#E5E7EB').bold(config.project);
      const pathLine = chalk.hex('#6B7280')('Path:    ') + chalk.hex('#E5E7EB')(cwd);

      const banner = boxen(
        `${chalk.hex('#4ADE80')(figures.tick)}  ${header}\n\n${projectLine}\n${pathLine}`,
        {
          padding: { top: 0, bottom: 0, left: 1, right: 1 },
          margin: { top: 1, bottom: 0, left: 0, right: 0 },
          borderStyle: 'round',
          borderColor: '#06B6D4',
        },
      );
      console.log(banner);

      // Files created
      console.log();
      console.log(`  ${chalk.hex('#5EAFF5').bold('Created Files')}`);
      console.log(`  ${tick} ${CONFIG_FILENAME}`);

      if (createdDirs.length > 0) {
        console.log();
        console.log(`  ${chalk.hex('#5EAFF5').bold('Created Directories')}`);
        for (const dir of createdDirs) {
          console.log(`  ${tick} ${dir}/`);
        }
      }

      if (existingDirs.length > 0) {
        console.log();
        console.log(`  ${chalk.hex('#5EAFF5').bold('Existing Directories')} ${chalk.hex('#6B7280')('(skipped)')}`);
        for (const dir of existingDirs) {
          console.log(`  ${bullet} ${dir}/`);
        }
      }

      // ── Project structure preview ─────────────────────────────────────
      console.log();
      console.log(chalk.hex('#6B7280')('  Project structure:'));
      console.log(chalk.hex('#6B7280')('  .'));
      console.log(chalk.hex('#6B7280')(`  \u251C\u2500\u2500 ${CONFIG_FILENAME}`));
      console.log(chalk.hex('#6B7280')('  \u251C\u2500\u2500 data/'));
      console.log(chalk.hex('#6B7280')('  \u251C\u2500\u2500 models/'));
      console.log(chalk.hex('#6B7280')('  \u251C\u2500\u2500 exports/'));
      console.log(chalk.hex('#6B7280')('  \u251C\u2500\u2500 plots/'));
      console.log(chalk.hex('#6B7280')('  \u2514\u2500\u2500 .neurolab/'));
      console.log(chalk.hex('#6B7280')('      \u2514\u2500\u2500 runs/'));

      // ── Next steps ────────────────────────────────────────────────────
      console.log();
      console.log(`  ${chalk.hex('#5EAFF5').bold('\u25C6 Next Steps')}`);
      console.log();

      const cmds: Array<[string, string]> = [
        ['neurolab inspect data.csv', 'Inspect your dataset'],
        ['neurolab train data.csv --target y', 'Train your first model'],
        ['neurolab models', 'Browse available architectures'],
        ['neurolab doctor', 'Verify Python & PyTorch setup'],
      ];

      const maxLen = Math.max(...cmds.map(([c]) => c.length));
      for (const [cmd, desc] of cmds) {
        const arrow = chalk.hex('#6B7280')('\u25B8');
        const cmdStr = chalk.hex('#A78BFA').bold(cmd.padEnd(maxLen + 2));
        const descStr = chalk.hex('#6B7280')(desc);
        console.log(`    ${arrow} ${cmdStr} ${descStr}`);
      }
      console.log();
    });
}
