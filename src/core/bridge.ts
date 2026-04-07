import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export interface TrainRequest {
  model: string;
  task: string;
  trainData: string;
  valData: string;
  testData: string;
  trainTargets: string;
  valTargets: string;
  testTargets: string;
  inputSize: number;
  outputSize: number;
  seqLen?: number;
  epochs: number;
  batchSize: number;
  lr: number;
  layers: number;
  hidden: number;
  dropout: number;
  optimizer: string;
  loss?: string;
  metric?: string;
  device: string;
  seed: number;
  earlyStopping: boolean;
  patience: number;
  savePath: string;
  numClasses?: number;
}

export interface EpochUpdate {
  type: 'epoch';
  epoch: number;
  train_loss: number;
  val_loss: number;
  metrics: Record<string, number>;
  lr: number;
}

export interface TrainComplete {
  type: 'complete';
  best_epoch: number;
  best_val_loss: number;
  final_metrics: Record<string, number>;
  duration: number;
  model_path: string;
}

export interface TrainError {
  type: 'error';
  message: string;
}

export type TrainMessage = EpochUpdate | TrainComplete | TrainError;

export interface EvalRequest {
  modelPath: string;
  model: string;
  task: string;
  data: string;
  targets: string;
  inputSize: number;
  outputSize: number;
  seqLen?: number;
  layers: number;
  hidden: number;
  device: string;
  numClasses?: number;
}

export interface EvalResult {
  type: 'result';
  metrics: Record<string, number>;
}

export interface PredictRequest {
  modelPath: string;
  model: string;
  task: string;
  data: string;
  inputSize: number;
  outputSize: number;
  seqLen?: number;
  layers: number;
  hidden: number;
  device: string;
  numClasses?: number;
}

export interface PredictResult {
  type: 'result';
  predictions: number[];
}

function getPythonCommand(): string {
  const candidates = ['python3', 'python'];
  for (const cmd of candidates) {
    try {
      const { execSync } = require('child_process');
      execSync(`${cmd} --version`, { stdio: 'pipe' });
      return cmd;
    } catch {
      continue;
    }
  }
  throw new Error(
    'Python not found. Please install Python 3.8+ and ensure it is on your PATH.\n' +
    'Run "neurolab doctor" to check your environment.'
  );
}

function getBackendPath(): string {
  // Check multiple locations
  const candidates = [
    path.join(__dirname, '..', '..', 'python_backend'),
    path.join(__dirname, '..', '..', '..', 'python_backend'),
    path.join(process.cwd(), 'python_backend'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    'Python backend not found. Expected at python_backend/ directory.\n' +
    'Run "neurolab doctor" to diagnose.'
  );
}

export function spawnPythonProcess(
  script: string,
  input: Record<string, unknown>,
  onMessage: (msg: TrainMessage) => void,
  onError: (err: Error) => void,
  onExit: (code: number | null) => void
): ChildProcess {
  const pythonCmd = getPythonCommand();
  const backendPath = getBackendPath();
  const scriptPath = path.join(backendPath, script);

  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Backend script not found: ${scriptPath}`);
  }

  const proc = spawn(pythonCmd, [scriptPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      PYTHONDONTWRITEBYTECODE: '1',
    },
  });

  let stderrBuffer = '';

  proc.stdout!.on('data', (data: Buffer) => {
    const lines = data.toString().split('\n').filter(l => l.trim());
    for (const line of lines) {
      try {
        const msg = JSON.parse(line) as TrainMessage;
        onMessage(msg);
      } catch {
        // Non-JSON output, ignore (might be warnings)
      }
    }
  });

  proc.stderr!.on('data', (data: Buffer) => {
    stderrBuffer += data.toString();
  });

  proc.on('error', (err: Error) => {
    onError(new Error(`Failed to start Python process: ${err.message}`));
  });

  proc.on('close', (code: number | null) => {
    if (code !== 0 && code !== null) {
      const errorMsg = stderrBuffer.trim() || `Python process exited with code ${code}`;
      onError(new Error(errorMsg));
    }
    onExit(code);
  });

  // Send input config
  proc.stdin!.write(JSON.stringify(input));
  proc.stdin!.end();

  return proc;
}

export function runTraining(
  config: TrainRequest,
  onEpoch: (update: EpochUpdate) => void
): Promise<TrainComplete> {
  return new Promise((resolve, reject) => {
    spawnPythonProcess(
      'train.py',
      config as unknown as Record<string, unknown>,
      (msg) => {
        switch (msg.type) {
          case 'epoch':
            onEpoch(msg);
            break;
          case 'complete':
            resolve(msg);
            break;
          case 'error':
            reject(new Error(msg.message));
            break;
        }
      },
      (err) => reject(err),
      (code) => {
        if (code !== 0) {
          reject(new Error(`Training process exited with code ${code}`));
        }
      }
    );
  });
}

export function runEvaluation(config: EvalRequest): Promise<EvalResult> {
  return new Promise((resolve, reject) => {
    spawnPythonProcess(
      'evaluate.py',
      config as unknown as Record<string, unknown>,
      (msg) => {
        const result = msg as unknown as EvalResult;
        if (result.type === 'result') {
          resolve(result);
        } else if (msg.type === 'error') {
          reject(new Error(msg.message));
        }
      },
      (err) => reject(err),
      (code) => {
        if (code !== 0) {
          reject(new Error(`Evaluation process exited with code ${code}`));
        }
      }
    );
  });
}

export function runPrediction(config: PredictRequest): Promise<PredictResult> {
  return new Promise((resolve, reject) => {
    spawnPythonProcess(
      'predict.py',
      config as unknown as Record<string, unknown>,
      (msg) => {
        const result = msg as unknown as PredictResult;
        if (result.type === 'result') {
          resolve(result);
        } else if (msg.type === 'error') {
          reject(new Error(msg.message));
        }
      },
      (err) => reject(err),
      (code) => {
        if (code !== 0) {
          reject(new Error(`Prediction process exited with code ${code}`));
        }
      }
    );
  });
}

export async function checkPythonEnvironment(): Promise<{
  pythonAvailable: boolean;
  pythonVersion: string | null;
  pytorchAvailable: boolean;
  pytorchVersion: string | null;
  cudaAvailable: boolean;
  mpsAvailable: boolean;
  backendFound: boolean;
}> {
  const result = {
    pythonAvailable: false,
    pythonVersion: null as string | null,
    pytorchAvailable: false,
    pytorchVersion: null as string | null,
    cudaAvailable: false,
    mpsAvailable: false,
    backendFound: false,
  };

  try {
    const pythonCmd = getPythonCommand();
    result.pythonAvailable = true;

    const { execSync } = require('child_process');

    // Get Python version
    const versionOutput = execSync(`${pythonCmd} --version`, { encoding: 'utf-8' });
    result.pythonVersion = versionOutput.trim().replace('Python ', '');

    // Check PyTorch
    try {
      const torchCheck = execSync(
        `${pythonCmd} -c "import torch; print(torch.__version__); print(torch.cuda.is_available()); print(hasattr(torch.backends, 'mps') and torch.backends.mps.is_available())"`,
        { encoding: 'utf-8', timeout: 15000 }
      );
      const lines = torchCheck.trim().split('\n');
      result.pytorchAvailable = true;
      result.pytorchVersion = lines[0] ?? null;
      result.cudaAvailable = lines[1] === 'True';
      result.mpsAvailable = lines[2] === 'True';
    } catch {
      result.pytorchAvailable = false;
    }

    // Check backend
    try {
      getBackendPath();
      result.backendFound = true;
    } catch {
      result.backendFound = false;
    }
  } catch {
    result.pythonAvailable = false;
  }

  return result;
}
