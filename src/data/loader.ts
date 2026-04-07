/**
 * NeuroLab Data Layer - Unified Data Loader
 *
 * Provides a single entry point for loading tabular data from various sources:
 * CSV files, JSON files, CSV URLs, and (future) database connections.
 */

import { extname } from "node:path";
import { loadCSV, loadCSVFromURL } from "./csv-loader";
import { loadJSON } from "./json-loader";

/** Detected source types. */
type SourceType = "csv-file" | "json-file" | "csv-url" | "json-url" | "database" | "unknown";

/**
 * Determine the source type from the source string.
 */
function detectSourceType(source: string): SourceType {
  const trimmed = source.trim();

  // Database connection strings
  if (
    /^(postgres|postgresql|mysql|sqlite|mssql|mongodb):\/\//i.test(trimmed) ||
    /\.db$/i.test(trimmed) ||
    /\.sqlite3?$/i.test(trimmed)
  ) {
    return "database";
  }

  // URL detection
  if (/^https?:\/\//i.test(trimmed)) {
    const urlPath = new URL(trimmed).pathname.toLowerCase();
    if (urlPath.endsWith(".json")) {
      return "json-url";
    }
    // Default to CSV for URLs (most common for data loading)
    return "csv-url";
  }

  // File extension detection
  const ext = extname(trimmed).toLowerCase();
  switch (ext) {
    case ".csv":
    case ".tsv":
    case ".txt":
      return "csv-file";
    case ".json":
    case ".jsonl":
      return "json-file";
    default:
      return "unknown";
  }
}

/**
 * Load tabular data from any supported source.
 *
 * Automatically detects the source type (CSV file, JSON file, URL, etc.)
 * and routes to the appropriate loader.
 *
 * @param source - File path, URL, or connection string.
 * @param query  - Optional query (reserved for future database support).
 * @returns Normalized tabular data with headers and string rows.
 *
 * @throws If the source type is unsupported or the data cannot be loaded.
 */
export async function loadData(
  source: string,
  query?: string
): Promise<{ headers: string[]; rows: string[][] }> {
  if (!source || source.trim().length === 0) {
    throw new Error("Data source must be a non-empty string");
  }

  const sourceType = detectSourceType(source);

  switch (sourceType) {
    case "csv-file":
      return loadCSV(source);

    case "json-file":
      return loadJSON(source);

    case "csv-url":
      return loadCSVFromURL(source);

    case "json-url": {
      // Fetch JSON from URL, save to temp, load via JSON loader approach
      let response: Response;
      try {
        response = await fetch(source);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`Failed to fetch JSON from URL "${source}": ${message}`);
      }
      if (!response.ok) {
        throw new Error(
          `Failed to fetch JSON from URL "${source}": HTTP ${response.status} ${response.statusText}`
        );
      }
      const content = await response.text();
      // Write to a temp file and load, or parse directly
      const { writeFile, unlink } = await import("node:fs/promises");
      const { tmpdir } = await import("node:os");
      const { join } = await import("node:path");
      const tmpPath = join(tmpdir(), `neurolab-json-${Date.now()}.json`);
      try {
        await writeFile(tmpPath, content, "utf-8");
        return await loadJSON(tmpPath);
      } finally {
        await unlink(tmpPath).catch(() => {
          // Ignore cleanup errors
        });
      }
    }

    case "database":
      throw new Error(
        `Database sources are not yet supported. ` +
          `Detected connection string: "${source.slice(0, 40)}..."` +
          (query ? ` with query: "${query.slice(0, 60)}..."` : "") +
          `. Export your data to CSV or JSON first.`
      );

    case "unknown":
      throw new Error(
        `Unable to detect data format for source "${source}". ` +
          `Supported formats: .csv, .tsv, .txt, .json, .jsonl, and HTTP(S) URLs.`
      );

    default: {
      const _exhaustive: never = sourceType;
      throw new Error(`Unhandled source type: ${String(_exhaustive)}`);
    }
  }
}
