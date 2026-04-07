// ─── Config Module ──────────────────────────────────────────────────────────
// Re-exports all configuration schemas, types, defaults, and loaders.

export {
  // Zod schemas
  DeviceEnum,
  TaskEnum,
  ModelEnum,
  OptimizerEnum,
  SplitModeEnum,
  PlottingConfigSchema,
  AiConfigSchema,
  CacheConfigSchema,
  ProjectConfigSchema,
  TrainConfigSchema,
  RunMetadataSchema,
  ColumnStatsSchema,
  InspectResultSchema,
  // TypeScript types
  type PlottingConfig,
  type AiConfig,
  type CacheConfig,
  type ProjectConfig,
  type TrainConfig,
  type RunMetadata,
  type ColumnStats,
  type InspectResult,
  type Device,
  type Task,
  type Model,
  type Optimizer,
  type SplitMode,
} from "./schema";

export {
  DEFAULT_PROJECT_CONFIG,
  DEFAULT_TRAIN_PARAMS,
  DEFAULT_SEQ_LEN,
  DEFAULT_LOOKAHEAD,
  DEFAULT_FORECAST_HORIZON,
  SUPPORTED_LOSSES,
  SUPPORTED_METRICS,
  getTaskDefaults,
  getModelDefaults,
} from "./defaults";

export {
  findProjectConfig,
  loadProjectConfig,
  mergeWithDefaults,
  resolveTrainConfig,
} from "./loader";
