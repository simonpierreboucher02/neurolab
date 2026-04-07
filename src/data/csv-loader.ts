/**
 * NeuroLab Data Layer - CSV Loader
 *
 * Handles loading and parsing CSV data from files, URLs, and raw strings.
 * Supports BOM stripping, delimiter detection, quoted fields, and empty row filtering.
 */

import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";

/** Result of a CSV parse operation. */
export interface CSVResult {
  headers: string[];
  rows: string[][];
}

/** Supported delimiters for auto-detection. */
const DELIMITER_CANDIDATES = [",", ";", "\t", "|"] as const;

/**
 * Strip the UTF-8 BOM (byte order mark) if present.
 */
function stripBOM(content: string): string {
  if (content.charCodeAt(0) === 0xfeff) {
    return content.slice(1);
  }
  return content;
}

/**
 * Detect the most likely delimiter by counting occurrences in the first few lines.
 * Falls back to comma if no clear winner is found.
 */
function detectDelimiter(content: string): string {
  const sampleLines = content.split(/\r?\n/).slice(0, 20);
  const sample = sampleLines.join("\n");

  let bestDelimiter = ",";
  let bestScore = -1;

  for (const delimiter of DELIMITER_CANDIDATES) {
    // Count consistent occurrences across non-empty lines
    const nonEmptyLines = sampleLines.filter((l) => l.trim().length > 0);
    if (nonEmptyLines.length === 0) continue;

    const counts = nonEmptyLines.map((line) => {
      let count = 0;
      let inQuotes = false;
      for (const ch of line) {
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === delimiter && !inQuotes) {
          count++;
        }
      }
      return count;
    });

    // A good delimiter should appear consistently (same count per line) and at least once
    const firstCount = counts[0];
    if (firstCount === undefined || firstCount === 0) continue;

    const consistent = counts.every((c) => c === firstCount);
    const score = consistent ? firstCount * nonEmptyLines.length : 0;

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delimiter;
    }
  }

  // If no delimiter was detected with consistency, fall back to comma
  if (bestScore <= 0) {
    // Check if sample even contains any candidate
    for (const delimiter of DELIMITER_CANDIDATES) {
      if (sample.includes(delimiter)) {
        return delimiter;
      }
    }
    return ",";
  }

  return bestDelimiter;
}

/**
 * Parse a raw CSV string into headers and rows.
 *
 * Handles BOM, auto-detects delimiter, strips empty rows,
 * and normalizes all values to strings.
 */
export function parseCSVContent(content: string): CSVResult {
  const cleaned = stripBOM(content);

  if (cleaned.trim().length === 0) {
    throw new Error("CSV content is empty");
  }

  const delimiter = detectDelimiter(cleaned);

  const records: string[][] = parse(cleaned, {
    delimiter,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
    relax_quotes: true,
  });

  if (records.length === 0) {
    throw new Error("CSV content produced no records after parsing");
  }

  const headerRow = records[0];
  if (!headerRow || headerRow.length === 0) {
    throw new Error("CSV header row is empty");
  }

  const headers = headerRow.map((h, i) => (h.trim() === "" ? `column_${i}` : h.trim()));
  const expectedCols = headers.length;

  // Filter data rows: skip empty rows, pad short rows, truncate long rows
  const rows: string[][] = [];
  for (let i = 1; i < records.length; i++) {
    const row = records[i];
    if (!row) continue;

    // Skip rows that are entirely empty
    if (row.every((cell) => cell.trim() === "")) continue;

    // Normalize row length to match header count
    const normalized: string[] = [];
    for (let j = 0; j < expectedCols; j++) {
      const val = row[j];
      normalized.push(val !== undefined ? val : "");
    }
    rows.push(normalized);
  }

  return { headers, rows };
}

/**
 * Load and parse a CSV file from disk.
 *
 * @param source - Absolute or relative path to the CSV file.
 * @throws If the file cannot be read or parsed.
 */
export async function loadCSV(source: string): Promise<CSVResult> {
  let content: string;
  try {
    content = await readFile(source, "utf-8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to read CSV file "${source}": ${message}`);
  }

  return parseCSVContent(content);
}

/**
 * Load and parse a CSV file from a URL using native fetch.
 *
 * @param url - HTTP or HTTPS URL pointing to CSV data.
 * @throws If the fetch fails or the response is not OK.
 */
export async function loadCSVFromURL(url: string): Promise<CSVResult> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to fetch CSV from URL "${url}": ${message}`);
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch CSV from URL "${url}": HTTP ${response.status} ${response.statusText}`
    );
  }

  const content = await response.text();
  return parseCSVContent(content);
}
