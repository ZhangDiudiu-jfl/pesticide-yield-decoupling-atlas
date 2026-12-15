#!/usr/bin/env node
/**
 * Fetch the two official FAO/FAOSTAT sources used by the crop-protection analysis.
 *
 * - Pesticides Use (RP): smart CSV API, one file per aggregate/class.
 * - Crops and livestock products (QCL): stream-filter the official normalized bulk
 *   download to cereals-primary yield rows (item 1717, element 5412, 1990+).
 *   The large bulk archive remains in work/downloads and is not committed.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
const snapshotDate = process.argv.find((arg) => /^\d{4}-\d{2}-\d{2}$/.test(arg)) ?? today;
const refresh = process.argv.includes("--refresh");
const rawDir = path.join(ROOT, "data", "raw");
const downloadDir = path.join(ROOT, "work", "downloads");
await mkdir(rawDir, { recursive: true });
await mkdir(downloadDir, { recursive: true });

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

const pesticideItems = [
  { code: "1357", slug: "total", label: "Pesticides (total)" },
  { code: "1320", slug: "herbicides", label: "Herbicides" },
  { code: "1331", slug: "fungicides_bactericides", label: "Fungicides and Bactericides" },
  { code: "1309", slug: "insecticides", label: "Insecticides" },
  { code: "1341", slug: "plant_growth_regulators", label: "Plant Growth Regulators" },
  { code: "1345", slug: "rodenticides", label: "Rodenticides" },
  { code: "1355", slug: "other", label: "Other Pesticides nes" },
];
const rpBase = "https://api.data.apps.fao.org/api/v2/bigquery?sql_url=https://data.apps.fao.org/catalog/dataset/aa9074bb-a34a-4c95-912d-056e98ba4d53/resource/98d7daf3-f445-4f08-a117-4244883b5bf7/download/pesticide-use-rp-query.sql";

const fetchBuffer = async (url, label) => {
  const response = await fetch(url, {
    headers: { "User-Agent": "pesticide-yield-atlas/1.0 (reproducible coursework analysis)" },
  });
  if (!response.ok) throw new Error(`${label} request failed: ${response.status} ${response.statusText}`);
  return Buffer.from(await response.arrayBuffer());
};

const rpMetadata = [];
for (const item of pesticideItems) {
  const url = `${rpBase}&item_code=${item.code}`;
  const file = path.join(rawDir, `faostat_rp_${item.slug}_${snapshotDate}.csv`);
  let buffer;
  if (!refresh && existsSync(file)) buffer = await readFile(file);
  else {
    buffer = await fetchBuffer(url, `FAOSTAT RP ${item.code}`);
    await writeFile(file, buffer);
  }
  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 10 || !lines[0].startsWith("faostat,m49_code,country_name_en")) {
    throw new Error(`Unexpected FAOSTAT RP response for item ${item.code}.`);
  }
  const years = lines.slice(1).map((line) => Number(line.split(",")[5])).filter(Number.isFinite);
  rpMetadata.push({
    ...item,
    source: "FAOSTAT Pesticides Use (RP), smart CSV / BigQuery API",
    url,
    file: path.relative(ROOT, file).replaceAll("\\", "/"),
    retrievedAt: new Date().toISOString(),
    rowCount: lines.length - 1,
    minYear: Math.min(...years),
    maxYear: Math.max(...years),
    sha256: sha256(buffer),
  });
  console.log(`RP ${item.slug.padEnd(24)} ${String(lines.length - 1).padStart(6)} rows  ${Math.min(...years)}-${Math.max(...years)}`);
}

const bulkUrl = "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip";
const zipPath = path.join(downloadDir, "qcl.zip");
const normalizedName = "Production_Crops_Livestock_E_All_Data_(Normalized).csv";
const normalizedPath = path.join(downloadDir, normalizedName);
if (refresh || !existsSync(zipPath) || statSync(zipPath).size < 30_000_000) {
  console.log("Downloading FAOSTAT QCL bulk archive (~34 MB compressed)...");
  const zipBuffer = await fetchBuffer(bulkUrl, "FAOSTAT QCL bulk");
  await writeFile(zipPath, zipBuffer);
}
if (refresh || !existsSync(normalizedPath)) {
  execFileSync("tar", ["-xf", zipPath, "-C", downloadDir], { stdio: "inherit" });
}

const qclOutput = path.join(rawDir, `faostat_qcl_cereal_yield_${snapshotDate}.csv`);
const input = createReadStream(normalizedPath, { encoding: "utf8" });
const lines = createInterface({ input, crlfDelay: Infinity });
let header = null;
const selectedLines = [];
let scanned = 0;
for await (const line of lines) {
  scanned += 1;
  if (!header) {
    header = line;
    selectedLines.push(line);
    continue;
  }
  if (!line.includes(',"1717","\'F1717","Cereals, primary","5412","Yield"')) continue;
  const cells = line.split(',');
  const year = Number(cells[9]?.replaceAll('"', ''));
  if (year >= 1990 && year <= 2030) selectedLines.push(line);
}
if (!header || selectedLines.length < 1000) throw new Error("QCL filter returned too few rows.");
const qclText = selectedLines.join("\n") + "\n";
await writeFile(qclOutput, qclText, "utf8");
const zipSha256 = sha256(await readFile(zipPath));
const qclMetadata = {
  source: "FAOSTAT Crops and livestock products (QCL), official normalized bulk download",
  url: bulkUrl,
  filter: {
    item_code: "1717",
    item: "Cereals, primary",
    element_code: "5412",
    element: "Yield",
    unit: "kg/ha",
    years: [1990, 2030],
  },
  retrievedAt: new Date().toISOString(),
  snapshotDate,
  archiveFile: path.relative(ROOT, zipPath).replaceAll("\\", "/"),
  archiveFileSize: statSync(zipPath).size,
  archiveSha256: zipSha256,
  normalizedSourceFile: normalizedName,
  normalizedRowsScanned: scanned - 1,
  selectedRows: selectedLines.length - 1,
  file: path.relative(ROOT, qclOutput).replaceAll("\\", "/"),
  sha256: sha256(Buffer.from(qclText)),
};
await writeFile(qclOutput.replace(/\.csv$/, ".metadata.json"), JSON.stringify(qclMetadata, null, 2) + "\n", "utf8");

const rpMetaPath = path.join(rawDir, `faostat_rp_metadata_${snapshotDate}.json`);
await writeFile(
  rpMetaPath,
  JSON.stringify({ snapshotDate, retrievedAt: new Date().toISOString(), files: rpMetadata }, null, 2) + "\n",
  "utf8",
);
console.log(`QCL cereals yield: ${qclMetadata.selectedRows.toLocaleString()} rows from ${qclMetadata.normalizedRowsScanned.toLocaleString()} normalized rows`);
console.log(`Saved metadata -> ${path.relative(ROOT, rpMetaPath)} and ${path.relative(ROOT, qclOutput.replace(/\.csv$/, ".metadata.json"))}`);
