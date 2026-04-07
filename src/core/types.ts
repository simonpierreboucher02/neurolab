export interface ModelInfo {
  name: string;
  displayName: string;
  description: string;
  supportedTasks: TaskType[];
  requiresSequence: boolean;
  defaultConfig: Partial<ModelHyperparameters>;
}

export type TaskType = 'regression' | 'classification' | 'timeseries_forecasting';

export type ModelType = 'mlp' | 'lstm' | 'transformer' | 'rnn' | 'gru' | 'cnn';

export interface ModelHyperparameters {
  layers: number;
  hidden: number;
  dropout: number;
  lr: number;
  optimizer: string;
  batchSize: number;
  epochs: number;
  seqLen: number;
  lookahead: number;
  forecastHorizon: number;
  earlyStopping: boolean;
  patience: number;
  seed: number;
  device: string;
  normalize: boolean;
  standardize: boolean;
}

export interface RunConfig {
  runId: string;
  runName?: string;
  timestamp: string;
  command: string;
  source: string;
  target: string;
  features?: string[];
  exclude?: string[];
  task: TaskType;
  model: ModelType;
  hyperparameters: ModelHyperparameters;
  valSplit: number;
  testSplit: number;
  splitMode: 'random' | 'chronological';
  timeCol?: string;
  loss?: string;
  metric?: string;
}

export interface RunMetrics {
  trainLoss: number;
  valLoss: number;
  bestEpoch: number;
  bestValLoss: number;
  duration: number;
  taskMetrics: Record<string, number>;
}

export interface RunArtifacts {
  configPath: string;
  metricsPath: string;
  historyPath: string;
  modelPath: string;
  summaryPath: string;
  plotsDir: string;
}

export interface RunSummary {
  runId: string;
  runName?: string;
  timestamp: string;
  model: ModelType;
  task: TaskType;
  source: string;
  target: string;
  epochs: number;
  bestEpoch: number;
  trainLoss: number;
  valLoss: number;
  bestValLoss: number;
  duration: number;
  parameterCount?: number;
  taskMetrics: Record<string, number>;
}

export interface TrainingHistory {
  epochs: number[];
  trainLoss: number[];
  valLoss: number[];
  metrics: Record<string, number[]>;
  lr: number[];
}

export interface ComparisonEntry {
  runId: string;
  model: ModelType;
  task: TaskType;
  epochs: number;
  bestEpoch: number;
  trainLoss: number;
  valLoss: number;
  duration: number;
  parameterCount?: number;
  hyperparameters: Partial<ModelHyperparameters>;
  taskMetrics: Record<string, number>;
}
