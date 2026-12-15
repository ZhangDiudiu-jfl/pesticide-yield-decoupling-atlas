#!/usr/bin/env node
/** Generic validation helper for country-year pesticide-intensity and crop-yield panels. */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REQUIRED_COLUMNS = [
  "m49_code",
  "country",
  "year",
  "pesticide_kg_ha",
  "cereal_yield_kg_ha",
  "pesticide_tonnes",
];

/** Minimal RFC-4180-compatible CSV parser. */
export function parseCsv(text) {
  const input = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  if (rows.length === 0) return { header: [], rows: [] };
  const header = rows[0];
  const objects = rows.slice(1).map((values) => {
    if (values.length !== header.length) {
      throw new Error(`Malformed CSV row: expected ${header.length} cells, got ${values.length}.`);
    }
    return Object.fromEntries(header.map((name, index) => [name, values[index]]));
  });
  return { header, rows: objects };
}

export function validatePanel(csvText, { sourceName = "panel" } = {}) {
  const { header, rows } = parseCsv(csvText);
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
  if (missingColumns.length > 0) throw new Error(`Missing required columns: ${missingColumns.join(", ")}`);

  const keyCounts = new Map();
  for (const row of rows) {
    const key = `${row.m49_code}|${row.year}`;
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
  const duplicateKeys = [...keyCounts].filter(([, count]) => count > 1).map(([key]) => key);
  const numericFields = ["m49_code", "year", "pesticide_kg_ha", "cereal_yield_kg_ha", "pesticide_tonnes"];
  const invalidNumeric = Object.fromEntries(
    numericFields
      .map((field) => [field, rows.filter((row) => !Number.isFinite(Number(row[field]))).length])
      .filter(([, count]) => count > 0),
  );
  const nonPositive = {
    pesticideIntensity: rows.filter((row) => Number(row.pesticide_kg_ha) <= 0).length,
    cerealYield: rows.filter((row) => Number(row.cereal_yield_kg_ha) <= 0).length,
    pesticideTonnes: rows.filter((row) => Number(row.pesticide_tonnes) <= 0).length,
  };
  const range = (field) => {
    const values = rows.map((row) => Number(row[field])).filter(Number.isFinite);
    return values.length > 0 ? [Math.min(...values), Math.max(...values)] : null;
  };
  const byYear = {};
  for (const row of rows) byYear[row.year] = (byYear[row.year] ?? 0) + 1;
  const countries = new Set(rows.map((row) => row.m49_code));
  const checks = {
    requiredColumnsPresent: missingColumns.length === 0,
    nonEmptyPanel: rows.length > 0,
    uniqueCountryYear: duplicateKeys.length === 0,
    numericFieldsParse: Object.keys(invalidNumeric).length === 0,
    positiveValues: Object.values(nonPositive).every((count) => count === 0),
    plausibleIntensity: range("pesticide_kg_ha")?.[0] > 0 && range("pesticide_kg_ha")?.[1] < 500,
    plausibleCerealYield: range("cereal_yield_kg_ha")?.[0] > 0 && range("cereal_yield_kg_ha")?.[1] < 50000,
  };
  return {
    sourceName,
    validatedAt: new Date().toISOString(),
    rowCount: rows.length,
    countryCount: countries.size,
    yearRange: range("year"),
    rowsByYear: byYear,
    ranges: {
      pesticideKgHa: range("pesticide_kg_ha"),
      cerealYieldKgHa: range("cereal_yield_kg_ha"),
      pesticideTonnes: range("pesticide_tonnes"),
    },
    duplicateKeys: duplicateKeys.slice(0, 20),
    invalidNumeric,
    nonPositive,
    checks,
    passed: Object.values(checks).every(Boolean),
  };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const [, , inputFile, outputFile] = process.argv;
  if (!inputFile) {
    console.error("Usage: node validate_panel.mjs <panel.csv> [report.json]");
    process.exit(2);
  }
  const report = validatePanel(await readFile(inputFile, "utf8"), { sourceName: path.basename(inputFile) });
  if (outputFile) await writeFile(outputFile, JSON.stringify(report, null, 2) + "\n", "utf8");
  else console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exit(1);
}
