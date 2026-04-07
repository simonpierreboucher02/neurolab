/**
 * NeuroLab Data Layer - Preprocessing Pipeline
 *
 * Transforms raw tabular data into model-ready numeric arrays with
 * train/val/test splits. Supports normalization, standardization,
 * categorical encoding, missing value handling, and time-series windowing.
 */

import type { DatasetSplit, PreprocessConfig } from "./types";
import { inferColumnType } from "./schema";

/** Extended config that includes target and feature selection. */
interface FullPreprocessConfig extends PreprocessConfig {
  /** Name of the target column (required). */
  target: string;
  /** Explicit list of feature column names. If omitted, all non-target/non-excluded columns are used. */
  features?: string[];
  /** Column names to exclude from features. */
  exclude?: string[];
}

/** Result of min-max normalization. */
interface NormalizeResult {
  normalized: number[];
  min: number;
  max: number;
}

/** Result of z-score standardization. */
interface StandardizeResult {
  standardized: number[];
  mean: number;
  std: number;
}

/** Result of categorical encoding. */
interface EncodeResult {
  encoded: number[];
  mapping: Record<string, number>;
}

/** Result of sequence building for time-series. */
interface SequenceResult {
  sequences: number[][][];
  seqTargets: number[];
}

/**
 * Min-max normalize a numeric column to [0, 1].
 *
 * If all values are identical, returns all zeros.
 */
export function normalizeColumn(values: number[]): NormalizeResult {
  if (values.length === 0) {
    return { normalized: [], min: 0, max: 0 };
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;

  const normalized =
    range === 0
      ? values.map(() => 0)
      : values.map((v) => (v - min) / range);

  return { normalized, min, max };
}

/**
 * Z-score standardize a numeric column to zero mean and unit variance.
 *
 * If all values are identical (std=0), returns all zeros.
 */
export function standardizeColumn(values: number[]): StandardizeResult {
  if (values.length === 0) {
    return { standardized: [], mean: 0, std: 0 };
  }

  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance);

  const standardized =
    std === 0
      ? values.map(() => 0)
      : values.map((v) => (v - mean) / std);

  return { standardized, mean, std };
}

/**
 * Encode categorical string values as integer labels.
 *
 * Assigns integers starting from 0 in order of first appearance.
 */
export function encodeCategorial(values: string[]): EncodeResult {
  const mapping: Record<string, number> = {};
  let nextIndex = 0;

  const encoded = values.map((v) => {
    const key = v.trim();
    if (!(key in mapping)) {
      mapping[key] = nextIndex;
      nextIndex++;
    }
    return mapping[key]!;
  });

  return { encoded, mapping };
}

/**
 * Handle missing values according to the specified strategy.
 *
 * @param values   - Raw string values for a single column.
 * @param strategy - One of "drop", "mean", "median", "zero".
 * @returns Array of string values with missing values replaced (same length for non-"drop" strategies).
 */
export function handleMissing(
  values: string[],
  strategy: string
): string[] {
  const isMissing = (v: string): boolean => v.trim() === "";

  switch (strategy) {
    case "drop":
      // Mark missing with a sentinel - the caller handles row-level filtering
      return values.map((v) => (isMissing(v) ? "__DROP__" : v));

    case "mean": {
      const nums = values
        .filter((v) => !isMissing(v))
        .map((v) => Number(v.replace(/,/g, "")))
        .filter((n) => isFinite(n));
      const mean =
        nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
      return values.map((v) => (isMissing(v) ? String(mean) : v));
    }

    case "median": {
      const nums = values
        .filter((v) => !isMissing(v))
        .map((v) => Number(v.replace(/,/g, "")))
        .filter((n) => isFinite(n))
        .sort((a, b) => a - b);
      let median = 0;
      if (nums.length > 0) {
        const mid = Math.floor(nums.length / 2);
        median =
          nums.length % 2 === 0
            ? (nums[mid - 1]! + nums[mid]!) / 2
            : nums[mid]!;
      }
      return values.map((v) => (isMissing(v) ? String(median) : v));
    }

    case "zero":
      return values.map((v) => (isMissing(v) ? "0" : v));

    default:
      throw new Error(`Unknown missing value strategy: "${strategy}"`);
  }
}

/**
 * Build sliding-window sequences for time-series models (LSTM, Transformer, etc.).
 *
 * @param data      - 2D array of numeric features, one row per timestep.
 * @param targets   - 1D array of target values, one per timestep.
 * @param seqLen    - Number of past timesteps per input window.
 * @param lookahead - Number of timesteps ahead to predict (1 = next step).
 * @returns Windowed sequences and their corresponding targets.
 */
export function buildSequences(
  data: number[][],
  targets: number[],
  seqLen: number,
  lookahead: number
): SequenceResult {
  if (seqLen < 1) {
    throw new Error(`seqLen must be >= 1, got ${seqLen}`);
  }
  if (lookahead < 1) {
    throw new Error(`lookahead must be >= 1, got ${lookahead}`);
  }
  if (data.length !== targets.length) {
    throw new Error(
      `data length (${data.length}) and targets length (${targets.length}) must match`
    );
  }

  const sequences: number[][][] = [];
  const seqTargets: number[] = [];

  const maxStart = data.length - seqLen - lookahead + 1;
  for (let i = 0; i < maxStart; i++) {
    const seq = data.slice(i, i + seqLen);
    const targetIdx = i + seqLen + lookahead - 1;
    const target = targets[targetIdx];
    if (target === undefined) break;
    sequences.push(seq);
    seqTargets.push(target);
  }

  return { sequences, seqTargets };
}

/**
 * Split numeric data and targets into train/val/test sets.
 *
 * @param data      - 2D numeric feature array.
 * @param targets   - 1D numeric target array.
 * @param valSplit  - Fraction for validation (default 0.15).
 * @param testSplit - Fraction for test (default 0.15).
 * @param mode      - "random" for shuffled split, "chronological" for ordered split.
 * @param featureNames - Names of the feature columns.
 * @param targetName   - Name of the target column.
 */
export function splitData(
  data: number[][],
  targets: number[],
  valSplit: number,
  testSplit: number,
  mode: "random" | "chronological",
  featureNames: string[],
  targetName: string
): DatasetSplit {
  if (data.length !== targets.length) {
    throw new Error(
      `data length (${data.length}) and targets length (${targets.length}) must match`
    );
  }

  const n = data.length;
  if (n === 0) {
    return {
      train: [],
      val: [],
      test: [],
      trainTargets: [],
      valTargets: [],
      testTargets: [],
      featureNames,
      targetName,
    };
  }

  // Create index array
  const indices = Array.from({ length: n }, (_, i) => i);

  if (mode === "random") {
    // Fisher-Yates shuffle with seeded-like determinism (use fixed seed approach)
    for (let i = indices.length - 1; i > 0; i--) {
      // Simple deterministic-ish shuffle based on index
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = indices[i]!;
      indices[i] = indices[j]!;
      indices[j] = tmp;
    }
  }
  // For chronological mode, indices stay in order

  const testCount = Math.max(1, Math.round(n * testSplit));
  const valCount = Math.max(1, Math.round(n * valSplit));
  const trainCount = Math.max(0, n - valCount - testCount);

  // If dataset is too small to split properly, adjust
  if (trainCount <= 0) {
    // Give everything to train with minimal val/test
    const effectiveTest = Math.min(testCount, Math.floor(n * 0.2));
    const effectiveVal = Math.min(valCount, Math.floor(n * 0.2));
    const effectiveTrain = n - effectiveVal - effectiveTest;

    const trainIdx = indices.slice(0, Math.max(1, effectiveTrain));
    const valIdx = indices.slice(
      Math.max(1, effectiveTrain),
      Math.max(1, effectiveTrain) + effectiveVal
    );
    const testIdx = indices.slice(
      Math.max(1, effectiveTrain) + effectiveVal,
      Math.max(1, effectiveTrain) + effectiveVal + effectiveTest
    );

    return {
      train: trainIdx.map((i) => data[i]!),
      val: valIdx.map((i) => data[i]!),
      test: testIdx.map((i) => data[i]!),
      trainTargets: trainIdx.map((i) => targets[i]!),
      valTargets: valIdx.map((i) => targets[i]!),
      testTargets: testIdx.map((i) => targets[i]!),
      featureNames,
      targetName,
    };
  }

  const trainIdx = indices.slice(0, trainCount);
  const valIdx = indices.slice(trainCount, trainCount + valCount);
  const testIdx = indices.slice(trainCount + valCount, trainCount + valCount + testCount);

  return {
    train: trainIdx.map((i) => data[i]!),
    val: valIdx.map((i) => data[i]!),
    test: testIdx.map((i) => data[i]!),
    trainTargets: trainIdx.map((i) => targets[i]!),
    valTargets: valIdx.map((i) => targets[i]!),
    testTargets: testIdx.map((i) => targets[i]!),
    featureNames,
    targetName,
  };
}

/**
 * One-hot encode a single categorical column.
 *
 * Returns one new column per unique category, with 0/1 values.
 */
function oneHotEncode(
  values: string[]
): { columns: number[][]; names: string[]; mapping: Record<string, number> } {
  const categories = Array.from(new Set(values.map((v) => v.trim())));
  categories.sort(); // Deterministic order

  const mapping: Record<string, number> = {};
  categories.forEach((cat, idx) => {
    mapping[cat] = idx;
  });

  // Each row produces N columns (one per category)
  const columns: number[][] = values.map((v) => {
    const vec = new Array<number>(categories.length).fill(0);
    const idx = mapping[v.trim()];
    if (idx !== undefined) {
      vec[idx] = 1;
    }
    return vec;
  });

  const names = categories.map((cat) => cat);

  return { columns, names, mapping };
}

/**
 * Parse a string value to a number, returning NaN for unparseable values.
 */
function toNumber(value: string): number {
  const cleaned = value
    .trim()
    .replace(/^[$\u20ac\u00a3\u00a5]/, "")
    .replace(/%$/, "")
    .replace(/,/g, "");
  return Number(cleaned);
}

/**
 * Full preprocessing pipeline: transforms raw tabular data into a DatasetSplit.
 *
 * Steps:
 * 1. Select features and target
 * 2. Handle missing values
 * 3. Filter drop-marked rows
 * 4. Encode categoricals
 * 5. Convert all features to numeric
 * 6. Normalize or standardize
 * 7. Split into train/val/test
 *
 * @param headers - Column header names.
 * @param rows    - Raw string data rows.
 * @param config  - Preprocessing configuration including target selection.
 * @returns Ready-to-train DatasetSplit.
 */
export function preprocessDataset(
  headers: string[],
  rows: string[][],
  config: FullPreprocessConfig
): DatasetSplit {
  const { target, features, exclude } = config;

  // Validate target column exists
  const targetIdx = headers.indexOf(target);
  if (targetIdx === -1) {
    throw new Error(
      `Target column "${target}" not found. Available columns: ${headers.join(", ")}`
    );
  }

  // Determine feature columns
  const excludeSet = new Set(exclude ?? []);
  excludeSet.add(target); // Always exclude target from features

  let featureIndices: number[];
  let featureNames: string[];

  if (features && features.length > 0) {
    // Explicit feature selection
    featureIndices = features.map((f) => {
      const idx = headers.indexOf(f);
      if (idx === -1) {
        throw new Error(
          `Feature column "${f}" not found. Available columns: ${headers.join(", ")}`
        );
      }
      return idx;
    });
    featureNames = features;
  } else {
    // Auto-select: all columns except target and excluded
    featureIndices = [];
    featureNames = [];
    for (let i = 0; i < headers.length; i++) {
      const name = headers[i]!;
      if (!excludeSet.has(name)) {
        featureIndices.push(i);
        featureNames.push(name);
      }
    }
  }

  if (featureIndices.length === 0) {
    throw new Error("No feature columns selected. Check your features/exclude configuration.");
  }

  // Extract column values
  const missingStrategy = config.missingStrategy ?? "zero";

  // Handle missing values per column
  const processedColumns: string[][] = [];
  for (const colIdx of featureIndices) {
    const colValues = rows.map((row) => {
      const val = row[colIdx];
      return val !== undefined ? val : "";
    });
    processedColumns.push(handleMissing(colValues, missingStrategy));
  }

  const targetValues = rows.map((row) => {
    const val = row[targetIdx];
    return val !== undefined ? val : "";
  });
  const processedTarget = handleMissing(targetValues, missingStrategy);

  // Filter rows marked for dropping
  let validIndices: number[];
  if (missingStrategy === "drop") {
    validIndices = [];
    for (let i = 0; i < rows.length; i++) {
      const shouldDrop =
        processedTarget[i] === "__DROP__" ||
        processedColumns.some((col) => col[i] === "__DROP__");
      if (!shouldDrop) {
        validIndices.push(i);
      }
    }
  } else {
    validIndices = Array.from({ length: rows.length }, (_, i) => i);
  }

  if (validIndices.length === 0) {
    throw new Error("No valid rows remain after handling missing values");
  }

  // Infer column types for feature columns
  const categoricalEncoding = config.categoricalEncoding ?? "label";

  // Build numeric feature matrix
  const expandedFeatureNames: string[] = [];
  const featureColumnsNumeric: number[][] = []; // Array of columns, each column is an array of values

  for (let fIdx = 0; fIdx < featureIndices.length; fIdx++) {
    const colIdx = featureIndices[fIdx]!;
    const colValues = validIndices.map((ri) => {
      const val = processedColumns[fIdx]?.[ri];
      return val !== undefined ? val : "";
    });

    const originalValues = rows.map((row) => {
      const val = row[colIdx];
      return val !== undefined ? val : "";
    });
    const colType = inferColumnType(originalValues);

    if (colType === "numeric" || colType === "id") {
      const nums = colValues.map((v) => {
        const n = toNumber(v);
        return isFinite(n) ? n : 0;
      });
      featureColumnsNumeric.push(nums);
      expandedFeatureNames.push(featureNames[fIdx]!);
    } else if (colType === "boolean") {
      const boolMap: Record<string, number> = {
        true: 1,
        yes: 1,
        y: 1,
        "1": 1,
        t: 1,
        on: 1,
        false: 0,
        no: 0,
        n: 0,
        "0": 0,
        f: 0,
        off: 0,
      };
      const nums = colValues.map((v) => {
        const mapped = boolMap[v.trim().toLowerCase()];
        return mapped !== undefined ? mapped : 0;
      });
      featureColumnsNumeric.push(nums);
      expandedFeatureNames.push(featureNames[fIdx]!);
    } else if (
      colType === "categorical" ||
      colType === "text" ||
      colType === "datetime"
    ) {
      if (categoricalEncoding === "onehot") {
        const { columns: ohCols, names: ohNames } = oneHotEncode(colValues);
        // ohCols is row-major: ohCols[row][catIdx]
        // We need column-major
        if (ohNames.length > 0 && ohCols.length > 0) {
          for (let catIdx = 0; catIdx < ohNames.length; catIdx++) {
            const col = ohCols.map((row) => row[catIdx] ?? 0);
            featureColumnsNumeric.push(col);
            expandedFeatureNames.push(
              `${featureNames[fIdx]!}_${ohNames[catIdx]!}`
            );
          }
        }
      } else {
        // Label encoding
        const { encoded } = encodeCategorial(colValues);
        featureColumnsNumeric.push(encoded);
        expandedFeatureNames.push(featureNames[fIdx]!);
      }
    }
  }

  if (featureColumnsNumeric.length === 0) {
    throw new Error("No numeric features after encoding");
  }

  // Convert column-major to row-major
  const numRows = validIndices.length;
  const numericData: number[][] = [];
  for (let r = 0; r < numRows; r++) {
    const row: number[] = [];
    for (const col of featureColumnsNumeric) {
      row.push(col[r] ?? 0);
    }
    numericData.push(row);
  }

  // Process target column
  const targetVals = validIndices.map((ri) => {
    const val = processedTarget[ri];
    return val !== undefined ? val : "";
  });

  const targetType = inferColumnType(
    rows.map((row) => {
      const val = row[targetIdx];
      return val !== undefined ? val : "";
    })
  );

  let numericTargets: number[];
  if (targetType === "numeric") {
    numericTargets = targetVals.map((v) => {
      const n = toNumber(v);
      return isFinite(n) ? n : 0;
    });
  } else if (targetType === "boolean") {
    const boolMap: Record<string, number> = {
      true: 1,
      yes: 1,
      y: 1,
      "1": 1,
      t: 1,
      on: 1,
      false: 0,
      no: 0,
      n: 0,
      "0": 0,
      f: 0,
      off: 0,
    };
    numericTargets = targetVals.map((v) => {
      const mapped = boolMap[v.trim().toLowerCase()];
      return mapped !== undefined ? mapped : 0;
    });
  } else {
    // Categorical / text / datetime => label encode
    const { encoded } = encodeCategorial(targetVals);
    numericTargets = encoded;
  }

  // Apply normalization or standardization to features
  if (config.normalize) {
    for (let c = 0; c < featureColumnsNumeric.length; c++) {
      const colVals = numericData.map((row) => row[c] ?? 0);
      const { normalized } = normalizeColumn(colVals);
      for (let r = 0; r < numericData.length; r++) {
        numericData[r]![c] = normalized[r]!;
      }
    }
  } else if (config.standardize) {
    for (let c = 0; c < featureColumnsNumeric.length; c++) {
      const colVals = numericData.map((row) => row[c] ?? 0);
      const { standardized } = standardizeColumn(colVals);
      for (let r = 0; r < numericData.length; r++) {
        numericData[r]![c] = standardized[r]!;
      }
    }
  }

  // Time-series mode: build sequences then split chronologically
  if (config.timeCol && config.seqLen && config.seqLen > 0) {
    const seqLen = config.seqLen;
    const lookahead = config.lookahead ?? 1;

    const { sequences, seqTargets } = buildSequences(
      numericData,
      numericTargets,
      seqLen,
      lookahead
    );

    if (sequences.length === 0) {
      throw new Error(
        `No sequences could be built with seqLen=${seqLen} and lookahead=${lookahead} ` +
          `from ${numericData.length} rows`
      );
    }

    // Flatten sequences for the split: each sequence becomes a flat row
    const flatData = sequences.map((seq) => seq.flat());

    // Chronological split for time-series
    const valSplit = 0.15;
    const testSplit = 0.15;

    // Generate expanded feature names for sequences
    const seqFeatureNames: string[] = [];
    for (let t = 0; t < seqLen; t++) {
      for (const name of expandedFeatureNames) {
        seqFeatureNames.push(`t-${seqLen - t}_${name}`);
      }
    }

    return splitData(
      flatData,
      seqTargets,
      valSplit,
      testSplit,
      "chronological",
      seqFeatureNames,
      target
    );
  }

  // Standard (non-time-series) split
  const splitMode: "random" | "chronological" = config.timeCol
    ? "chronological"
    : "random";
  const valSplit = 0.15;
  const testSplit = 0.15;

  return splitData(
    numericData,
    numericTargets,
    valSplit,
    testSplit,
    splitMode,
    expandedFeatureNames,
    target
  );
}
