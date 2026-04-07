import { z } from "zod";

// ─── Enums ───────────────────────────────────────────────────────────────────

export const DeviceEnum = z.enum(["cpu", "cuda", "mps"]);
export const TaskEnum = z.enum(["regression", "classification", "timeseries_forecasting"]);
export const ModelEnum = z.enum(["mlp", "lstm", "transformer", "rnn", "gru", "cnn"]);
export const OptimizerEnum = z.enum(["adam", "adamw", "sgd", "rmsprop"]);
export const SplitModeEnum = z.enum(["random", "chronological"]);

// ─── Project Configuration (neurolab.config.json) ───────────────────────────

export const PlottingConfigSchema = z.object({
  defaultWidth: z.number().int().positive().default(120),
  defaultHeight: z.number().int().positive().default(30),
});

export const AiConfigSchema = z.object({
  provider: z.string().min(1).default("anthropic"),
  model: z.string().min(1).default("claude-sonnet-4-20250514"),
  apiKey: z.string().optional(),
  safeMode: z.boolean().default(true),
});

export const CacheConfigSchema = z.object({
  enabled: z.boolean().default(true),
  dir: z.string().min(1).default(".neurolab/cache"),
});

export const ProjectConfigSchema = z.object({
  dataDir: z.string().min(1).default("data"),
  runsDir: z.string().min(1).default(".neurolab/runs"),
  exportsDir: z.string().min(1).default("exports"),
  modelsDir: z.string().min(1).default("models"),
  plotsDir: z.string().min(1).default("plots"),
  defaultDevice: DeviceEnum.default("cpu"),
  defaultSeed: z.number().int().nonnegative().default(42),
  defaultBackend: z.string().min(1).default("pytorch"),
  plotting: PlottingConfigSchema.default({}),
  ai: AiConfigSchema.default({}),
  cache: CacheConfigSchema.default({}),
});

// ─── Training Configuration ─────────────────────────────────────────────────

export const TrainConfigSchema = z.object({
  // Data source
  source: z.string().min(1),
  target: z.string().min(1),
  features: z.array(z.string().min(1)).optional(),
  exclude: z.array(z.string().min(1)).optional(),

  // Task and model
  task: TaskEnum,
  model: ModelEnum,

  // Training hyperparameters
  epochs: z.number().int().positive().default(100),
  batchSize: z.number().int().positive().default(32),
  lr: z.number().positive().default(0.001),
  layers: z.number().int().positive().default(2),
  hidden: z.number().int().positive().default(64),
  dropout: z.number().min(0).max(1).default(0.1),
  optimizer: OptimizerEnum.default("adam"),
  loss: z.string().min(1).optional(),
  metric: z.string().min(1).optional(),

  // Data splitting
  valSplit: z.number().min(0).max(1).default(0.2),
  testSplit: z.number().min(0).max(1).default(0.1),
  splitMode: SplitModeEnum.default("random"),

  // Time series specific
  seqLen: z.number().int().positive().optional(),
  lookahead: z.number().int().positive().optional(),
  forecastHorizon: z.number().int().positive().optional(),
  timeCol: z.string().min(1).optional(),

  // Data preprocessing
  normalize: z.boolean().default(false),
  standardize: z.boolean().default(true),

  // Runtime
  device: DeviceEnum.default("cpu"),
  seed: z.number().int().nonnegative().default(42),

  // Output
  save: z.boolean().default(true),
  runName: z.string().min(1).optional(),
  live: z.boolean().default(true),

  // Early stopping
  earlyStopping: z.boolean().default(true),
  patience: z.number().int().positive().default(10),
});

// ─── Run Metadata ───────────────────────────────────────────────────────────

export const RunMetadataSchema = z.object({
  runId: z.string().min(1),
  runName: z.string().min(1).optional(),
  timestamp: z.string().datetime(),
  duration: z.number().nonnegative(),
  status: z.enum(["completed", "failed", "stopped"]),

  // Configuration snapshot
  config: TrainConfigSchema,

  // Results
  finalMetrics: z.record(z.string(), z.number()),
  bestEpoch: z.number().int().nonnegative(),
  totalEpochs: z.number().int().nonnegative(),

  // Data info
  dataShape: z.object({
    rows: z.number().int().nonnegative(),
    cols: z.number().int().nonnegative(),
    features: z.array(z.string()),
    target: z.string(),
  }),

  // Artifact paths (relative to run directory)
  artifacts: z.object({
    model: z.string().optional(),
    metrics: z.string().optional(),
    plots: z.array(z.string()).default([]),
    logs: z.string().optional(),
  }),
});

// ─── Inspect Result ─────────────────────────────────────────────────────────

export const ColumnStatsSchema = z.object({
  name: z.string(),
  dtype: z.string(),
  count: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  missingPct: z.number().min(0).max(100),
  unique: z.number().int().nonnegative(),
  mean: z.number().optional(),
  std: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  median: z.number().optional(),
  topValues: z.array(z.object({
    value: z.string(),
    count: z.number().int().nonnegative(),
  })).optional(),
});

export const InspectResultSchema = z.object({
  source: z.string(),
  rows: z.number().int().nonnegative(),
  cols: z.number().int().nonnegative(),
  columns: z.array(ColumnStatsSchema),
  memoryUsageMB: z.number().nonnegative(),
  fileFormat: z.string(),
  preview: z.array(z.record(z.string(), z.unknown())).optional(),
  warnings: z.array(z.string()).default([]),
});

// ─── Inferred TypeScript Types ──────────────────────────────────────────────

export type PlottingConfig = z.infer<typeof PlottingConfigSchema>;
export type AiConfig = z.infer<typeof AiConfigSchema>;
export type CacheConfig = z.infer<typeof CacheConfigSchema>;
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;
export type TrainConfig = z.infer<typeof TrainConfigSchema>;
export type RunMetadata = z.infer<typeof RunMetadataSchema>;
export type ColumnStats = z.infer<typeof ColumnStatsSchema>;
export type InspectResult = z.infer<typeof InspectResultSchema>;

export type Device = z.infer<typeof DeviceEnum>;
export type Task = z.infer<typeof TaskEnum>;
export type Model = z.infer<typeof ModelEnum>;
export type Optimizer = z.infer<typeof OptimizerEnum>;
export type SplitMode = z.infer<typeof SplitModeEnum>;
