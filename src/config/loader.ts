import * as fs from "fs";
import * as path from "path";
import { ProjectConfigSchema, TrainConfigSchema } from "./schema";
import type { ProjectConfig, TrainConfig } from "./schema";
import { DEFAULT_PROJECT_CONFIG, getTaskDefaults, getModelDefaults } from "./defaults";
import { ConfigError } from "../utils/errors";

const CONFIG_FILENAME = "neurolab.config.json";

// ─── Find Config ────────────────────────────────────────────────────────────

/**
 * Walk up directories from `startDir` (default: cwd) looking for neurolab.config.json.
 * Returns the full path to the config file, or undefined if not found.
 */
export function findProjectConfig(startDir?: string): string | undefined {
  let dir = path.resolve(startDir ?? process.cwd());
  const root = path.parse(dir).root;

  while (true) {
    const candidate = path.join(dir, CONFIG_FILENAME);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir || dir === root) {
      return undefined;
    }
    dir = parent;
  }
}

// ─── Load Config ────────────────────────────────────────────────────────────

/**
 * Load and validate a neurolab.config.json file.
 * If no path is given, searches up from cwd.
 * Returns the validated config, or defaults if no config file exists.
 */
export function loadProjectConfig(configPath?: string): ProjectConfig {
  const resolvedPath = configPath ?? findProjectConfig();

  if (!resolvedPath) {
    return DEFAULT_PROJECT_CONFIG;
  }

  let rawContent: string;
  try {
    rawContent = fs.readFileSync(resolvedPath, "utf-8");
  } catch (err) {
    throw new ConfigError(
      `Failed to read config file: ${resolvedPath}`,
      err instanceof Error ? err.message : String(err),
      "Check that the file exists and is readable."
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    throw new ConfigError(
      `Invalid JSON in config file: ${resolvedPath}`,
      err instanceof Error ? err.message : String(err),
      "Validate your JSON syntax at https://jsonlint.com"
    );
  }

  const result = ProjectConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new ConfigError(
      `Invalid configuration in ${resolvedPath}`,
      `Validation errors:\n${issues}`,
      "Check the configuration schema and fix the listed fields."
    );
  }

  return result.data;
}

// ─── Merge with Defaults ────────────────────────────────────────────────────

/**
 * Deep-merge a partial project config with the defaults.
 * Explicit user values take precedence over defaults.
 */
export function mergeWithDefaults(partial: Partial<ProjectConfig>): ProjectConfig {
  const merged = {
    ...DEFAULT_PROJECT_CONFIG,
    ...partial,
    plotting: {
      ...DEFAULT_PROJECT_CONFIG.plotting,
      ...(partial.plotting ?? {}),
    },
    ai: {
      ...DEFAULT_PROJECT_CONFIG.ai,
      ...(partial.ai ?? {}),
    },
    cache: {
      ...DEFAULT_PROJECT_CONFIG.cache,
      ...(partial.cache ?? {}),
    },
  };

  const result = ProjectConfigSchema.safeParse(merged);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new ConfigError(
      "Invalid merged configuration",
      `Validation errors:\n${issues}`,
      "Check the values you provided."
    );
  }

  return result.data;
}

// ─── Resolve Train Config ───────────────────────────────────────────────────

/**
 * CLI flags (partial) provided by the user from command line arguments.
 * All fields are optional because the user only specifies what they want to override.
 */
type CliFlags = Partial<TrainConfig>;

/**
 * Resolve the final training configuration by merging:
 *   1. Base training defaults
 *   2. Task-specific defaults
 *   3. Model-specific defaults
 *   4. Project config overrides (device, seed)
 *   5. CLI flags (highest priority)
 *
 * Required fields (source, target, task, model) must be present in cliFlags.
 */
export function resolveTrainConfig(
  cliFlags: CliFlags,
  projectConfig?: ProjectConfig
): TrainConfig {
  const config = projectConfig ?? DEFAULT_PROJECT_CONFIG;

  // Ensure required fields are present
  if (!cliFlags.source) {
    throw new ConfigError(
      "Missing required field: source",
      "No data source was specified.",
      "Provide a source file path with --source <path>"
    );
  }
  if (!cliFlags.target) {
    throw new ConfigError(
      "Missing required field: target",
      "No target column was specified.",
      "Provide a target column with --target <column>"
    );
  }
  if (!cliFlags.task) {
    throw new ConfigError(
      "Missing required field: task",
      "No task type was specified.",
      "Provide a task with --task <regression|classification|timeseries_forecasting>"
    );
  }
  if (!cliFlags.model) {
    throw new ConfigError(
      "Missing required field: model",
      "No model architecture was specified.",
      "Provide a model with --model <mlp|lstm|transformer|rnn|gru|cnn>"
    );
  }

  // Layer 1: Task-specific defaults
  const taskDefaults = getTaskDefaults(cliFlags.task);

  // Layer 2: Model-specific defaults
  const modelDefaults = getModelDefaults(cliFlags.model) ?? {};

  // Layer 3: Project config device/seed
  const projectOverrides = {
    device: config.defaultDevice,
    seed: config.defaultSeed,
  };

  // Merge in priority order: defaults < task < model < project < CLI
  const baseDefaults: Record<string, unknown> = {
    epochs: 100,
    batchSize: 32,
    lr: 0.001,
    layers: 2,
    hidden: 64,
    dropout: 0.1,
    optimizer: "adam",
    valSplit: 0.2,
    testSplit: 0.1,
    splitMode: "random",
    normalize: false,
    standardize: true,
    device: "cpu",
    seed: 42,
    save: true,
    live: true,
    earlyStopping: true,
    patience: 10,
  };

  const merged = {
    ...baseDefaults,
    ...taskDefaults,
    ...modelDefaults,
    ...projectOverrides,
    ...stripUndefined(cliFlags),
  };

  const result = TrainConfigSchema.safeParse(merged);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new ConfigError(
      "Invalid training configuration",
      `Validation errors:\n${issues}`,
      "Check the flags you provided and ensure they are compatible."
    );
  }

  return result.data;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Remove keys with `undefined` values so they don't override earlier layers.
 */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}
