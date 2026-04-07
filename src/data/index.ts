/**
 * NeuroLab Data Layer
 *
 * Public API for data loading, schema inference, inspection, and preprocessing.
 */

// Core types
export type {
  ColumnType,
  ColumnInfo,
  DatasetSchema,
  DatasetSplit,
  InspectResult,
  PreprocessConfig,
} from "./types";

// CSV loading
export {
  loadCSV,
  loadCSVFromURL,
  parseCSVContent,
} from "./csv-loader";

// JSON loading
export { loadJSON } from "./json-loader";

// Unified loader
export { loadData } from "./loader";

// Schema inference
export {
  inferSchema,
  inferColumnType,
  computeColumnStats,
  detectTimeIndex,
  suggestTargets,
  suggestTask,
} from "./schema";

// Dataset inspection
export { inspectDataset } from "./inspect";

// Preprocessing pipeline
export {
  preprocessDataset,
  normalizeColumn,
  standardizeColumn,
  encodeCategorial,
  handleMissing,
  buildSequences,
  splitData,
} from "./preprocess";
