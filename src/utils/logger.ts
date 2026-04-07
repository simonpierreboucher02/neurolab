import pino from "pino";
import * as fs from "fs";
import * as path from "path";

// ─── Types ──────────────────────────────────────────────────────────────────

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export interface LoggerOptions {
  /** Minimum log level. Defaults to "info". */
  level?: LogLevel;
  /** Directory for log files. Defaults to ".neurolab/logs". */
  logDir?: string;
  /** Whether to write to a log file. Defaults to true. */
  fileLogging?: boolean;
  /** Base name for the log file. Defaults to "neurolab". */
  name?: string;
}

/**
 * Simple interface for structured logging that does not pollute stdout.
 * All output goes to file. The UI layer owns stdout.
 */
export interface Logger {
  debug(msg: string, data?: Record<string, unknown>): void;
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
  error(msg: string, data?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
  flush(): void;
}

// ─── Logger Creation ────────────────────────────────────────────────────────

/**
 * Create a structured logger that writes to a file only.
 * Stdout remains clean for the TUI/CLI output.
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const {
    level = "info",
    logDir = path.join(process.cwd(), ".neurolab", "logs"),
    fileLogging = true,
    name = "neurolab",
  } = options;

  // If file logging is disabled, use a silent pino that discards everything
  if (!fileLogging) {
    return wrapPino(pino({ level: "silent" }));
  }

  // Ensure log directory exists
  fs.mkdirSync(logDir, { recursive: true });

  const logFilePath = path.join(logDir, `${name}.log`);

  const dest = pino.destination({
    dest: logFilePath,
    sync: false,
    mkdir: true,
  });

  const pinoLogger = pino(
    {
      level,
      name,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: {
        level(label: string) {
          return { level: label };
        },
      },
    },
    dest
  );

  return wrapPino(pinoLogger);
}

// ─── Pino Wrapper ───────────────────────────────────────────────────────────

function wrapPino(pinoInstance: pino.Logger): Logger {
  return {
    debug(msg: string, data?: Record<string, unknown>) {
      if (data) {
        pinoInstance.debug(data, msg);
      } else {
        pinoInstance.debug(msg);
      }
    },
    info(msg: string, data?: Record<string, unknown>) {
      if (data) {
        pinoInstance.info(data, msg);
      } else {
        pinoInstance.info(msg);
      }
    },
    warn(msg: string, data?: Record<string, unknown>) {
      if (data) {
        pinoInstance.warn(data, msg);
      } else {
        pinoInstance.warn(msg);
      }
    },
    error(msg: string, data?: Record<string, unknown>) {
      if (data) {
        pinoInstance.error(data, msg);
      } else {
        pinoInstance.error(msg);
      }
    },
    child(bindings: Record<string, unknown>): Logger {
      return wrapPino(pinoInstance.child(bindings));
    },
    flush() {
      pinoInstance.flush();
    },
  };
}

// ─── Default Logger ─────────────────────────────────────────────────────────

let _defaultLogger: Logger | undefined;

/**
 * Get or create the default application logger.
 * Uses default settings (info level, file logging to .neurolab/logs/).
 */
export function getDefaultLogger(): Logger {
  if (!_defaultLogger) {
    _defaultLogger = createLogger();
  }
  return _defaultLogger;
}

/**
 * Replace the default logger (useful for testing or custom setups).
 */
export function setDefaultLogger(logger: Logger): void {
  _defaultLogger = logger;
}
