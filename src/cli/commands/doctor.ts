// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab doctor`
// Check environment health and prerequisites
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { checkPythonEnvironment } from '../../core/bridge';
import { getChalk, getBoxen, getFigures, getOra } from '../../ui/esm-loader';
import { findProjectConfig, loadProjectConfig } from '../../config/loader';
import { Colors, BoxChars, Layout } from '../../ui/theme';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
  fix?: string;
}

export function registerDoctorCommand(program: Command): void {
  program
    .command('doctor')
    .description('Check environment health and prerequisites')
    .action(async () => {
      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();
      const ora = await getOra();

      // Header
      const titleContent =
        chalk.hex(Colors.primary).bold(`${BoxChars.diamond} NeuroLab Doctor`) +
        '\n' +
        chalk.hex(Colors.muted)('  Checking your environment...');

      console.log('\n' + boxen(titleContent, {
        padding: { top: 0, bottom: 0, left: 2, right: 2 },
        margin: { top: 0, bottom: 0, left: 1, right: 1 },
        borderStyle: 'round',
        borderColor: Colors.primary,
      }));

      const spinner = ora({
        text: chalk.hex(Colors.text)('Running diagnostics...'),
        spinner: 'dots',
      }).start();

      const results: CheckResult[] = [];

      // 1. Check Python environment
      try {
        const env = await checkPythonEnvironment();

        // Python availability
        results.push({
          name: 'Python',
          passed: env.pythonAvailable,
          detail: env.pythonAvailable
            ? `Python ${env.pythonVersion} found`
            : 'Python not found on PATH',
          fix: env.pythonAvailable
            ? undefined
            : 'Install Python 3.8+ from https://python.org and ensure it is on your PATH.',
        });

        // Python version check (3.8+)
        if (env.pythonAvailable && env.pythonVersion) {
          const parts = env.pythonVersion.split('.');
          const major = parseInt(parts[0] ?? '0', 10);
          const minor = parseInt(parts[1] ?? '0', 10);
          const versionOk = major > 3 || (major === 3 && minor >= 8);

          results.push({
            name: 'Python Version',
            passed: versionOk,
            detail: versionOk
              ? `Python ${env.pythonVersion} (3.8+ required)`
              : `Python ${env.pythonVersion} is too old`,
            fix: versionOk
              ? undefined
              : 'Upgrade Python to version 3.8 or later.',
          });
        }

        // PyTorch
        results.push({
          name: 'PyTorch',
          passed: env.pytorchAvailable,
          detail: env.pytorchAvailable
            ? `PyTorch ${env.pytorchVersion} installed`
            : 'PyTorch not installed',
          fix: env.pytorchAvailable
            ? undefined
            : 'Install PyTorch: pip install torch (see https://pytorch.org/get-started for GPU options).',
        });

        // CUDA / MPS
        if (env.pytorchAvailable) {
          results.push({
            name: 'CUDA GPU',
            passed: env.cudaAvailable,
            detail: env.cudaAvailable
              ? 'CUDA GPU available for training'
              : 'No CUDA GPU detected',
            fix: env.cudaAvailable
              ? undefined
              : 'Install NVIDIA drivers and CUDA toolkit, or use --device cpu.',
          });

          results.push({
            name: 'Apple MPS',
            passed: env.mpsAvailable,
            detail: env.mpsAvailable
              ? 'Apple Metal Performance Shaders available'
              : 'MPS not available',
            fix: env.mpsAvailable
              ? undefined
              : process.platform === 'darwin'
                ? 'MPS requires macOS 12.3+ with Apple Silicon or compatible AMD GPU.'
                : 'MPS is only available on macOS with compatible hardware.',
          });
        }

        // Backend files
        results.push({
          name: 'Backend Files',
          passed: env.backendFound,
          detail: env.backendFound
            ? 'Python backend directory found'
            : 'Python backend directory not found',
          fix: env.backendFound
            ? undefined
            : 'Ensure the python_backend/ directory exists in the project root.',
        });
      } catch (err) {
        results.push({
          name: 'Python Environment',
          passed: false,
          detail: `Check failed: ${err instanceof Error ? err.message : String(err)}`,
          fix: 'Install Python 3.8+ and PyTorch.',
        });
      }

      // 2. Check backend scripts
      const backendScripts = ['train.py', 'evaluate.py', 'predict.py'];
      const backendCandidates = [
        path.join(process.cwd(), 'python_backend'),
        path.join(__dirname, '..', '..', '..', 'python_backend'),
      ];

      let backendDir: string | null = null;
      for (const candidate of backendCandidates) {
        if (fs.existsSync(candidate)) {
          backendDir = candidate;
          break;
        }
      }

      if (backendDir) {
        for (const script of backendScripts) {
          const scriptPath = path.join(backendDir, script);
          const exists = fs.existsSync(scriptPath);
          results.push({
            name: `Backend: ${script}`,
            passed: exists,
            detail: exists ? `Found ${script}` : `Missing ${script}`,
            fix: exists ? undefined : `Ensure ${script} exists in the python_backend/ directory.`,
          });
        }
      }

      // 3. Check project config
      const configPath = findProjectConfig();
      results.push({
        name: 'Project Config',
        passed: configPath !== undefined,
        detail: configPath
          ? `Config found: ${configPath}`
          : 'No neurolab.config.json found',
        fix: configPath
          ? undefined
          : 'Run "neurolab init" to create a project configuration, or "neurolab config init" to create a minimal config.',
      });

      // Validate config if found
      if (configPath) {
        try {
          loadProjectConfig(configPath);
          results.push({
            name: 'Config Valid',
            passed: true,
            detail: 'Configuration file is valid',
          });
        } catch (err) {
          results.push({
            name: 'Config Valid',
            passed: false,
            detail: `Invalid config: ${err instanceof Error ? err.message : String(err)}`,
            fix: 'Fix the issues in neurolab.config.json or run "neurolab config init" to regenerate.',
          });
        }
      }

      // 4. Check Node.js version (18+)
      const nodeVersion = process.version;
      const nodeMatch = nodeVersion.match(/^v(\d+)/);
      const nodeMajor = nodeMatch ? parseInt(nodeMatch[1]!, 10) : 0;
      results.push({
        name: 'Node.js',
        passed: nodeMajor >= 18,
        detail: `Node.js ${nodeVersion} ${nodeMajor >= 18 ? '(18+ required)' : '(too old)'}`,
        fix: nodeMajor >= 18 ? undefined : 'Upgrade Node.js to version 18 or later.',
      });

      // 5. Check runs directory
      const runsDir = path.join(process.cwd(), '.neurolab', 'runs');
      const runsDirExists = fs.existsSync(runsDir);
      results.push({
        name: 'Runs Directory',
        passed: runsDirExists,
        detail: runsDirExists
          ? `Found: ${runsDir}`
          : 'Runs directory does not exist yet (will be created on first train)',
      });

      spinner.stop();

      // Display results
      const divider = chalk.hex(Colors.border)(BoxChars.horizontal.repeat(Layout.sectionDividerWidth));
      console.log('\n' + divider);
      console.log(chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Diagnostic Results`));
      console.log(divider + '\n');

      let passed = 0;
      let failed = 0;
      let warnings = 0;

      for (const result of results) {
        const icon = result.passed
          ? chalk.hex(Colors.success)(figures.tick)
          : chalk.hex(Colors.error)(figures.cross);
        const nameStr = chalk.hex(Colors.text)(result.name.padEnd(20));
        const detailStr = result.passed
          ? chalk.hex(Colors.muted)(result.detail)
          : chalk.hex(Colors.error)(result.detail);

        console.log(`  ${icon} ${nameStr} ${detailStr}`);

        if (result.passed) {
          passed++;
        } else if (result.fix) {
          failed++;
        } else {
          warnings++;
        }
      }

      // Summary
      console.log('\n' + divider);
      const total = results.length;
      const summaryColor = failed === 0 ? Colors.success : failed <= 2 ? Colors.warning : Colors.error;
      console.log(
        chalk.hex(summaryColor).bold(
          `  ${passed}/${total} checks passed`
        ) +
        (failed > 0 ? chalk.hex(Colors.error)(`, ${failed} failed`) : '') +
        (warnings > 0 ? chalk.hex(Colors.warning)(`, ${warnings} warnings`) : '')
      );

      // Suggested fixes for failures
      const fixes = results.filter(r => !r.passed && r.fix);
      if (fixes.length > 0) {
        console.log(
          '\n' +
          chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Suggested Fixes\n`)
        );

        for (const fix of fixes) {
          const arrow = chalk.hex(Colors.warning)(BoxChars.triangleRight);
          const name = chalk.hex(Colors.text).bold(fix.name);
          const suggestion = chalk.hex(Colors.muted)(fix.fix!);
          console.log(`  ${arrow} ${name}`);
          console.log(`    ${suggestion}\n`);
        }
      }

      // Overall status
      if (failed === 0) {
        console.log(
          '\n' + boxen(
            chalk.hex(Colors.success).bold(`${figures.tick} Environment is ready!`) +
            '\n' +
            chalk.hex(Colors.muted)('  All critical checks passed. You can start training.'),
            {
              padding: { top: 0, bottom: 0, left: 2, right: 2 },
              margin: { top: 0, bottom: 1, left: 1, right: 1 },
              borderStyle: 'round',
              borderColor: Colors.success,
            }
          )
        );
      } else {
        console.log(
          '\n' + boxen(
            chalk.hex(Colors.error).bold(`${figures.cross} ${failed} issue${failed > 1 ? 's' : ''} found`) +
            '\n' +
            chalk.hex(Colors.muted)('  Fix the issues above before training.'),
            {
              padding: { top: 0, bottom: 0, left: 2, right: 2 },
              margin: { top: 0, bottom: 1, left: 1, right: 1 },
              borderStyle: 'round',
              borderColor: Colors.error,
            }
          )
        );
        process.exitCode = 1;
      }
    });
}
