import * as fs from 'fs';
import * as path from 'path';
import {
  RunConfig,
  RunMetrics,
  RunSummary,
  RunArtifacts,
  TrainingHistory,
  ComparisonEntry,
} from '../core/types';

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getRunsBaseDir(): string {
  const configPath = path.join(process.cwd(), 'neurolab.config.json');
  if (fs.existsSync(configPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (config.runsDir) {
        return path.resolve(process.cwd(), config.runsDir);
      }
    } catch {
      // Use default
    }
  }
  return path.join(process.cwd(), '.neurolab', 'runs');
}

export function nextRunId(): string {
  const baseDir = getRunsBaseDir();
  ensureDir(baseDir);

  const existing = fs.existsSync(baseDir)
    ? fs.readdirSync(baseDir).filter(d => d.startsWith('run_'))
    : [];

  const numbers = existing
    .map(d => parseInt(d.replace('run_', ''), 10))
    .filter(n => !isNaN(n));

  const next = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
  return `run_${String(next).padStart(3, '0')}`;
}

export function createRunDir(runId: string): string {
  const runDir = path.join(getRunsBaseDir(), runId);
  ensureDir(runDir);
  ensureDir(path.join(runDir, 'plots'));
  return runDir;
}

export function getRunDir(runId: string): string {
  const runDir = path.join(getRunsBaseDir(), runId);
  if (!fs.existsSync(runDir)) {
    throw new Error(`Run "${runId}" not found. Use "neurolab runs" to list available runs.`);
  }
  return runDir;
}

export function saveRunConfig(runDir: string, config: RunConfig): void {
  fs.writeFileSync(
    path.join(runDir, 'config.json'),
    JSON.stringify(config, null, 2)
  );
}

export function saveRunMetrics(runDir: string, metrics: RunMetrics): void {
  fs.writeFileSync(
    path.join(runDir, 'metrics.json'),
    JSON.stringify(metrics, null, 2)
  );
}

export function saveRunSummary(runDir: string, summary: RunSummary): void {
  fs.writeFileSync(
    path.join(runDir, 'summary.json'),
    JSON.stringify(summary, null, 2)
  );
}

export function saveTrainingHistory(runDir: string, history: TrainingHistory): void {
  fs.writeFileSync(
    path.join(runDir, 'history.json'),
    JSON.stringify(history, null, 2)
  );
}

export function loadRunConfig(runId: string): RunConfig {
  const runDir = getRunDir(runId);
  const configPath = path.join(runDir, 'config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error(`Config not found for run "${runId}".`);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
}

export function loadRunMetrics(runId: string): RunMetrics {
  const runDir = getRunDir(runId);
  const metricsPath = path.join(runDir, 'metrics.json');
  if (!fs.existsSync(metricsPath)) {
    throw new Error(`Metrics not found for run "${runId}".`);
  }
  return JSON.parse(fs.readFileSync(metricsPath, 'utf-8'));
}

export function loadRunSummary(runId: string): RunSummary {
  const runDir = getRunDir(runId);
  const summaryPath = path.join(runDir, 'summary.json');
  if (!fs.existsSync(summaryPath)) {
    throw new Error(`Summary not found for run "${runId}".`);
  }
  return JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
}

export function loadTrainingHistory(runId: string): TrainingHistory {
  const runDir = getRunDir(runId);
  const historyPath = path.join(runDir, 'history.json');
  if (!fs.existsSync(historyPath)) {
    throw new Error(`Training history not found for run "${runId}".`);
  }
  return JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
}

export function getRunArtifacts(runId: string): RunArtifacts {
  const runDir = getRunDir(runId);
  return {
    configPath: path.join(runDir, 'config.json'),
    metricsPath: path.join(runDir, 'metrics.json'),
    historyPath: path.join(runDir, 'history.json'),
    modelPath: path.join(runDir, 'model.pt'),
    summaryPath: path.join(runDir, 'summary.json'),
    plotsDir: path.join(runDir, 'plots'),
  };
}

export function listRuns(options?: { recent?: number }): RunSummary[] {
  const baseDir = getRunsBaseDir();
  if (!fs.existsSync(baseDir)) {
    return [];
  }

  const dirs = fs.readdirSync(baseDir)
    .filter(d => d.startsWith('run_'))
    .filter(d => fs.statSync(path.join(baseDir, d)).isDirectory())
    .sort();

  let summaries: RunSummary[] = [];

  for (const dir of dirs) {
    const summaryPath = path.join(baseDir, dir, 'summary.json');
    if (fs.existsSync(summaryPath)) {
      try {
        const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
        summaries.push(summary);
      } catch {
        // Skip corrupted run
      }
    }
  }

  // Sort by timestamp descending
  summaries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  if (options?.recent) {
    summaries = summaries.slice(0, options.recent);
  }

  return summaries;
}

export function loadComparison(runIds: string[]): ComparisonEntry[] {
  const entries: ComparisonEntry[] = [];

  for (const runId of runIds) {
    const config = loadRunConfig(runId);
    const metrics = loadRunMetrics(runId);
    const summary = loadRunSummary(runId);

    entries.push({
      runId,
      model: config.model,
      task: config.task,
      epochs: config.hyperparameters.epochs,
      bestEpoch: metrics.bestEpoch,
      trainLoss: metrics.trainLoss,
      valLoss: metrics.valLoss,
      duration: metrics.duration,
      parameterCount: summary.parameterCount,
      hyperparameters: config.hyperparameters,
      taskMetrics: metrics.taskMetrics,
    });
  }

  return entries;
}

export function deleteRun(runId: string): void {
  const runDir = getRunDir(runId);
  fs.rmSync(runDir, { recursive: true, force: true });
}

export function runExists(runId: string): boolean {
  const baseDir = getRunsBaseDir();
  return fs.existsSync(path.join(baseDir, runId));
}
