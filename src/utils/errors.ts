// ─── Error Codes ────────────────────────────────────────────────────────────

export const ErrorCode = {
  // Data errors
  DATA_NOT_FOUND: "DATA_NOT_FOUND",
  DATA_PARSE_FAILED: "DATA_PARSE_FAILED",
  DATA_INVALID_FORMAT: "DATA_INVALID_FORMAT",
  DATA_EMPTY: "DATA_EMPTY",
  DATA_COLUMN_NOT_FOUND: "DATA_COLUMN_NOT_FOUND",

  // Config errors
  CONFIG_INVALID: "CONFIG_INVALID",
  CONFIG_NOT_FOUND: "CONFIG_NOT_FOUND",
  CONFIG_PARSE_FAILED: "CONFIG_PARSE_FAILED",
  CONFIG_MISSING_FIELD: "CONFIG_MISSING_FIELD",

  // Training errors
  TRAINING_FAILED: "TRAINING_FAILED",
  TRAINING_DIVERGED: "TRAINING_DIVERGED",
  TRAINING_STOPPED: "TRAINING_STOPPED",
  TRAINING_OOM: "TRAINING_OOM",

  // Backend errors
  BACKEND_NOT_FOUND: "BACKEND_NOT_FOUND",
  BACKEND_CRASHED: "BACKEND_CRASHED",
  BACKEND_TIMEOUT: "BACKEND_TIMEOUT",
  BACKEND_PYTHON_ERROR: "BACKEND_PYTHON_ERROR",

  // Model errors
  MODEL_INCOMPATIBLE: "MODEL_INCOMPATIBLE",
  MODEL_NOT_FOUND: "MODEL_NOT_FOUND",
  MODEL_LOAD_FAILED: "MODEL_LOAD_FAILED",

  // General
  UNKNOWN: "UNKNOWN",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

// ─── Base Error ─────────────────────────────────────────────────────────────

export class NeuroLabError extends Error {
  public readonly code: ErrorCodeValue;
  public readonly suggestion: string;
  public readonly detail: string | undefined;

  constructor(
    message: string,
    code: ErrorCodeValue = ErrorCode.UNKNOWN,
    detail?: string,
    suggestion: string = "Run with --verbose for more information."
  ) {
    super(message);
    this.name = "NeuroLabError";
    this.code = code;
    this.detail = detail;
    this.suggestion = suggestion;

    // Maintain proper prototype chain for instanceof checks
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ─── Specialized Errors ─────────────────────────────────────────────────────

export class DataError extends NeuroLabError {
  constructor(message: string, detail?: string, suggestion?: string) {
    super(
      message,
      ErrorCode.DATA_PARSE_FAILED,
      detail,
      suggestion ?? "Check that the file exists, is not empty, and is in a supported format (CSV, JSON)."
    );
    this.name = "DataError";
  }
}

export class ConfigError extends NeuroLabError {
  constructor(message: string, detail?: string, suggestion?: string) {
    super(
      message,
      ErrorCode.CONFIG_INVALID,
      detail,
      suggestion ?? "Review your neurolab.config.json or CLI flags."
    );
    this.name = "ConfigError";
  }
}

export class TrainingError extends NeuroLabError {
  constructor(message: string, detail?: string, suggestion?: string) {
    super(
      message,
      ErrorCode.TRAINING_FAILED,
      detail,
      suggestion ?? "Try reducing the learning rate, adjusting batch size, or adding early stopping."
    );
    this.name = "TrainingError";
  }
}

export class BackendError extends NeuroLabError {
  constructor(message: string, detail?: string, suggestion?: string) {
    super(
      message,
      ErrorCode.BACKEND_CRASHED,
      detail,
      suggestion ?? "Ensure Python 3.8+ and PyTorch are installed. Run: neurolab doctor"
    );
    this.name = "BackendError";
  }
}

export class ModelError extends NeuroLabError {
  constructor(message: string, detail?: string, suggestion?: string) {
    super(
      message,
      ErrorCode.MODEL_INCOMPATIBLE,
      detail,
      suggestion ?? "Check model/task compatibility. Use: neurolab models --list"
    );
    this.name = "ModelError";
  }
}

// ─── Error Formatting ───────────────────────────────────────────────────────

/**
 * Produce a clean, structured error message string.
 * UI layer can wrap this with colors/boxes as needed.
 */
export function formatError(error: unknown): string {
  if (error instanceof NeuroLabError) {
    const lines: string[] = [];

    lines.push(`ERROR [${error.code}]: ${error.message}`);

    if (error.detail) {
      lines.push("");
      lines.push(`Details: ${error.detail}`);
    }

    if (error.suggestion) {
      lines.push("");
      lines.push(`Suggestion: ${error.suggestion}`);
    }

    return lines.join("\n");
  }

  if (error instanceof Error) {
    const lines: string[] = [];
    lines.push(`ERROR: ${error.message}`);

    if (error.stack) {
      const stackLines = error.stack.split("\n").slice(1, 4);
      if (stackLines.length > 0) {
        lines.push("");
        lines.push("Stack trace (truncated):");
        for (const line of stackLines) {
          lines.push(`  ${line.trim()}`);
        }
      }
    }

    return lines.join("\n");
  }

  return `ERROR: ${String(error)}`;
}

// ─── Error Helpers ──────────────────────────────────────────────────────────

/**
 * Wrap an unknown caught value into a proper Error instance.
 */
export function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value;
  }
  return new Error(String(value));
}

/**
 * Type guard to check if a value is a NeuroLabError.
 */
export function isNeuroLabError(value: unknown): value is NeuroLabError {
  return value instanceof NeuroLabError;
}
