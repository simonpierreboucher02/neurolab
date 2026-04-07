// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab ask <message>`
// AI copilot for generating NeuroLab commands from natural language
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { execSync } from 'child_process';
import { getChalk, getBoxen, getFigures, getOra } from '../../ui/esm-loader';
import {
  generateCommandsLocally,
  generateCommandsWithAPI,
  validateGeneratedCommands,
  AIConfig,
  GeneratedCommand,
} from '../../ai';
import { findProjectConfig } from '../../config/loader';
import { Colors, BoxChars } from '../../ui/theme';

const CONFIG_FILENAME = 'neurolab.config.json';

interface AskOptions {
  run?: boolean;
  explain?: boolean;
  writeConfig?: boolean;
  safe?: boolean;
}

function loadAIConfig(): AIConfig | null {
  // Try config file
  const configPath = findProjectConfig();
  if (configPath) {
    try {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (raw.ai && typeof raw.ai === 'object') {
        const ai = raw.ai as Record<string, unknown>;
        return {
          provider: (ai.provider as string) || 'anthropic',
          model: (ai.model as string) || 'claude-opus-4-6',
          apiKey: (ai.apiKey as string) || undefined,
        };
      }
    } catch {
      // Fall through
    }
  }

  // Try environment variables
  const anthropicKey = process.env['ANTHROPIC_API_KEY'];
  if (anthropicKey) {
    return {
      provider: 'anthropic',
      model: 'claude-opus-4-6',
      apiKey: anthropicKey,
    };
  }

  const openaiKey = process.env['OPENAI_API_KEY'];
  if (openaiKey) {
    return {
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: openaiKey,
    };
  }

  return null;
}

function hasAPIKey(config: AIConfig | null): boolean {
  return config !== null && typeof config.apiKey === 'string' && config.apiKey.length > 0;
}

async function promptForAPIKeySetup(chalk: any, boxen: any): Promise<void> {
  const titleLine = chalk.hex(Colors.primary).bold(
    `${BoxChars.diamond} NeuroLab AI Configuration Required`
  );
  const dividerLine = chalk.hex(Colors.border)(
    BoxChars.horizontal.repeat(44)
  );

  const bodyLines = [
    titleLine,
    '',
    dividerLine,
    '',
    chalk.hex(Colors.text)('No API key found. The AI copilot needs an ') +
      chalk.hex(Colors.accent).bold('Anthropic API key'),
    chalk.hex(Colors.text)('to generate commands using ') +
      chalk.hex(Colors.accent).bold('Claude Opus 4.6') +
      chalk.hex(Colors.text)('.'),
    '',
    chalk.hex(Colors.muted)('Get a key at: ') +
      chalk.hex(Colors.info).underline('https://console.anthropic.com/settings/keys'),
    '',
    dividerLine,
    '',
    chalk.hex(Colors.text)('Set up your key:'),
    '',
    chalk.hex(Colors.accent)('  neurolab config api-key') +
      chalk.hex(Colors.muted)('        Interactive setup'),
    chalk.hex(Colors.accent)('  neurolab config set ai.apiKey <key>') +
      chalk.hex(Colors.muted)(' Direct set'),
    chalk.hex(Colors.accent)('  export ANTHROPIC_API_KEY=<key>') +
      chalk.hex(Colors.muted)('       Env variable'),
    '',
    chalk.hex(Colors.muted)('Or use ') +
      chalk.hex(Colors.accent)('--safe') +
      chalk.hex(Colors.muted)(' mode for local-only generation (no API needed):'),
    chalk.hex(Colors.accent)('  neurolab ask --safe "your question"'),
    '',
  ];

  console.log('\n' + boxen(bodyLines.join('\n'), {
    padding: { top: 1, bottom: 1, left: 2, right: 2 },
    margin: { top: 1, bottom: 1, left: 2, right: 2 },
    borderStyle: 'double',
    borderColor: Colors.warning,
  }));
}

async function displayCommands(
  commands: GeneratedCommand[],
  explain: boolean,
  chalk: any,
  figures: any,
): Promise<void> {
  if (commands.length === 0) {
    console.log(
      chalk.hex(Colors.warning)(`\n  ${figures.warning} `) +
      chalk.hex(Colors.warning)('No commands could be generated from the input.') +
      chalk.hex(Colors.muted)('\n  Try being more specific about what you want to do.\n')
    );
    return;
  }

  console.log(
    '\n' +
    chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} Generated Commands`) +
    chalk.hex(Colors.muted)(` (${commands.length})`) +
    '\n'
  );

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i]!;

    const cmdContent =
      chalk.hex(Colors.muted)(`  ${i + 1}. `) +
      chalk.hex(Colors.text).bold('$ ') +
      chalk.hex(Colors.accent).bold(cmd.command);

    console.log(cmdContent);

    if (explain && cmd.explanation && cmd.explanation.length > 0) {
      for (const line of cmd.explanation) {
        console.log(
          chalk.hex(Colors.muted)(`     ${BoxChars.triangleRight} `) +
          chalk.hex(Colors.muted)(line)
        );
      }
    }
    console.log('');
  }
}

async function confirmExecution(chalk: any, figures: any): Promise<boolean> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const prompt =
    chalk.hex(Colors.warning)(`  ${figures.warning} `) +
    chalk.hex(Colors.text)('Execute these commands? ') +
    chalk.hex(Colors.muted)('[y/N] ');

  return new Promise<boolean>((resolve) => {
    rl.question(prompt, (answer: string) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes');
    });
  });
}

async function executeCommands(
  commands: GeneratedCommand[],
  chalk: any,
  figures: any,
): Promise<void> {
  for (const cmd of commands) {
    console.log(
      chalk.hex(Colors.primary)(`  ${BoxChars.triangleRight} `) +
      chalk.hex(Colors.text)(`Running: ${cmd.command}`) +
      '\n'
    );

    try {
      const output = execSync(cmd.command, {
        encoding: 'utf-8',
        stdio: ['inherit', 'pipe', 'pipe'],
        cwd: process.cwd(),
        timeout: 300000, // 5 minute timeout
      });
      if (output.trim()) {
        console.log(output);
      }
      console.log(
        chalk.hex(Colors.success)(`  ${figures.tick} `) +
        chalk.hex(Colors.success)('Command completed successfully.') +
        '\n'
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(
        chalk.hex(Colors.error)(`  ${figures.cross} `) +
        chalk.hex(Colors.error)(`Command failed: ${errMsg}`) +
        '\n'
      );
      break; // Stop executing on failure
    }
  }
}

export function registerAskCommand(program: Command): void {
  program
    .command('ask <message>')
    .description('AI copilot — generate NeuroLab commands from natural language')
    .option('--run', 'Execute generated commands after confirmation')
    .option('--explain', 'Show explanations for generated commands')
    .option('--write-config', 'Write generated config to neurolab.config.json')
    .option('--safe', 'Use local-only generation (no API call)')
    .action(async (message: string, opts: AskOptions) => {
      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();
      const ora = await getOra();

      try {
        let commands: GeneratedCommand[];
        const aiConfig = loadAIConfig();

        if (opts.safe) {
          // Local-only mode
          const spinner = ora({
            text: chalk.hex(Colors.text)('Generating commands locally...'),
            spinner: 'dots',
          }).start();

          commands = generateCommandsLocally(message);
          spinner.succeed(chalk.hex(Colors.success)('Commands generated (local mode)'));

        } else if (!hasAPIKey(aiConfig)) {
          // No API key: show setup prompt, then fall back to local
          await promptForAPIKeySetup(chalk, boxen);

          console.log(
            chalk.hex(Colors.muted)('  Falling back to local generation...\n')
          );

          const spinner = ora({
            text: chalk.hex(Colors.text)('Generating commands locally...'),
            spinner: 'dots',
          }).start();

          commands = generateCommandsLocally(message);
          spinner.succeed(chalk.hex(Colors.success)('Commands generated (local fallback)'));

        } else {
          // API mode: try API first, fall back to local
          const spinner = ora({
            text: chalk.hex(Colors.text)(
              `Asking ${chalk.hex(Colors.accent)(aiConfig!.model)} for help...`
            ),
            spinner: 'dots',
          }).start();

          try {
            commands = await generateCommandsWithAPI(
              message,
              aiConfig!,
              opts.explain ?? false,
            );
            spinner.succeed(
              chalk.hex(Colors.success)(
                `Commands generated via ${aiConfig!.provider} (${aiConfig!.model})`
              )
            );
          } catch (apiErr) {
            spinner.warn(
              chalk.hex(Colors.warning)(
                `API call failed: ${apiErr instanceof Error ? apiErr.message : String(apiErr)}`
              )
            );
            console.log(
              chalk.hex(Colors.muted)('  Falling back to local generation...\n')
            );

            const fallbackSpinner = ora({
              text: chalk.hex(Colors.text)('Generating commands locally...'),
              spinner: 'dots',
            }).start();

            commands = generateCommandsLocally(message);
            fallbackSpinner.succeed(
              chalk.hex(Colors.success)('Commands generated (local fallback)')
            );
          }
        }

        // Validate commands
        const { valid, invalid } = validateGeneratedCommands(commands);

        if (invalid.length > 0) {
          console.log(
            chalk.hex(Colors.warning)(`\n  ${figures.warning} `) +
            chalk.hex(Colors.warning)(`${invalid.length} invalid command(s) filtered out:`)
          );
          for (const inv of invalid) {
            console.log(
              chalk.hex(Colors.muted)(`    ${BoxChars.crossMark} `) +
              chalk.hex(Colors.muted)(inv)
            );
          }
        }

        // Display valid commands
        await displayCommands(valid, opts.explain ?? false, chalk, figures);

        // Write config if requested
        if (opts.writeConfig && valid.length > 0) {
          const configPath = path.join(process.cwd(), CONFIG_FILENAME);
          const configContent = {
            _generatedFrom: message,
            _timestamp: new Date().toISOString(),
            commands: valid.map(c => c.command),
          };
          fs.writeFileSync(configPath + '.commands.json', JSON.stringify(configContent, null, 2) + '\n');
          console.log(
            chalk.hex(Colors.success)(`  ${figures.tick} `) +
            chalk.hex(Colors.text)(`Commands saved to ${CONFIG_FILENAME}.commands.json`) +
            '\n'
          );
        }

        // Execute if requested
        if (opts.run && valid.length > 0) {
          const confirmed = await confirmExecution(chalk, figures);
          if (confirmed) {
            console.log('');
            await executeCommands(valid, chalk, figures);
          } else {
            console.log(
              chalk.hex(Colors.muted)('\n  Execution cancelled.\n')
            );
          }
        }

        // Suggest next steps if not running
        if (!opts.run && valid.length > 0) {
          console.log(
            chalk.hex(Colors.muted)('  Tip: Add ') +
            chalk.hex(Colors.accent)('--run') +
            chalk.hex(Colors.muted)(' to execute, or ') +
            chalk.hex(Colors.accent)('--explain') +
            chalk.hex(Colors.muted)(' for details.') +
            '\n'
          );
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
