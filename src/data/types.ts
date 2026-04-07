/**
 * NeuroLab Data Layer - Core Type Definitions
 *
 * Provides the foundational types used across the data loading,
 * inspection, schema inference, and preprocessing pipeline.
 */

/** Supported column data types for schema inference. */
export type ColumnType =
  | "numeric"
  | "categorical"
  | "datetime"
  | "text"
  | "boolean"
  | "id";

/** Detailed metadata for a single dataset column. */
export interface ColumnInfo {
  /** Column header name. */
  name: string;
  /** Inferred data type. */
  type: ColumnType;
  /** Count of missing / empty values. */
  missing: number;
  /** Count of unique non-missing values. */
  unique: number;
  /** Minimum value (numeric columns only). */
  min?: number;
  /** Maximum value (numeric columns only). */
  max?: number;
  /** Arithmetic mean (numeric columns only). */
  mean?: number;
  /** Standard deviation (numeric columns only). */
  std?: number;
  /** Up to 5 sample values for quick inspection. */
  sample?: string[];
}

/** Full schema description of a loaded dataset. */
export interface DatasetSchema {
  /** Column-level metadata. */
  columns: ColumnInfo[];
  /** Total number of data rows (excludes header). */
  rowCount: number;
  /** Original source identifier (path, URL, etc.). */
  source: string;
}

/** Train / validation / test split with associated targets. */
export interface DatasetSplit {
  /** Training feature rows. */
  train: number[][];
  /** Validation feature rows. */
  val: number[][];
  /** Test feature rows. */
  test: number[][];
  /** Training target values. */
  trainTargets: number[];
  /** Validation target values. */
  valTargets: number[];
  /** Test target values. */
  testTargets: number[];
  /** Ordered feature names matching column indices. */
  featureNames: string[];
  /** Name of the target column. */
  targetName: string;
}

/** Comprehensive inspection result for a dataset. */
export interface InspectResult {
  /** Inferred schema. */
  schema: DatasetSchema;
  /** Data quality warnings (e.g. high missingness, skew). */
  warnings: string[];
  /** Actionable suggestions for the user. */
  suggestions: string[];
  /** Column names that are plausible prediction targets. */
  targetCandidates: string[];
  /** Best-guess ML task type, or null if undetermined. */
  likelyTask: string | null;
  /** Number of exact duplicate rows. */
  duplicateRows: number;
  /** Column name likely representing a time index, or null. */
  timeIndexCandidate: string | null;
}

/** Configuration for the preprocessing pipeline. */
export interface PreprocessConfig {
  /** Min-max normalize numeric features to [0, 1]. */
  normalize?: boolean;
  /** Z-score standardize numeric features. */
  standardize?: boolean;
  /** Encoding strategy for categorical columns. */
  categoricalEncoding?: "onehot" | "label";
  /** Strategy for handling missing values. */
  missingStrategy?: "drop" | "mean" | "median" | "zero";
  /** Name of the datetime column for time-series mode. */
  timeCol?: string;
  /** Sequence length for time-series windowing. */
  seqLen?: number;
  /** Forecast horizon for time-series targets. */
  lookahead?: number;
}
