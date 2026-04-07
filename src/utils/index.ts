// ─── Utils Module ───────────────────────────────────────────────────────────
// Re-exports all utility functions, error classes, logger, and helpers.

export {
  NeuroLabError,
  DataError,
  ConfigError,
  TrainingError,
  BackendError,
  ModelError,
  ErrorCode,
  type ErrorCodeValue,
  formatError,
  toError,
  isNeuroLabError,
} from "./errors";

export {
  createLogger,
  getDefaultLogger,
  setDefaultLogger,
  type Logger,
  type LoggerOptions,
  type LogLevel,
} from "./logger";

export {
  ensureDir,
  projectRoot,
  runsDir,
  nextRunId,
  writeJSON,
  readJSON,
  fileExists,
  tempDir,
  resolveProjectPath,
  safeFilename,
} from "./filesystem";

export {
  validateSource,
  validateTarget,
  validateModelForTask,
  validateSplitSizes,
  validateSeqLen,
  type SourceValidationResult,
} from "./validation";
