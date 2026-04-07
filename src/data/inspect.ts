/**
 * NeuroLab Data Layer - Dataset Inspection
 *
 * Combines data loading with schema inference and quality analysis
 * to produce a comprehensive inspection report for any dataset.
 */

import type { InspectResult, DatasetSchema } from "./types";
import { loadData } from "./loader";
import {
  inferSchema,
  detectTimeIndex,
  suggestTargets,
  suggestTask,
} from "./schema";

/**
 * Count the number of exact duplicate rows in the dataset.
 *
 * Uses a hash set of serialized rows for O(n) detection.
 */
function countDuplicateRows(rows: string[][]): number {
  const seen = new Set<string>();
  let duplicates = 0;

  for (const row of rows) {
    const key = row.join("\x00");
    if (seen.has(key)) {
      duplicates++;
    } else {
      seen.add(key);
    }
  }

  return duplicates;
}

/**
 * Compute the skewness of a numeric array using the adjusted Fisher-Pearson formula.
 */
function computeSkewness(values: number[]): number {
  const n = values.length;
  if (n < 3) return 0;

  const mean = values.reduce((a, b) => a + b, 0) / n;
  const m2 = values.reduce((a, v) => a + (v - mean) ** 2, 0) / n;
  const m3 = values.reduce((a, v) => a + (v - mean) ** 3, 0) / n;

  if (m2 === 0) return 0;

  const std = Math.sqrt(m2);
  return m3 / std ** 3;
}

/**
 * Parse a column of string values to numbers, ignoring non-parseable values.
 */
function parseNumericColumn(rows: string[][], colIndex: number): number[] {
  const nums: number[] = [];
  for (const row of rows) {
    const raw = row[colIndex];
    if (raw === undefined) continue;
    const trimmed = raw.trim();
    if (trimmed === "") continue;
    const cleaned = trimmed
      .replace(/^[$\u20ac\u00a3\u00a5]/, "")
      .replace(/%$/, "")
      .replace(/,/g, "");
    const num = Number(cleaned);
    if (isFinite(num)) {
      nums.push(num);
    }
  }
  return nums;
}

/**
 * Generate data quality warnings based on schema analysis.
 */
function generateWarnings(
  schema: DatasetSchema,
  rows: string[][],
  duplicateRows: number
): string[] {
  const warnings: string[] = [];

  // Small dataset warning
  if (schema.rowCount < 50) {
    warnings.push(
      `Very small dataset (${schema.rowCount} rows). Model may overfit.`
    );
  } else if (schema.rowCount < 200) {
    warnings.push(
      `Small dataset (${schema.rowCount} rows). Consider using regularization.`
    );
  }

  // Duplicate row warning
  if (duplicateRows > 0) {
    const pct = ((duplicateRows / schema.rowCount) * 100).toFixed(1);
    warnings.push(
      `Found ${duplicateRows} duplicate rows (${pct}% of data).`
    );
  }

  // Per-column warnings
  for (let i = 0; i < schema.columns.length; i++) {
    const col = schema.columns[i]!;

    // High missing rate
    if (schema.rowCount > 0) {
      const missingRate = col.missing / schema.rowCount;
      if (missingRate > 0.5) {
        warnings.push(
          `Column "${col.name}" has ${(missingRate * 100).toFixed(1)}% missing values. Consider dropping it.`
        );
      } else if (missingRate > 0.1) {
        warnings.push(
          `Column "${col.name}" has ${(missingRate * 100).toFixed(1)}% missing values.`
        );
      }
    }

    // Constant columns
    if (col.unique <= 1 && col.type !== "id") {
      warnings.push(
        `Column "${col.name}" is constant (${col.unique} unique value). It carries no information.`
      );
    }

    // High cardinality categoricals
    if (
      col.type === "categorical" &&
      col.unique > 100 &&
      schema.rowCount > 0
    ) {
      warnings.push(
        `Column "${col.name}" has high cardinality (${col.unique} categories). Consider encoding or reducing.`
      );
    }

    // Numeric skew
    if (col.type === "numeric") {
      const nums = parseNumericColumn(rows, i);
      if (nums.length > 10) {
        const skew = computeSkewness(nums);
        if (Math.abs(skew) > 2) {
          warnings.push(
            `Column "${col.name}" is highly skewed (skewness=${skew.toFixed(2)}). Consider log-transform.`
          );
        }
      }
    }
  }

  // Class imbalance detection for categorical targets
  const targetCandidates = suggestTargets(schema.columns);
  if (targetCandidates.length > 0) {
    const topTarget = schema.columns.find(
      (c) => c.name === targetCandidates[0]
    );
    if (
      topTarget &&
      (topTarget.type === "categorical" || topTarget.type === "boolean") &&
      topTarget.unique >= 2
    ) {
      const targetIdx = schema.columns.indexOf(topTarget);
      if (targetIdx >= 0) {
        const classCounts = new Map<string, number>();
        for (const row of rows) {
          const val = row[targetIdx]?.trim() ?? "";
          if (val !== "") {
            classCounts.set(val, (classCounts.get(val) ?? 0) + 1);
          }
        }

        if (classCounts.size >= 2) {
          const counts = Array.from(classCounts.values());
          const maxCount = Math.max(...counts);
          const minCount = Math.min(...counts);
          if (maxCount > minCount * 5) {
            warnings.push(
              `Potential class imbalance in "${topTarget.name}": ` +
                `majority class is ${(maxCount / minCount).toFixed(1)}x the minority class.`
            );
          }
        }
      }
    }
  }

  return warnings;
}

/**
 * Generate actionable suggestions based on the dataset analysis.
 */
function generateSuggestions(
  schema: DatasetSchema,
  _rows: string[][],
  duplicateRows: number,
  timeIndexCandidate: string | null
): string[] {
  const suggestions: string[] = [];

  // Duplicate handling
  if (duplicateRows > 0) {
    suggestions.push(
      "Consider removing duplicate rows before training."
    );
  }

  // Missing value strategies
  const columnsWithMissing = schema.columns.filter((c) => c.missing > 0);
  if (columnsWithMissing.length > 0) {
    const highMissing = columnsWithMissing.filter(
      (c) => schema.rowCount > 0 && c.missing / schema.rowCount > 0.5
    );
    const lowMissing = columnsWithMissing.filter(
      (c) => schema.rowCount > 0 && c.missing / schema.rowCount <= 0.5
    );

    if (highMissing.length > 0) {
      suggestions.push(
        `Drop columns with >50% missing: ${highMissing.map((c) => `"${c.name}"`).join(", ")}.`
      );
    }
    if (lowMissing.length > 0) {
      suggestions.push(
        "Use mean/median imputation for numeric columns with moderate missingness."
      );
    }
  }

  // ID column removal
  const idCols = schema.columns.filter((c) => c.type === "id");
  if (idCols.length > 0) {
    suggestions.push(
      `Exclude ID columns from features: ${idCols.map((c) => `"${c.name}"`).join(", ")}.`
    );
  }

  // Time-series suggestions
  if (timeIndexCandidate) {
    suggestions.push(
      `Time index detected ("${timeIndexCandidate}"). Consider time-series mode with chronological splitting.`
    );
  }

  // Normalization
  const numericCols = schema.columns.filter((c) => c.type === "numeric");
  if (numericCols.length >= 2) {
    const ranges = numericCols
      .filter((c) => c.min !== undefined && c.max !== undefined)
      .map((c) => (c.max! - c.min!));
    if (ranges.length >= 2) {
      const maxRange = Math.max(...ranges);
      const minRange = Math.min(...ranges);
      if (minRange > 0 && maxRange / minRange > 100) {
        suggestions.push(
          "Numeric features have very different scales. Use normalization or standardization."
        );
      }
    }
  }

  // High-cardinality categoricals
  const highCardCats = schema.columns.filter(
    (c) => c.type === "categorical" && c.unique > 50
  );
  if (highCardCats.length > 0) {
    suggestions.push(
      `Consider label encoding for high-cardinality categoricals: ${highCardCats.map((c) => `"${c.name}"`).join(", ")}.`
    );
  }

  return suggestions;
}

/**
 * Perform a comprehensive inspection of a dataset.
 *
 * Loads the data, infers schema, detects quality issues, and provides
 * actionable recommendations for preprocessing and training.
 *
 * @param source - File path, URL, or data source string.
 * @param query  - Optional query for database sources.
 * @returns Full inspection result with schema, warnings, and suggestions.
 */
export async function inspectDataset(
  source: string,
  query?: string
): Promise<InspectResult> {
  const { headers, rows } = await loadData(source, query);

  if (headers.length === 0) {
    throw new Error("Dataset has no columns");
  }

  const schema = inferSchema(headers, rows);
  schema.source = source;

  const duplicateRows = countDuplicateRows(rows);
  const timeIndexCandidate = detectTimeIndex(schema.columns);
  const targetCandidates = suggestTargets(schema.columns);

  // Determine likely task
  let likelyTask: string | null = null;
  if (targetCandidates.length > 0) {
    const topTargetName = targetCandidates[0]!;
    const topTargetCol = schema.columns.find((c) => c.name === topTargetName);
    if (topTargetCol) {
      likelyTask = suggestTask(topTargetCol, schema);
    }
  }

  const warnings = generateWarnings(schema, rows, duplicateRows);
  const suggestions = generateSuggestions(
    schema,
    rows,
    duplicateRows,
    timeIndexCandidate
  );

  return {
    schema,
    warnings,
    suggestions,
    targetCandidates,
    likelyTask,
    duplicateRows,
    timeIndexCandidate,
  };
}
