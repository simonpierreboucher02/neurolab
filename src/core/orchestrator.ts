import * as fs from 'fs';
import * as path from 'path';
import { TrainRequest, EpochUpdate, TrainComplete, runTraining } from './bridge';
import { getModelInfo, getDefaultLoss, getDefaultMetric, validateModelTask } from './model-registry';
import {
  RunConfig,
  RunMetrics,
  RunSummary,
  TrainingHistory,
  ModelType,
  TaskType,
} from './types';
import {
  nextRunId,
  createRunDir,
  saveRunConfig,
  saveRunMetrics,
  saveRunSummary,
  saveTrainingHistory,
} from '../runs/manager';

export interface TrainOptions {
  source: string;
  target: string;
  features?: string[];
  exclude?: string[];
  task: TaskType;
  model: ModelType;
  epochs: number;
  batchSize: number;
  lr: number;
  layers: number;
  hidden: number;
  dropout: number;
  optimizer: string;
  loss?: string;
  metric?: string;
  valSplit: number;
  testSplit: number;
  seqLen?: number;
  lookahead: number;
  normalize: boolean;
  standardize: boolean;
  device: string;
  seed: number;
  earlyStopping: boolean;
  patience: number;
  runName?: string;
  splitMode: 'random' | 'chronological';
  timeCol?: string;
}

export interface TrainResult {
  runId: string;
  runDir: string;
  summary: RunSummary;
  history: TrainingHistory;
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export async function executeTraining(
  options: TrainOptions,
  trainData: number[][],
  valData: number[][],
  testData: number[][],
  trainTargets: number[],
  valTargets: number[],
  testTargets: number[],
  featureNames: string[],
  onEpoch: (update: EpochUpdate) => void,
  numClasses?: number
): Promise<TrainResult> {
  // Validate model/task compatibility
  validateModelTask(options.model, options.task);

  const modelInfo = getModelInfo(options.model);
  const loss = options.loss ?? getDefaultLoss(options.task);
  const metric = options.metric ?? getDefaultMetric(options.task);

  // Generate run ID and create directory
  const runId = nextRunId();
  const runDir = createRunDir(runId);
  const dataDir = path.join(runDir, 'data');
  ensureDir(dataDir);

  // Save training data to files for the Python backend
  const trainDataPath = path.join(dataDir, 'train_data.json');
  const valDataPath = path.join(dataDir, 'val_data.json');
  const testDataPath = path.join(dataDir, 'test_data.json');
  const trainTargetsPath = path.join(dataDir, 'train_targets.json');
  const valTargetsPath = path.join(dataDir, 'val_targets.json');
  const testTargetsPath = path.join(dataDir, 'test_targets.json');

  fs.writeFileSync(trainDataPath, JSON.stringify(trainData));
  fs.writeFileSync(valDataPath, JSON.stringify(valData));
  fs.writeFileSync(testDataPath, JSON.stringify(testData));
  fs.writeFileSync(trainTargetsPath, JSON.stringify(trainTargets));
  fs.writeFileSync(valTargetsPath, JSON.stringify(valTargets));
  fs.writeFileSync(testTargetsPath, JSON.stringify(testTargets));

  // Determine input and output sizes
  const inputSize = featureNames.length;
  let outputSize = 1;
  if (options.task === 'classification' && numClasses !== undefined) {
    outputSize = numClasses;
  }

  // Build training request
  const trainRequest: TrainRequest = {
    model: options.model,
    task: options.task,
    trainData: trainDataPath,
    valData: valDataPath,
    testData: testDataPath,
    trainTargets: trainTargetsPath,
    valTargets: valTargetsPath,
    testTargets: testTargetsPath,
    inputSize,
    outputSize,
    seqLen: modelInfo.requiresSequence ? (options.seqLen ?? 32) : undefined,
    epochs: options.epochs,
    batchSize: options.batchSize,
    lr: options.lr,
    layers: options.layers,
    hidden: options.hidden,
    dropout: options.dropout,
    optimizer: options.optimizer,
    loss,
    metric,
    device: options.device,
    seed: options.seed,
    earlyStopping: options.earlyStopping,
    patience: options.patience,
    savePath: path.join(runDir, 'model.pt'),
    numClasses: options.task === 'classification' ? numClasses : undefined,
  };

  // Track training history
  const history: TrainingHistory = {
    epochs: [],
    trainLoss: [],
    valLoss: [],
    metrics: {},
    lr: [],
  };

  const wrappedOnEpoch = (update: EpochUpdate) => {
    history.epochs.push(update.epoch);
    history.trainLoss.push(update.train_loss);
    history.valLoss.push(update.val_loss);
    history.lr.push(update.lr);

    for (const [key, value] of Object.entries(update.metrics)) {
      if (!history.metrics[key]) {
        history.metrics[key] = [];
      }
      history.metrics[key]!.push(value);
    }

    onEpoch(update);
  };

  // Save run config
  const runConfig: RunConfig = {
    runId,
    runName: options.runName,
    timestamp: new Date().toISOString(),
    command: buildCommandString(options),
    source: options.source,
    target: options.target,
    features: options.features,
    exclude: options.exclude,
    task: options.task,
    model: options.model,
    hyperparameters: {
      layers: options.layers,
      hidden: options.hidden,
      dropout: options.dropout,
      lr: options.lr,
      optimizer: options.optimizer,
      batchSize: options.batchSize,
      epochs: options.epochs,
      seqLen: options.seqLen ?? 32,
      lookahead: options.lookahead,
      forecastHorizon: 1,
      earlyStopping: options.earlyStopping,
      patience: options.patience,
      seed: options.seed,
      device: options.device,
      normalize: options.normalize,
      standardize: options.standardize,
    },
    valSplit: options.valSplit,
    testSplit: options.testSplit,
    splitMode: options.splitMode,
    timeCol: options.timeCol,
    loss,
    metric,
  };

  saveRunConfig(runDir, runConfig);

  // Execute training
  const result: TrainComplete = await runTraining(trainRequest, wrappedOnEpoch);

  // Save metrics
  const runMetrics: RunMetrics = {
    trainLoss: history.trainLoss[history.trainLoss.length - 1] ?? 0,
    valLoss: history.valLoss[history.valLoss.length - 1] ?? 0,
    bestEpoch: result.best_epoch,
    bestValLoss: result.best_val_loss,
    duration: result.duration,
    taskMetrics: result.final_metrics,
  };
  saveRunMetrics(runDir, runMetrics);

  // Save history
  saveTrainingHistory(runDir, history);

  // Save summary
  const summary: RunSummary = {
    runId,
    runName: options.runName,
    timestamp: runConfig.timestamp,
    model: options.model,
    task: options.task,
    source: options.source,
    target: options.target,
    epochs: history.epochs.length,
    bestEpoch: result.best_epoch,
    trainLoss: runMetrics.trainLoss,
    valLoss: runMetrics.valLoss,
    bestValLoss: result.best_val_loss,
    duration: result.duration,
    taskMetrics: result.final_metrics,
  };
  saveRunSummary(runDir, summary);

  return { runId, runDir, summary, history };
}

function buildCommandString(options: TrainOptions): string {
  let cmd = `neurolab train ${options.source} --target ${options.target} --model ${options.model} --task ${options.task}`;
  if (options.epochs !== 100) cmd += ` --epochs ${options.epochs}`;
  if (options.lr !== 0.001) cmd += ` --lr ${options.lr}`;
  if (options.batchSize !== 32) cmd += ` --batch-size ${options.batchSize}`;
  if (options.layers !== 2) cmd += ` --layers ${options.layers}`;
  if (options.hidden !== 64) cmd += ` --hidden ${options.hidden}`;
  if (options.dropout !== 0.1) cmd += ` --dropout ${options.dropout}`;
  if (options.seqLen) cmd += ` --seq-len ${options.seqLen}`;
  if (options.device !== 'cpu') cmd += ` --device ${options.device}`;
  if (options.seed !== 42) cmd += ` --seed ${options.seed}`;
  if (options.earlyStopping) cmd += ` --early-stopping --patience ${options.patience}`;
  if (options.normalize) cmd += ` --normalize`;
  if (options.standardize) cmd += ` --standardize`;
  if (options.runName) cmd += ` --run-name ${options.runName}`;
  return cmd;
}

export { buildCommandString };
