/**
 * NeuroLab Data Layer - JSON Loader
 *
 * Loads JSON arrays of objects and converts them into tabular (headers + rows) format.
 * Supports one-level flattening of nested objects.
 */

import { readFile } from "node:fs/promises";

/** Result of a JSON parse operation in tabular form. */
export interface JSONResult {
  headers: string[];
  rows: string[][];
}

/**
 * Flatten a single object one level deep.
 *
 * Nested objects have their keys joined with a dot separator.
 * Arrays and deeper nesting are converted to JSON strings.
 *
 * @example
 * flattenOneLevel({ a: 1, b: { x: 2, y: 3 }, c: [4, 5] })
 * // => { a: "1", "b.x": "2", "b.y": "3", c: "[4,5]" }
 */
function flattenOneLevel(obj: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) {
      result[key] = "";
    } else if (
      typeof value === "object" &&
      !Array.isArray(value) &&
      value !== null
    ) {
      // Flatten one level of nested objects
      const nested = value as Record<string, unknown>;
      for (const [nestedKey, nestedValue] of Object.entries(nested)) {
        const flatKey = `${key}.${nestedKey}`;
        if (nestedValue === null || nestedValue === undefined) {
          result[flatKey] = "";
        } else if (typeof nestedValue === "object") {
          result[flatKey] = JSON.stringify(nestedValue);
        } else {
          result[flatKey] = String(nestedValue);
        }
      }
    } else if (Array.isArray(value)) {
      result[key] = JSON.stringify(value);
    } else {
      result[key] = String(value);
    }
  }

  return result;
}

/**
 * Convert an array of objects into tabular format.
 *
 * Collects all unique keys across all records as headers, then builds
 * row arrays with empty strings for missing keys.
 */
function objectsToTable(objects: Record<string, unknown>[]): JSONResult {
  // Flatten all objects and collect the full header set in insertion order
  const flattened = objects.map(flattenOneLevel);

  const headerSet = new Set<string>();
  for (const obj of flattened) {
    for (const key of Object.keys(obj)) {
      headerSet.add(key);
    }
  }

  const headers = Array.from(headerSet);

  if (headers.length === 0) {
    throw new Error("JSON data produced no columns after flattening");
  }

  const rows: string[][] = flattened.map((obj) =>
    headers.map((h) => {
      const val = obj[h];
      return val !== undefined ? val : "";
    })
  );

  return { headers, rows };
}

/**
 * Load a JSON file containing an array of objects and convert to tabular format.
 *
 * The file must contain either:
 * - A top-level JSON array of objects, OR
 * - A top-level object with a single array-valued property (auto-detected).
 *
 * @param source - Absolute or relative path to the JSON file.
 * @throws If the file cannot be read, is not valid JSON, or is not a supported structure.
 */
export async function loadJSON(source: string): Promise<JSONResult> {
  let content: string;
  try {
    content = await readFile(source, "utf-8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to read JSON file "${source}": ${message}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse JSON from "${source}": ${message}`);
  }

  let records: Record<string, unknown>[];

  if (Array.isArray(parsed)) {
    // Top-level array
    if (parsed.length === 0) {
      throw new Error(`JSON file "${source}" contains an empty array`);
    }
    records = parsed as Record<string, unknown>[];
  } else if (typeof parsed === "object" && parsed !== null) {
    // Top-level object: look for a single array property or the first array property
    const obj = parsed as Record<string, unknown>;
    const arrayKeys = Object.keys(obj).filter((k) => Array.isArray(obj[k]));

    if (arrayKeys.length === 0) {
      throw new Error(
        `JSON file "${source}" is an object with no array properties. ` +
          "Expected a top-level array or an object containing an array of records."
      );
    }

    // Prefer "data", "records", "results", "items" if present, otherwise take the first array
    const preferredKeys = ["data", "records", "results", "items", "rows"];
    const selectedKey =
      arrayKeys.find((k) => preferredKeys.includes(k.toLowerCase())) ??
      arrayKeys[0];

    if (!selectedKey) {
      throw new Error(
        `JSON file "${source}" has no usable array property`
      );
    }

    const arr = obj[selectedKey] as unknown[];
    if (arr.length === 0) {
      throw new Error(
        `JSON file "${source}" property "${selectedKey}" is an empty array`
      );
    }
    records = arr as Record<string, unknown>[];
  } else {
    throw new Error(
      `JSON file "${source}" contains a ${typeof parsed} at the top level. ` +
        "Expected an array of objects or an object containing one."
    );
  }

  // Validate that records are objects
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (typeof rec !== "object" || rec === null || Array.isArray(rec)) {
      throw new Error(
        `JSON record at index ${i} is not an object (found ${Array.isArray(rec) ? "array" : typeof rec})`
      );
    }
  }

  return objectsToTable(records);
}
