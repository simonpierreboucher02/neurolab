import { ModelInfo, ModelType, TaskType } from './types';

const MODEL_REGISTRY: Record<ModelType, ModelInfo> = {
  mlp: {
    name: 'mlp',
    displayName: 'MLP (Multilayer Perceptron)',
    description: 'Feedforward neural network. Best for tabular data with independent features. Fast to train, good baseline for regression and classification.',
    supportedTasks: ['regression', 'classification'],
    requiresSequence: false,
    defaultConfig: {
      layers: 3,
      hidden: 128,
      dropout: 0.2,
      lr: 0.001,
      epochs: 100,
      batchSize: 32,
    },
  },
  lstm: {
    name: 'lstm',
    displayName: 'LSTM (Long Short-Term Memory)',
    description: 'Recurrent network with gating. Excellent for sequential and time series data. Captures long-range dependencies effectively.',
    supportedTasks: ['regression', 'classification', 'timeseries_forecasting'],
    requiresSequence: true,
    defaultConfig: {
      layers: 2,
      hidden: 64,
      dropout: 0.1,
      lr: 0.001,
      epochs: 100,
      batchSize: 32,
      seqLen: 32,
    },
  },
  transformer: {
    name: 'transformer',
    displayName: 'Transformer',
    description: 'Self-attention-based architecture. State-of-the-art for sequence modeling. Best for time series forecasting with complex patterns.',
    supportedTasks: ['regression', 'classification', 'timeseries_forecasting'],
    requiresSequence: true,
    defaultConfig: {
      layers: 4,
      hidden: 64,
      dropout: 0.1,
      lr: 0.0001,
      epochs: 100,
      batchSize: 32,
      seqLen: 64,
    },
  },
  rnn: {
    name: 'rnn',
    displayName: 'RNN (Recurrent Neural Network)',
    description: 'Simple recurrent network. Good for short sequences. Faster to train than LSTM but may struggle with long-range dependencies.',
    supportedTasks: ['regression', 'classification', 'timeseries_forecasting'],
    requiresSequence: true,
    defaultConfig: {
      layers: 2,
      hidden: 64,
      dropout: 0.1,
      lr: 0.001,
      epochs: 100,
      batchSize: 32,
      seqLen: 32,
    },
  },
  gru: {
    name: 'gru',
    displayName: 'GRU (Gated Recurrent Unit)',
    description: 'Simplified gated recurrent network. Similar to LSTM with fewer parameters. Good balance of performance and efficiency.',
    supportedTasks: ['regression', 'classification', 'timeseries_forecasting'],
    requiresSequence: true,
    defaultConfig: {
      layers: 2,
      hidden: 64,
      dropout: 0.1,
      lr: 0.001,
      epochs: 100,
      batchSize: 32,
      seqLen: 32,
    },
  },
  cnn: {
    name: 'cnn',
    displayName: 'CNN (1D Convolutional Network)',
    description: '1D convolutional network for sequence pattern detection. Fast and effective for extracting local patterns in time series.',
    supportedTasks: ['regression', 'classification', 'timeseries_forecasting'],
    requiresSequence: true,
    defaultConfig: {
      layers: 3,
      hidden: 64,
      dropout: 0.2,
      lr: 0.001,
      epochs: 100,
      batchSize: 32,
      seqLen: 32,
    },
  },
};

export function getModelInfo(model: ModelType): ModelInfo {
  const info = MODEL_REGISTRY[model];
  if (!info) {
    const supported = Object.keys(MODEL_REGISTRY).join(', ');
    throw new Error(`Unknown model "${model}". Supported models: ${supported}`);
  }
  return info;
}

export function listModels(): ModelInfo[] {
  return Object.values(MODEL_REGISTRY);
}

export function isModelSupported(model: string): model is ModelType {
  return model in MODEL_REGISTRY;
}

export function getModelsForTask(task: TaskType): ModelInfo[] {
  return Object.values(MODEL_REGISTRY).filter(m => m.supportedTasks.includes(task));
}

export function validateModelTask(model: ModelType, task: TaskType): void {
  const info = getModelInfo(model);
  if (!info.supportedTasks.includes(task)) {
    throw new Error(
      `Model "${model}" does not support task "${task}".\n` +
      `Supported tasks for ${model}: ${info.supportedTasks.join(', ')}.\n` +
      `Models that support ${task}: ${getModelsForTask(task).map(m => m.name).join(', ')}.`
    );
  }
}

export function getDefaultMetric(task: TaskType): string {
  switch (task) {
    case 'regression':
      return 'rmse';
    case 'classification':
      return 'accuracy';
    case 'timeseries_forecasting':
      return 'rmse';
  }
}

export function getDefaultLoss(task: TaskType): string {
  switch (task) {
    case 'regression':
      return 'mse';
    case 'classification':
      return 'cross_entropy';
    case 'timeseries_forecasting':
      return 'mse';
  }
}

export { MODEL_REGISTRY };
