import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { DataError, ConfigError } from "./errors";

const CONFIG_FILENAME = "neurolab.config.json";

// ─── Directory Operations ───────────────────────────────────────────────────

/**
 * Ensure a directory exists, creating it and any parents if needed.
 * Equivalent to `mkdir -p`.
 */
export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * Find the project root directory.
 * Walks up from cwd looking for neurolab.config.json.
 * Falls back to cwd if no config file is found.
 */
export function projectRoot(startDir?: string): string {
  let dir = path.resolve(startDir ?? process.cwd());
  const root = path.parse(dir).root;

  while (true) {
    const candidate = path.join(dir, CONFIG_FILENAME);
    if (fs.existsSync(candidate)) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir || dir === root) {
      // No config found; fall back to cwd
      return process.cwd();
    }
    dir = parent;
  }
}

/**
 * Get the runs directory path, resolved relative to the project root.
 */
export function runsDir(runsRelPath: string = ".neurolab/runs"): string {
  return path.resolve(projectRoot(), runsRelPath);
}

// ─── Run ID Generation ──────────────────────────────────────────────────────

/**
 * Generate the next sequential run ID (run_001, run_002, etc.)
 * by scanning the existing runs directory.
 */
export function nextRunId(runsDirPath: string): string {
  ensureDir(runsDirPath);

  let maxId = 0;

  try {
    const entries = fs.readdirSync(runsDirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const match = /^run_(\d{3,})$/.exec(entry.name);
        const captured = match?.[1];
        if (captured) {
          const num = parseInt(captured, 10);
          if (num > maxId) {
            maxId = num;
          }
        }
      }
    }
  } catch {
    // Directory read failed; start from 1
  }

  const nextNum = maxId + 1;
  const padded = String(nextNum).padStart(3, "0");
  return `run_${padded}`;
}

// ─── JSON Operations ────────────────────────────────────────────────────────

/**
 * Write data as formatted JSON to a file.
 * Creates parent directories if they don't exist.
 */
export function writeJSON(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  ensureDir(dir);

  try {
    const content = JSON.stringify(data, null, 2) + "\n";
    fs.writeFileSync(filePath, content, "utf-8");
  } catch (err) {
    throw new DataError(
      `Failed to write JSON to ${filePath}`,
      err instanceof Error ? err.message : String(err),
      "Check that the path is writable and the disk has space."
    );
  }
}

/**
 * Read and parse a JSON file.
 * Returns the parsed data typed as T (caller is responsible for validation).
 */
export function readJSON<T = unknown>(filePath: string): T {
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf-8");
  } catch (err) {
    throw new DataError(
      `Failed to read file: ${filePath}`,
      err instanceof Error ? err.message : String(err),
      "Check that the file exists and is readable."
    );
  }

  try {
    return JSON.parse(content) as T;
  } catch (err) {
    throw new ConfigError(
      `Failed to parse JSON: ${filePath}`,
      err instanceof Error ? err.message : String(err),
      "Check that the file contains valid JSON."
    );
  }
}

// ─── File Checks ────────────────────────────────────────────────────────────

/**
 * Check if a file or directory exists.
 */
export function fileExists(filePath: string): boolean {
  try {
    fs.accessSync(filePath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

// ─── Temp Directory ─────────────────────────────────────────────────────────

/**
 * Create a temporary directory with a neurolab prefix.
 * Returns the absolute path to the created directory.
 */
export function tempDir(prefix: string = "neurolab-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ─── Path Helpers ───────────────────────────────────────────────────────────

/**
 * Resolve a path relative to the project root.
 */
export function resolveProjectPath(...segments: string[]): string {
  return path.resolve(projectRoot(), ...segments);
}

/**
 * Get a safe filename from a string (remove/replace special characters).
 */
export function safeFilename(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9_\-. ]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .toLowerCase();
}
