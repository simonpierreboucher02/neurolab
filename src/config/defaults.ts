import type { ProjectConfig, Task, TrainConfig } from "./schema";

// ─── Project Defaults ───────────────────────────────────────────────────────

export const DEFAULT_PROJECT_CONFIG: ProjectConfig = {
  dataDir: "data",
  runsDir: ".neurolab/runs",
  exportsDir: "exports",
  modelsDir: "models",
  plotsDir: "plots",
  defaultDevice: "cpu",
  defaultSeed: 42,
  defaultBackend: "pytorch",
  plotting: {
    defaultWidth: 120,
    defaultHeight: 30,
  },
  ai: {
    provider: "anthropic",
    model: "claude-sonnet-4-20250514",
    safeMode: true,
  },
  cache: {
    enabled: true,
    dir: ".neurolab/cache",
  },
};

// ─── Training Defaults ──────────────────────────────────────────────────────

export const DEFAULT_TRAIN_PARAMS: Omit<TrainConfig, "source" | "target" | "task" | "model"> = {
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

// ─── Task-Specific Defaults ─────────────────────────────────────────────────

interface TaskDefaults {
  loss: string;
  metric: string;
  normalize: boolean;
  standardize: boolean;
  splitMode: "random" | "chronological";
}

const TASK_DEFAULTS: Record<Task, TaskDefaults> = {
  regression: {
    loss: "mse",
    metric: "r2",
    normalize: false,
    standardize: true,
    splitMode: "random",
  },
  classification: {
    loss: "cross_entropy",
    metric: "accuracy",
    normalize: false,
    standardize: true,
    splitMode: "random",
  },
  timeseries_forecasting: {
    loss: "mse",
    metric: "mae",
    normalize: true,
    standardize: false,
    splitMode: "chronological",
  },
};

export function getTaskDefaults(task: Task): TaskDefaults {
  return TASK_DEFAULTS[task];
}

// ─── Model-Specific Defaults ────────────────────────────────────────────────

interface ModelDefaults {
  layers: number;
  hidden: number;
  dropout: number;
  batchSize: number;
}

const MODEL_DEFAULTS: Record<string, ModelDefaults> = {
  mlp: {
    layers: 3,
    hidden: 128,
    dropout: 0.2,
    batchSize: 64,
  },
  lstm: {
    layers: 2,
    hidden: 64,
    dropout: 0.1,
    batchSize: 32,
  },
  gru: {
    layers: 2,
    hidden: 64,
    dropout: 0.1,
    batchSize: 32,
  },
  rnn: {
    layers: 2,
    hidden: 64,
    dropout: 0.1,
    batchSize: 32,
  },
  transformer: {
    layers: 4,
    hidden: 128,
    dropout: 0.1,
    batchSize: 32,
  },
  cnn: {
    layers: 3,
    hidden: 64,
    dropout: 0.2,
    batchSize: 64,
  },
};

export function getModelDefaults(model: string): ModelDefaults | undefined {
  return MODEL_DEFAULTS[model];
}

// ─── Time Series Defaults ───────────────────────────────────────────────────

export const DEFAULT_SEQ_LEN = 30;
export const DEFAULT_LOOKAHEAD = 1;
export const DEFAULT_FORECAST_HORIZON = 1;

// ─── Supported Loss Functions per Task ──────────────────────────────────────

export const SUPPORTED_LOSSES: Record<Task, readonly string[]> = {
  regression: ["mse", "mae", "huber", "smooth_l1"],
  classification: ["cross_entropy", "bce", "focal", "label_smoothing"],
  timeseries_forecasting: ["mse", "mae", "huber", "smooth_l1"],
};

// ─── Supported Metrics per Task ─────────────────────────────────────────────

export const SUPPORTED_METRICS: Record<Task, readonly string[]> = {
  regression: ["r2", "mse", "rmse", "mae", "mape"],
  classification: ["accuracy", "f1", "precision", "recall", "auc"],
  timeseries_forecasting: ["mae", "mse", "rmse", "mape", "smape"],
};
