import * as path from "path";
import type { Task, Model } from "../config/schema";
import { ConfigError, DataError, ModelError } from "./errors";
import { fileExists } from "./filesystem";

// ─── Model / Task Compatibility ─────────────────────────────────────────────

/**
 * Matrix defining which models are valid for which tasks.
 * All models work for regression and classification.
 * Only sequence-aware models work for timeseries_forecasting.
 */
const MODEL_TASK_COMPAT: Record<Model, readonly Task[]> = {
  mlp: ["regression", "classification"],
  lstm: ["regression", "classification", "timeseries_forecasting"],
  gru: ["regression", "classification", "timeseries_forecasting"],
  rnn: ["regression", "classification", "timeseries_forecasting"],
  transformer: ["regression", "classification", "timeseries_forecasting"],
  cnn: ["regression", "classification", "timeseries_forecasting"],
};

// ─── Source Validation ──────────────────────────────────────────────────────

/** Recognized file extensions for local data files. */
const SUPPORTED_FILE_EXTENSIONS = new Set([".csv", ".json", ".parquet", ".tsv", ".xlsx", ".xls"]);

/** Pattern for database connection strings. */
const DB_CONNECTION_PATTERN = /^(postgres|postgresql|mysql|sqlite|mongodb):\/\//;

/** Pattern for HTTP/HTTPS URLs. */
const URL_PATTERN = /^https?:\/\/.+/;

export interface SourceValidationResult {
  valid: boolean;
  type: "file" | "url" | "database";
  normalizedPath: string;
}

/**
 * Validate that a data source is a recognized file path, URL, or database connection string.
 * For files, checks existence and extension.
 */
export function validateSource(source: string): SourceValidationResult {
  if (!source || source.trim().length === 0) {
    throw new DataError(
      "Data source is empty",
      "No source path or URL was provided.",
      "Provide a path to a CSV file, a URL, or a database connection string."
    );
  }

  const trimmed = source.trim();

  // Check for URL
  if (URL_PATTERN.test(trimmed)) {
    return { valid: true, type: "url", normalizedPath: trimmed };
  }

  // Check for database connection
  if (DB_CONNECTION_PATTERN.test(trimmed)) {
    return { valid: true, type: "database", normalizedPath: trimmed };
  }

  // Treat as file path
  const resolved = path.resolve(trimmed);
  const ext = path.extname(resolved).toLowerCase();

  if (!SUPPORTED_FILE_EXTENSIONS.has(ext)) {
    throw new DataError(
      `Unsupported file format: ${ext || "(no extension)"}`,
      `File: ${resolved}`,
      `Supported formats: ${[...SUPPORTED_FILE_EXTENSIONS].join(", ")}`
    );
  }

  if (!fileExists(resolved)) {
    throw new DataError(
      `Data file not found: ${resolved}`,
      "The specified file does not exist.",
      "Check the file path and try again. Use an absolute path or a path relative to the current directory."
    );
  }

  return { valid: true, type: "file", normalizedPath: resolved };
}

// ─── Target Validation ──────────────────────────────────────────────────────

/**
 * Validate that the target column exists in the dataset columns.
 */
export function validateTarget(target: string, columns: string[]): void {
  if (!target || target.trim().length === 0) {
    throw new ConfigError(
      "Target column name is empty",
      "No target column was specified.",
      "Provide a target column with --target <column_name>"
    );
  }

  if (!columns.includes(target)) {
    // Provide helpful suggestions for near-matches
    const suggestions = columns.filter((col) => {
      const lower = col.toLowerCase();
      const targetLower = target.toLowerCase();
      return (
        lower.includes(targetLower) ||
        targetLower.includes(lower) ||
        levenshteinDistance(lower, targetLower) <= 2
      );
    });

    let suggestion = `Available columns: ${columns.slice(0, 15).join(", ")}`;
    if (columns.length > 15) {
      suggestion += ` ... and ${columns.length - 15} more`;
    }
    if (suggestions.length > 0) {
      suggestion = `Did you mean: ${suggestions.join(", ")}? ${suggestion}`;
    }

    throw new DataError(
      `Target column "${target}" not found in dataset`,
      `The dataset has ${columns.length} columns but none match "${target}".`,
      suggestion
    );
  }
}

// ─── Model/Task Compatibility ───────────────────────────────────────────────

/**
 * Validate that the chosen model is compatible with the task.
 */
export function validateModelForTask(model: Model, task: Task): void {
  const supportedTasks = MODEL_TASK_COMPAT[model];

  if (!supportedTasks.includes(task)) {
    const compatibleModels = (Object.entries(MODEL_TASK_COMPAT) as [Model, readonly Task[]][])
      .filter(([, tasks]) => tasks.includes(task))
      .map(([m]) => m);

    throw new ModelError(
      `Model "${model}" is not compatible with task "${task}"`,
      `${model} supports: ${supportedTasks.join(", ")}`,
      `For ${task}, use one of: ${compatibleModels.join(", ")}`
    );
  }
}

// ─── Split Validation ───────────────────────────────────────────────────────

/**
 * Validate that validation and test split percentages are feasible.
 * Combined splits must leave at least 10% for training.
 */
export function validateSplitSizes(valSplit: number, testSplit: number): void {
  if (valSplit < 0 || valSplit > 1) {
    throw new ConfigError(
      `Invalid validation split: ${valSplit}`,
      "Validation split must be between 0 and 1.",
      "Typical values: 0.15 to 0.25"
    );
  }

  if (testSplit < 0 || testSplit > 1) {
    throw new ConfigError(
      `Invalid test split: ${testSplit}`,
      "Test split must be between 0 and 1.",
      "Typical values: 0.1 to 0.2"
    );
  }

  const trainSplit = 1 - valSplit - testSplit;
  if (trainSplit < 0.1) {
    throw new ConfigError(
      `Split sizes leave only ${(trainSplit * 100).toFixed(1)}% for training`,
      `val=${(valSplit * 100).toFixed(0)}% + test=${(testSplit * 100).toFixed(0)}% = ${((valSplit + testSplit) * 100).toFixed(0)}%`,
      "Reduce validation or test split so that at least 10% of data remains for training."
    );
  }
}

// ─── Sequence Length Validation ──────────────────────────────────────────────

/**
 * Validate that the sequence length is feasible given the dataset size.
 * Sequence length should be smaller than the training set and reasonable.
 */
export function validateSeqLen(seqLen: number, dataLength: number): void {
  if (seqLen < 1) {
    throw new ConfigError(
      `Invalid sequence length: ${seqLen}`,
      "Sequence length must be a positive integer.",
      "Typical values: 10 to 100"
    );
  }

  if (seqLen >= dataLength) {
    throw new ConfigError(
      `Sequence length (${seqLen}) must be less than dataset length (${dataLength})`,
      "The sequence length cannot equal or exceed the total number of data points.",
      `Try a value less than ${Math.floor(dataLength * 0.5)} (50% of data).`
    );
  }

  // Warn-level: if seqLen is more than 30% of data, it's risky but not invalid
  const maxReasonable = Math.floor(dataLength * 0.3);
  if (seqLen > maxReasonable && dataLength > 10) {
    throw new ConfigError(
      `Sequence length (${seqLen}) is very large relative to data (${dataLength} rows)`,
      "This will result in very few training samples after windowing.",
      `Consider a sequence length of ${Math.min(maxReasonable, 50)} or less.`
    );
  }
}

// ─── Utility: Levenshtein Distance ──────────────────────────────────────────

/**
 * Compute the Levenshtein (edit) distance between two strings.
 * Used for fuzzy column name matching in error suggestions.
 */
function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;

  // Use a flat array for the DP matrix (space optimization)
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,           // deletion
        (curr[j - 1] ?? 0) + 1,       // insertion
        (prev[j - 1] ?? 0) + cost     // substitution
      );
    }
    for (let j = 0; j <= n; j++) {
      prev[j] = curr[j] ?? 0;
    }
  }

  return prev[n] ?? m;
}
