/**
 * NeuroLab Data Layer - Schema Inference
 *
 * Automatically infers column types, computes descriptive statistics,
 * detects time indices, and suggests target columns and ML tasks.
 */

import type { ColumnInfo, ColumnType, DatasetSchema } from "./types";

/**
 * Common datetime patterns used for heuristic detection.
 */
const DATETIME_PATTERNS = [
  /^\d{4}-\d{2}-\d{2}$/,                              // 2024-01-15
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/,               // 2024-01-15T10:30 or 2024-01-15 10:30
  /^\d{2}\/\d{2}\/\d{4}$/,                            // 01/15/2024
  /^\d{2}-\d{2}-\d{4}$/,                              // 15-01-2024
  /^\d{4}\/\d{2}\/\d{2}$/,                            // 2024/01/15
  /^\w{3}\s+\d{1,2},?\s+\d{4}/,                       // Jan 15, 2024
  /^\d{1,2}\s+\w{3}\s+\d{4}/,                         // 15 Jan 2024
  /^\d{10,13}$/,                                       // Unix timestamp (seconds or ms)
];

/**
 * Common boolean representations.
 */
const BOOLEAN_VALUES = new Set([
  "true", "false", "yes", "no", "y", "n", "1", "0",
  "t", "f", "on", "off",
]);

/**
 * Infer the column type from a sample of values.
 *
 * Applies heuristics in priority order:
 * 1. Boolean (if all non-empty values match boolean patterns)
 * 2. Datetime (if most non-empty values match datetime patterns)
 * 3. Numeric (if most non-empty values parse as finite numbers)
 * 4. ID (if all values are unique and look like identifiers)
 * 5. Categorical (if cardinality is low relative to row count)
 * 6. Text (fallback)
 */
export function inferColumnType(values: string[]): ColumnType {
  const nonEmpty = values.filter((v) => v.trim() !== "");
  if (nonEmpty.length === 0) return "text";

  const sampleSize = Math.min(nonEmpty.length, 500);
  const sample = nonEmpty.slice(0, sampleSize);

  // Boolean check
  const boolCount = sample.filter((v) =>
    BOOLEAN_VALUES.has(v.trim().toLowerCase())
  ).length;
  if (boolCount === sample.length && sample.length > 0) {
    return "boolean";
  }

  // Datetime check
  const dateCount = sample.filter((v) =>
    DATETIME_PATTERNS.some((p) => p.test(v.trim()))
  ).length;
  if (dateCount / sample.length >= 0.8) {
    return "datetime";
  }

  // Numeric check
  const numericCount = sample.filter((v) => {
    const trimmed = v.trim();
    if (trimmed === "") return false;
    // Handle common numeric formats: commas, currency symbols, percentages
    const cleaned = trimmed
      .replace(/^[$\u20ac\u00a3\u00a5]/, "")  // Currency symbols
      .replace(/%$/, "")                         // Trailing percent
      .replace(/,/g, "");                        // Thousands separator
    return !isNaN(Number(cleaned)) && isFinite(Number(cleaned));
  }).length;

  if (numericCount / sample.length >= 0.9) {
    // Check if it might be an ID column (all unique, integer-like, sequential or random)
    const uniqueValues = new Set(nonEmpty);
    const isAllUnique = uniqueValues.size === nonEmpty.length;
    const isIntegerLike = sample.every((v) => {
      const num = Number(v.trim().replace(/,/g, ""));
      return Number.isInteger(num) && num >= 0;
    });

    if (
      isAllUnique &&
      isIntegerLike &&
      nonEmpty.length > 10 &&
      uniqueValues.size === nonEmpty.length
    ) {
      // Check for sequential pattern (likely an ID)
      const nums = sample.map((v) => Number(v.trim().replace(/,/g, "")));
      const sorted = [...nums].sort((a, b) => a - b);
      const isSequential = sorted.every(
        (v, i) => i === 0 || v - sorted[i - 1]! === 1
      );
      if (isSequential) {
        return "id";
      }
    }

    return "numeric";
  }

  // ID heuristic for string columns
  const uniqueValues = new Set(nonEmpty);
  if (
    uniqueValues.size === nonEmpty.length &&
    nonEmpty.length > 10 &&
    sample.every((v) => v.trim().length < 50)
  ) {
    // High-cardinality short strings are likely IDs
    const avgLength =
      sample.reduce((sum, v) => sum + v.trim().length, 0) / sample.length;
    if (avgLength < 20) {
      return "id";
    }
  }

  // Categorical vs. text: based on cardinality ratio
  const uniqueRatio = uniqueValues.size / nonEmpty.length;
  const avgValueLength =
    sample.reduce((sum, v) => sum + v.trim().length, 0) / sample.length;

  // Low cardinality and short values => categorical
  if (uniqueRatio < 0.5 || (uniqueValues.size <= 50 && avgValueLength < 30)) {
    return "categorical";
  }

  return "text";
}

/**
 * Parse a string value to a number, handling common formats.
 */
function parseNumericValue(value: string): number {
  const cleaned = value
    .trim()
    .replace(/^[$\u20ac\u00a3\u00a5]/, "")
    .replace(/%$/, "")
    .replace(/,/g, "");
  return Number(cleaned);
}

/**
 * Compute descriptive statistics for a column given its inferred type.
 */
export function computeColumnStats(
  values: string[],
  type: ColumnType
): Partial<ColumnInfo> {
  const nonEmpty = values.filter((v) => v.trim() !== "");
  const missing = values.length - nonEmpty.length;
  const uniqueSet = new Set(nonEmpty);
  const unique = uniqueSet.size;

  // Sample: up to 5 unique representative values
  const sample = Array.from(uniqueSet).slice(0, 5);

  const base: Partial<ColumnInfo> = { missing, unique, sample };

  if (type === "numeric" && nonEmpty.length > 0) {
    const nums = nonEmpty
      .map(parseNumericValue)
      .filter((n) => isFinite(n));

    if (nums.length > 0) {
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / nums.length;
      const variance =
        nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length;
      const std = Math.sqrt(variance);

      return { ...base, min, max, mean, std };
    }
  }

  return base;
}

/**
 * Infer the full schema of a dataset from its headers and rows.
 *
 * @param headers - Column header names.
 * @param rows    - Data rows (all string values).
 * @returns Complete DatasetSchema with column metadata.
 */
export function inferSchema(
  headers: string[],
  rows: string[][]
): DatasetSchema {
  if (headers.length === 0) {
    throw new Error("Cannot infer schema from empty headers");
  }

  const columns: ColumnInfo[] = headers.map((name, colIndex) => {
    const values = rows.map((row) => {
      const val = row[colIndex];
      return val !== undefined ? val : "";
    });

    const type = inferColumnType(values);
    const stats = computeColumnStats(values, type);

    return {
      name,
      type,
      missing: stats.missing ?? 0,
      unique: stats.unique ?? 0,
      ...(stats.min !== undefined ? { min: stats.min } : {}),
      ...(stats.max !== undefined ? { max: stats.max } : {}),
      ...(stats.mean !== undefined ? { mean: stats.mean } : {}),
      ...(stats.std !== undefined ? { std: stats.std } : {}),
      ...(stats.sample ? { sample: stats.sample } : {}),
    };
  });

  return {
    columns,
    rowCount: rows.length,
    source: "",
  };
}

/**
 * Detect a column that likely represents a time index.
 *
 * Prefers datetime columns, then numeric columns with names suggesting time.
 */
export function detectTimeIndex(columns: ColumnInfo[]): string | null {
  const timeNamePatterns = [
    /^(date|time|timestamp|datetime|dt|created|updated|ts)$/i,
    /date$/i,
    /time$/i,
    /^(year|month|day|hour|minute|second)$/i,
  ];

  // First: datetime columns with time-like names
  for (const col of columns) {
    if (col.type === "datetime") {
      for (const pattern of timeNamePatterns) {
        if (pattern.test(col.name)) {
          return col.name;
        }
      }
    }
  }

  // Second: any datetime column
  for (const col of columns) {
    if (col.type === "datetime") {
      return col.name;
    }
  }

  // Third: numeric columns with time-like names (e.g., epoch timestamps)
  for (const col of columns) {
    if (col.type === "numeric") {
      for (const pattern of timeNamePatterns) {
        if (pattern.test(col.name)) {
          return col.name;
        }
      }
    }
  }

  return null;
}

/**
 * Suggest columns that are plausible prediction targets.
 *
 * Excludes ID and datetime columns. Prefers numeric and categorical columns
 * with reasonable cardinality.
 */
export function suggestTargets(columns: ColumnInfo[]): string[] {
  const targetNamePatterns = [
    /^(target|label|class|y|output|prediction|outcome|status|result)$/i,
    /target$/i,
    /label$/i,
    /class$/i,
    /^is_/i,
    /^has_/i,
  ];

  const candidates: Array<{ name: string; priority: number }> = [];

  for (const col of columns) {
    // Skip ID, datetime, and text columns
    if (col.type === "id" || col.type === "datetime" || col.type === "text") {
      continue;
    }

    let priority = 0;

    // Boost columns with target-like names
    for (const pattern of targetNamePatterns) {
      if (pattern.test(col.name)) {
        priority += 10;
        break;
      }
    }

    // Boost boolean columns (natural binary classification targets)
    if (col.type === "boolean") {
      priority += 5;
    }

    // Boost categorical columns with low cardinality (good for classification)
    if (col.type === "categorical" && col.unique <= 20) {
      priority += 4;
    }

    // Boost numeric columns (good for regression)
    if (col.type === "numeric") {
      priority += 3;
    }

    // Penalize columns with high missing rate
    if (col.missing > 0) {
      // Compute missing rate carefully to avoid division by zero
      const totalRows = col.missing + col.unique; // approximate
      if (totalRows > 0 && col.missing / totalRows > 0.3) {
        priority -= 2;
      }
    }

    candidates.push({ name: col.name, priority });
  }

  return candidates
    .sort((a, b) => b.priority - a.priority)
    .map((c) => c.name);
}

/**
 * Suggest the ML task type based on a target column and the overall schema.
 *
 * Returns a human-readable task description or "unknown".
 */
export function suggestTask(
  targetColumn: ColumnInfo,
  schema: DatasetSchema
): string {
  const hasTimeIndex = detectTimeIndex(schema.columns) !== null;

  switch (targetColumn.type) {
    case "boolean":
      return hasTimeIndex
        ? "binary-classification (time-series)"
        : "binary-classification";

    case "categorical": {
      const prefix = hasTimeIndex ? "time-series " : "";
      if (targetColumn.unique === 2) {
        return `${prefix}binary-classification`;
      }
      return `${prefix}multiclass-classification (${targetColumn.unique} classes)`;
    }

    case "numeric": {
      if (hasTimeIndex) {
        return "time-series forecasting / regression";
      }
      // Check if it looks like a class label (small set of integers)
      if (
        targetColumn.unique <= 20 &&
        targetColumn.min !== undefined &&
        targetColumn.max !== undefined &&
        Number.isInteger(targetColumn.min) &&
        Number.isInteger(targetColumn.max)
      ) {
        return `multiclass-classification (${targetColumn.unique} classes, integer-encoded)`;
      }
      return "regression";
    }

    default:
      return "unknown";
  }
}
