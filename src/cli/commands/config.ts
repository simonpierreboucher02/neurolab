// ---------------------------------------------------------------------------
// NeuroLab CLI — `neurolab config`
// Manage project configuration
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { getChalk, getBoxen, getFigures } from '../../ui/esm-loader';
import { findProjectConfig } from '../../config/loader';
import { DEFAULT_PROJECT_CONFIG } from '../../config/defaults';
import { renderTable } from '../../ui/table';
import { Colors, BoxChars } from '../../ui/theme';

const CONFIG_FILENAME = 'neurolab.config.json';

function getConfigPath(): string {
  return path.join(process.cwd(), CONFIG_FILENAME);
}

function readConfig(): Record<string, unknown> {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  } catch {
    return {};
  }
}

function writeConfig(config: Record<string, unknown>): void {
  const configPath = getConfigPath();
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
}

/**
 * Deep-set a dotted key path on an object.
 * e.g., setDeep(obj, 'ai.apiKey', 'xxx') => obj.ai.apiKey = 'xxx'
 */
function setDeep(obj: Record<string, unknown>, keyPath: string, value: unknown): void {
  const parts = keyPath.split('.');
  let current: Record<string, unknown> = obj;

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!;
    if (typeof current[part] !== 'object' || current[part] === null) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }

  const lastPart = parts[parts.length - 1]!;
  current[lastPart] = value;
}

/**
 * Parse a string value into the appropriate type.
 */
function parseValue(value: string): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  const num = Number(value);
  if (!isNaN(num) && value.trim() !== '') return num;
  return value;
}

/**
 * Flatten a nested object into dotted-key entries.
 */
function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = [];
  for (const [key, val] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      entries.push(...flattenObject(val as Record<string, unknown>, fullKey));
    } else {
      entries.push({ key: fullKey, value: String(val) });
    }
  }
  return entries;
}

export function registerConfigCommand(program: Command): void {
  const configCmd = program
    .command('config')
    .description('Manage NeuroLab configuration');

  // --- config show ---
  configCmd
    .command('show')
    .description('Display current configuration')
    .action(async () => {
      const chalk = await getChalk();

      try {
        const configPath = findProjectConfig();
        let config: Record<string, unknown>;
        let source: string;

        if (configPath) {
          config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
          source = configPath;
        } else {
          config = DEFAULT_PROJECT_CONFIG as unknown as Record<string, unknown>;
          source = 'defaults (no config file found)';
        }

        // Header
        console.log(
          '\n' +
          chalk.hex(Colors.primary).bold(`  ${BoxChars.diamond} NeuroLab Configuration`) +
          '\n' +
          chalk.hex(Colors.muted)(`  Source: ${source}`) +
          '\n'
        );

        // Flatten and display
        const entries = flattenObject(config);
        const headers = ['Key', 'Value'];
        const rows: string[][] = entries.map(({ key, value }) => {
          // Mask API key
          const displayValue = key.toLowerCase().includes('apikey') || key.toLowerCase().includes('api_key')
            ? (value && value !== 'undefined' ? maskKey(value) : chalk.hex(Colors.warning)('not set'))
            : chalk.hex(Colors.text)(value);
          return [
            chalk.hex(Colors.accent)(key),
            displayValue,
          ];
        });

        const table = await renderTable(headers, rows, {
          colAligns: ['left', 'left'],
        });
        console.log(table);
      } catch (err) {
        console.error(
          chalk.hex(Colors.error).bold('\n  Error: ') +
          chalk.hex(Colors.error)(err instanceof Error ? err.message : String(err)) +
          '\n'
        );
        process.exitCode = 1;
      }
    });

  // --- config set ---
  configCmd
    .command('set <key> <value>')
    .description('Set a configuration value (supports dot notation, e.g., ai.provider)')
    .action(async (key: string, value: string) => {
      const chalk = await getChalk();
      const figures = await getFigures();

      try {
        const config = readConfig();
        const parsed = parseValue(value);

        setDeep(config, key, parsed);
        writeConfig(config);

        const displayValue = key.toLowerCase().includes('apikey') || key.toLowerCase().includes('api_key')
          ? maskKey(String(parsed))
          : String(parsed);

        console.log(
          '\n' +
          chalk.hex(Colors.success)(`  ${figures.tick} `) +
          chalk.hex(Colors.text)(`Set `) +
          chalk.hex(Colors.accent).bold(key) +
          chalk.hex(Colors.text)(` = `) +
          chalk.hex(Colors.metric)(displayValue) +
          chalk.hex(Colors.muted)(` in ${CONFIG_FILENAME}`) +
          '\n'
        );
      } catch (err) {
        console.error(
          chalk.hex(Colors.error).bold('\n  Error: ') +
          chalk.hex(Colors.error)(err instanceof Error ? err.message : String(err)) +
          '\n'
        );
        process.exitCode = 1;
      }
    });

  // --- config init ---
  configCmd
    .command('init')
    .description('Create a default neurolab.config.json in the current directory')
    .action(async () => {
      const chalk = await getChalk();
      const figures = await getFigures();

      const configPath = getConfigPath();

      if (fs.existsSync(configPath)) {
        console.log(
          '\n' +
          chalk.hex(Colors.warning)(`  ${figures.warning} `) +
          chalk.hex(Colors.text)(`Config file already exists: ${configPath}`) +
          '\n' +
          chalk.hex(Colors.muted)('  Use "neurolab config set <key> <value>" to modify it.') +
          '\n'
        );
        return;
      }

      writeConfig(DEFAULT_PROJECT_CONFIG as unknown as Record<string, unknown>);

      console.log(
        '\n' +
        chalk.hex(Colors.success)(`  ${figures.tick} `) +
        chalk.hex(Colors.text)(`Created ${CONFIG_FILENAME} with default settings.`) +
        '\n' +
        chalk.hex(Colors.muted)(`  Edit the file or use "neurolab config set <key> <value>" to customize.`) +
        '\n'
      );
    });

  // --- config api-key ---
  configCmd
    .command('api-key')
    .description('Configure your Claude API key for AI features')
    .action(async () => {
      const chalk = await getChalk();
      const boxen = await getBoxen();
      const figures = await getFigures();

      // Beautiful API key setup box
      const titleLine = chalk.hex(Colors.primary).bold(
        `${BoxChars.diamond} NeuroLab AI Configuration`
      );
      const dividerLine = chalk.hex(Colors.border)(
        BoxChars.horizontal.repeat(44)
      );

      const bodyLines = [
        titleLine,
        '',
        dividerLine,
        '',
        chalk.hex(Colors.text)('NeuroLab uses ') +
          chalk.hex(Colors.accent).bold('Claude Opus 4.6') +
          chalk.hex(Colors.text)(' by Anthropic'),
        chalk.hex(Colors.text)('to power its AI copilot features.'),
        '',
        chalk.hex(Colors.muted)('To use AI features, you need an Anthropic API key.'),
        chalk.hex(Colors.muted)('Get one at: ') +
          chalk.hex(Colors.info).underline('https://console.anthropic.com/settings/keys'),
        '',
        dividerLine,
        '',
        chalk.hex(Colors.text)('Your key will be saved to ') +
          chalk.hex(Colors.accent)(CONFIG_FILENAME),
        chalk.hex(Colors.muted)('under the ') +
          chalk.hex(Colors.accent)('ai.apiKey') +
          chalk.hex(Colors.muted)(' field.'),
        '',
      ];

      console.log('\n' + boxen(bodyLines.join('\n'), {
        padding: { top: 1, bottom: 1, left: 2, right: 2 },
        margin: { top: 1, bottom: 0, left: 2, right: 2 },
        borderStyle: 'double',
        borderColor: Colors.primary,
      }));

      // Read API key from stdin
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });

      const prompt = chalk.hex(Colors.primary).bold('  Enter your Anthropic API key: ');

      try {
        const apiKey = await new Promise<string>((resolve, reject) => {
          rl.question(prompt, (answer: string) => {
            rl.close();
            resolve(answer.trim());
          });

          // Handle stdin close (ctrl+C, pipe end)
          rl.on('close', () => {
            reject(new Error('Input cancelled.'));
          });

          rl.on('error', (err: Error) => {
            reject(err);
          });
        });

        // Validate non-empty
        if (!apiKey) {
          console.log(
            '\n' +
            chalk.hex(Colors.error)(`  ${figures.cross} `) +
            chalk.hex(Colors.error)('No API key provided. Configuration unchanged.') +
            '\n'
          );
          return;
        }

        // Validate format (Anthropic keys start with sk-ant-)
        if (!apiKey.startsWith('sk-ant-')) {
          console.log(
            '\n' +
            chalk.hex(Colors.warning)(`  ${figures.warning} `) +
            chalk.hex(Colors.warning)(
              'Key does not start with "sk-ant-". Are you sure this is an Anthropic API key?'
            )
          );
        }

        // Save to config
        const config = readConfig();
        if (typeof config.ai !== 'object' || config.ai === null) {
          config.ai = {};
        }
        const aiConfig = config.ai as Record<string, unknown>;
        aiConfig.apiKey = apiKey;
        aiConfig.provider = aiConfig.provider ?? 'anthropic';
        aiConfig.model = aiConfig.model ?? 'claude-opus-4-6';
        writeConfig(config);

        // Success message
        const successContent =
          chalk.hex(Colors.success).bold(`${figures.tick} API Key Configured Successfully`) +
          '\n\n' +
          chalk.hex(Colors.muted)('  Key:      ') + chalk.hex(Colors.text)(maskKey(apiKey)) + '\n' +
          chalk.hex(Colors.muted)('  Provider: ') + chalk.hex(Colors.text)('anthropic') + '\n' +
          chalk.hex(Colors.muted)('  Model:    ') + chalk.hex(Colors.text)(String(aiConfig.model)) + '\n' +
          chalk.hex(Colors.muted)('  Saved to: ') + chalk.hex(Colors.accent)(CONFIG_FILENAME);

        console.log('\n' + boxen(successContent, {
          padding: { top: 1, bottom: 1, left: 2, right: 2 },
          margin: { top: 1, bottom: 1, left: 2, right: 2 },
          borderStyle: 'round',
          borderColor: Colors.success,
        }));

        console.log(
          chalk.hex(Colors.muted)('  You can now use: ') +
          chalk.hex(Colors.accent)('neurolab ask "Train an LSTM on my data"') +
          '\n'
        );

      } catch (err) {
        if (err instanceof Error && err.message === 'Input cancelled.') {
          console.log(
            '\n' +
            chalk.hex(Colors.muted)('  Configuration cancelled.') +
            '\n'
          );
          return;
        }
        console.error(
          chalk.hex(Colors.error).bold('\n  Error: ') +
          chalk.hex(Colors.error)(err instanceof Error ? err.message : String(err)) +
          '\n'
        );
        process.exitCode = 1;
      }
    });
}

function maskKey(key: string): string {
  if (key.length <= 8) return '****';
  return key.slice(0, 7) + '...' + key.slice(-4);
}
