#!/usr/bin/env node
/** Independent reconciliation of raw snapshots, processed panel, and reported statistics. */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "../skills/pesticide-yield-decoupling/scripts/validate_panel.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "2026-12-16";
const readText = (rel) => readFile(path.join(ROOT, rel), "utf8");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const [analysis, panelText, panelQa, rpMeta, qclMeta, rawTotalText] = await Promise.all([
  readText("data/processed/analysis.json").then(JSON.parse),
  readText("data/processed/pesticide_yield_panel.csv"),
  readText("workflow/panel-qa.json").then(JSON.parse),
  readText(`data/raw/faostat_rp_metadata_${DATE}.json`).then(JSON.parse),
  readText(`data/raw/faostat_qcl_cereal_yield_${DATE}.metadata.json`).then(JSON.parse),
  readText(`data/raw/faostat_rp_total_${DATE}.csv`),
]);
const panelRows = parseCsv(panelText).rows;
const rawTotalRows = parseCsv(rawTotalText).rows;
const checks = [];
const check = (name, passed, detail) => checks.push({ name, passed: Boolean(passed), detail });
const close = (a, b, tolerance = 1e-8) => Math.abs(a - b) <= tolerance;

check("processed CSV checksum matches panel QA", sha256(panelText) === panelQa.rawInventory.processedCsvSha256, sha256(panelText));
check("processed CSV passes skill validator", panelQa.passed === true, `${panelQa.rowCount} rows, ${panelQa.countryCount} countries`);
check("analysis panel row count matches processed CSV", analysis.coverage.panelRows === panelRows.length, `${analysis.coverage.panelRows} = ${panelRows.length}`);
check(
  "annual coverage sums to panel",
  analysis.coverage.annual.reduce((sum, row) => sum + row.countries, 0) === panelRows.length,
  `${analysis.coverage.annual.reduce((sum, row) => sum + row.countries, 0)} rows`,
);
check(
  "fixed panel is complete country-year rectangle",
  analysis.coverage.fixedPanelRows === analysis.coverage.fixedPanelCountries * 35 &&
    analysis.coverage.fixedPanel.every((row) => row.countries === analysis.coverage.fixedPanelCountries),
  `${analysis.coverage.fixedPanelCountries} × 35 = ${analysis.coverage.fixedPanelRows}`,
);
const qclRaw = await readText(`data/raw/faostat_qcl_cereal_yield_${DATE}.csv`);
check("QCL raw checksum matches metadata", sha256(qclRaw) === qclMeta.sha256, qclMeta.sha256);
const rpFiles = await Promise.all(rpMeta.files.map((item) => readText(item.file)));
check("RP files independently match recorded checksums", rpMeta.files.every((item, index) => sha256(rpFiles[index]) === item.sha256), `${rpFiles.length}/${rpFiles.length} matched`);

const latest = analysis.massAndComposition.latestYear;
const recomputedMass = rawTotalRows.reduce((sum, row) => {
  if (Number(row.year) !== latest || row.agricultural_use_tonnes === "") return sum;
  const value = Number(row.agricultural_use_tonnes);
  return sum + (value >= 0 ? value : 0);
}, 0);
check(
  "latest reported mass reconciles to raw RP rows",
  close(recomputedMass, analysis.massAndComposition.reportedMass.latestTonnes, 1e-6),
  `${recomputedMass.toLocaleString()} t`,
);
const comp = analysis.massAndComposition.latest;
const compSum = Object.values(comp.tonnes).reduce((sum, value) => sum + value, 0);
const shareSum = Object.values(comp.shares).reduce((sum, value) => sum + value, 0);
check("composition classes close to common-panel total", close(compSum, comp.totalTonnes, 1e-6), `${compSum.toFixed(3)} vs ${comp.totalTonnes.toFixed(3)} t`);
check("composition shares sum to one", close(shareSum, 1, 1e-12), shareSum.toFixed(12));
check(
  "reported composition coverage is sufficient",
  comp.economies > 150 && comp.totalTonnes > 0 && Object.values(comp.shares).every((share) => share >= 0 && share <= 1),
  `${comp.economies} economies, ${Object.keys(comp.tonnes).length} classes`,
);

const regimes = analysis.decoupling.regimeSummary;
check(
  "decoupling regimes partition country sample",
  regimes.reduce((sum, row) => sum + row.countries, 0) === analysis.decoupling.countries &&
    analysis.decoupling.countryRows.length === analysis.decoupling.countries,
  `${regimes.reduce((sum, row) => sum + row.countries, 0)} countries`,
);
check(
  "decoupling classifications agree with percentage-change signs",
  analysis.decoupling.countryRows.every((row) => {
    if (row.regime === "absolute-decoupling") return row.yieldChangePct > 0 && row.pesticideChangePct < 0;
    if (row.regime === "relative-decoupling") return row.yieldChangePct > 0 && row.pesticideChangePct >= 0 && row.pesticideChangePct < row.yieldChangePct;
    if (row.regime === "coupled-growth") return row.yieldChangePct > 0 && row.pesticideChangePct >= row.yieldChangePct;
    if (row.regime === "both-decline") return row.yieldChangePct <= 0 && row.pesticideChangePct < 0;
    return row.yieldChangePct <= 0 && row.pesticideChangePct >= 0;
  }),
  `${analysis.decoupling.countryRows.length} rows checked`,
);
check(
  "China is present in decoupling results",
  analysis.decoupling.countryRows.some((row) => row.m49 === 156) && analysis.highlightCountries.find((row) => row.m49 === 156)?.series.length >= 30,
  analysis.decoupling.countryRows.find((row) => row.m49 === 156)?.country ?? "missing",
);
const fe = analysis.association.allFlags;
check(
  "fixed-effects result covers the full panel",
  fe.n === panelRows.length && fe.countries === analysis.coverage.countries && fe.years === 35,
  `${fe.n} rows, ${fe.countries} countries, ${fe.years} years`,
);
check(
  "fixed-effects interval contains its point estimate",
  fe.ci95[0] < fe.beta && fe.beta < fe.ci95[1] && fe.standardError > 0 && fe.withinR2 >= 0 && fe.withinR2 <= 1,
  `beta=${fe.beta.toFixed(3)}, CI=[${fe.ci95.map((v) => v.toFixed(3)).join(", ")}]`,
);
check(
  "official-only sensitivity has a valid interval",
  analysis.association.officialOnlySensitivity.n > 500 &&
    analysis.association.officialOnlySensitivity.ci95[0] < analysis.association.officialOnlySensitivity.beta &&
    analysis.association.officialOnlySensitivity.beta < analysis.association.officialOnlySensitivity.ci95[1],
  `n=${analysis.association.officialOnlySensitivity.n}`,
);
const start = analysis.coverage.fixedPanel.find((row) => row.year === 2000);
const end = analysis.coverage.fixedPanel.find((row) => row.year === latest);
check(
  "fixed-panel percentage changes recompute",
  close(analysis.fixedPanelChange.totalTonnesPct, (end.totalTonnes / start.totalTonnes - 1) * 100, 1e-8) &&
    close(analysis.fixedPanelChange.medianIntensityPct, (end.medianIntensity / start.medianIntensity - 1) * 100, 1e-8) &&
    close(analysis.fixedPanelChange.medianYieldPct, (end.medianYield / start.medianYield - 1) * 100, 1e-8),
  `${analysis.fixedPanelChange.totalTonnesPct.toFixed(2)}% mass, ${analysis.fixedPanelChange.medianYieldPct.toFixed(2)}% median yield`,
);
check(
  "source flags are visible in output",
  Object.keys(analysis.quality.useFlagCounts).length >= 3 && Object.keys(analysis.quality.yieldFlagCounts).length >= 3,
  JSON.stringify(analysis.quality.useFlagCounts),
);

const report = { validatedAt: new Date().toISOString(), passed: checks.every((item) => item.passed), checks };
await mkdir(path.join(ROOT, "workflow"), { recursive: true });
await writeFile(path.join(ROOT, "workflow", "analysis-qa.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
for (const item of checks) console.log(`${item.passed ? "PASS" : "FAIL"}  ${item.name} — ${item.detail}`);
if (!report.passed) process.exit(1);
