#!/usr/bin/env node
/**
 * Plant-protection resource audit: pesticide mass, composition, and cereal-yield decoupling.
 * Invokes the reusable pesticide-yield-decoupling validation helper before analysis.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCsv,
  validatePanel,
} from "../skills/pesticide-yield-decoupling/scripts/validate_panel.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "2026-12-16";
const RAW = path.join(ROOT, "data", "raw");
const OUT_JSON = path.join(ROOT, "data", "processed", "analysis.json");
const OUT_CSV = path.join(ROOT, "data", "processed", "pesticide_yield_panel.csv");
const QA_JSON = path.join(ROOT, "workflow", "panel-qa.json");
const YEARS = Array.from({ length: 35 }, (_, index) => 1990 + index);
const MAJOR_CLASSES = ["herbicides", "fungicides_bactericides", "insecticides"];
const CLASS_LABELS = {
  herbicides: "除草剂",
  fungicides_bactericides: "杀菌剂与杀细菌剂",
  insecticides: "杀虫剂",
  other: "其他类别",
};
const HIGHLIGHT_COUNTRY_CODES = new Map([
  [156, { zh: "中国（大陆）", focus: true }],
  [76, { zh: "巴西", focus: true }],
  [840, { zh: "美国", focus: true }],
  [356, { zh: "印度", focus: true }],
  [250, { zh: "法国", focus: true }],
  [704, { zh: "越南", focus: true }],
]);

const num = (value) => (value === "" || value == null ? null : Number(value));
const positive = (value) => Number.isFinite(value) && value > 0;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const csvEscape = (value) => {
  if (value == null || value === "") return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

async function readRp(slug) {
  const text = await readFile(path.join(RAW, `faostat_rp_${slug}_${DATE}.csv`), "utf8");
  return parseCsv(text).rows.map((row) => ({
    m49: Number(row.m49_code),
    country: row.country_name_en,
    year: Number(row.year),
    tonnes: num(row.agricultural_use_tonnes),
    intensity: num(row.Use_per_area_of_cropland_kg_ha),
    useFlag: row.agricultural_use_tonnes_flag || null,
    intensityFlag: row.Use_per_area_of_cropland_kg_ha_flag || null,
  }));
}

const rpTotal = await readRp("total");
const rpClasses = {};
for (const slug of MAJOR_CLASSES) rpClasses[slug] = await readRp(slug);

const qclRows = parseCsv(
  await readFile(path.join(RAW, `faostat_qcl_cereal_yield_${DATE}.csv`), "utf8"),
).rows.map((row) => ({
  // QCL's normalized bulk uses FAO area code 351 / M49 text '159 for the
  // "China" series that corresponds to RP's M49 156 (China, mainland).
  // Harmonise this documented source-code alias before the join.
  m49:
    String(row["Area Code"]) === "351" && row.Area === "China"
      ? 156
      : Number(String(row["Area Code (M49)"]).replace(/[^0-9]/g, "")),
  country: row.Area,
  year: Number(row.Year),
  yieldKgHa: num(row.Value),
  flag: row.Flag || null,
}));
const yieldMap = new Map();
for (const row of qclRows) {
  if (!positive(row.yieldKgHa)) continue;
  const key = `${row.m49}|${row.year}`;
  if (yieldMap.has(key)) throw new Error(`Duplicate QCL row: ${key}`);
  yieldMap.set(key, row);
}

const panelRows = [];
for (const row of rpTotal) {
  if (!positive(row.intensity) || !positive(row.tonnes)) continue;
  const yieldRow = yieldMap.get(`${row.m49}|${row.year}`);
  if (!yieldRow) continue;
  panelRows.push({
    m49: row.m49,
    country: row.country,
    year: row.year,
    pesticideKgHa: row.intensity,
    cerealYieldKgHa: yieldRow.yieldKgHa,
    pesticideTonnes: row.tonnes,
    useFlag: row.useFlag ?? "(missing flag)",
    yieldFlag: yieldRow.flag ?? "(missing flag)",
  });
}
panelRows.sort((a, b) => a.m49 - b.m49 || a.year - b.year);

const panelHeader = [
  "m49_code",
  "country",
  "year",
  "pesticide_kg_ha",
  "cereal_yield_kg_ha",
  "pesticide_tonnes",
  "use_flag",
  "yield_flag",
];
const panelCsv = [
  panelHeader.join(","),
  ...panelRows.map((row) =>
    [
      row.m49,
      row.country,
      row.year,
      row.pesticideKgHa,
      row.cerealYieldKgHa,
      row.pesticideTonnes,
      row.useFlag,
      row.yieldFlag,
    ]
      .map(csvEscape)
      .join(","),
  ),
].join("\n") + "\n";
await mkdir(path.dirname(OUT_JSON), { recursive: true });
await mkdir(path.dirname(QA_JSON), { recursive: true });
const panelValidation = validatePanel(panelCsv, { sourceName: "pesticide_yield_panel.csv" });
const qaReport = {
  ...panelValidation,
  rawInventory: {
    faostatRpRows: rpTotal.length + Object.values(rpClasses).reduce((sum, rows) => sum + rows.length, 0),
    faostatQclRows: qclRows.length,
    joinedPanelRows: panelRows.length,
    processedCsvSha256: sha256(panelCsv),
  },
};
await writeFile(QA_JSON, JSON.stringify(qaReport, null, 2) + "\n", "utf8");
await writeFile(OUT_CSV, panelCsv, "utf8");
if (!qaReport.passed) throw new Error("Generated panel failed validation.");

const countryIds = [...new Set(panelRows.map((row) => row.m49))];
const fixedCountries = countryIds.filter((m49) => {
  const years = new Set(panelRows.filter((row) => row.m49 === m49).map((row) => row.year));
  return YEARS.every((year) => years.has(year));
});
const fixedSet = new Set(fixedCountries);
const fixedRows = panelRows.filter((row) => fixedSet.has(row.m49));

const coverage = YEARS.map((year) => {
  const rows = panelRows.filter((row) => row.year === year);
  return {
    year,
    countries: rows.length,
    medianIntensity: median(rows.map((row) => row.pesticideKgHa)),
    medianYield: median(rows.map((row) => row.cerealYieldKgHa)),
    reportedTonnes: rows.reduce((sum, row) => sum + row.pesticideTonnes, 0),
  };
});

const fixedPanelSeries = YEARS.map((year) => {
  const rows = fixedRows.filter((row) => row.year === year);
  return {
    year,
    countries: rows.length,
    totalTonnes: rows.reduce((sum, row) => sum + row.pesticideTonnes, 0),
    medianIntensity: median(rows.map((row) => row.pesticideKgHa)),
    medianYield: median(rows.map((row) => row.cerealYieldKgHa)),
  };
});

// Reported mass and class composition, using all nonmissing reporting economies.
const classMapBySlug = Object.fromEntries(
  Object.entries(rpClasses).map(([slug, rows]) => {
    const map = new Map();
    for (const row of rows) {
      if (row.tonnes != null && row.tonnes >= 0) map.set(`${row.m49}|${row.year}`, row);
    }
    return [slug, map];
  }),
);
const totalMassByYear = new Map();
for (const row of rpTotal) {
  if (row.tonnes == null || row.tonnes < 0) continue;
  const item = totalMassByYear.get(row.year) ?? { tonnes: 0, economies: 0 };
  item.tonnes += row.tonnes;
  item.economies += 1;
  totalMassByYear.set(row.year, item);
}

const composition = [];
for (const year of YEARS) {
  const totals = new Map();
  for (const row of rpTotal) {
    if (row.year === year && positive(row.tonnes)) totals.set(row.m49, row.tonnes);
  }
  let nEconomies = 0;
  let total = 0;
  const sums = { herbicides: 0, fungicides_bactericides: 0, insecticides: 0, other: 0 };
  let negativeResiduals = 0;
  for (const [m49, totalTonnes] of totals) {
    const key = `${m49}|${year}`;
    const values = MAJOR_CLASSES.map((slug) => classMapBySlug[slug].get(key)?.tonnes);
    if (values.some((value) => value == null || value < 0)) continue;
    const sumMajor = values.reduce((sum, value) => sum + value, 0);
    const residual = totalTonnes - sumMajor;
    if (residual < -1e-7) negativeResiduals += 1;
    nEconomies += 1;
    total += totalTonnes;
    sums.herbicides += values[0];
    sums.fungicides_bactericides += values[1];
    sums.insecticides += values[2];
    sums.other += residual;
  }
  composition.push({
    year,
    economies: nEconomies,
    totalTonnes: total,
    tonnes: sums,
    shares: Object.fromEntries(Object.entries(sums).map(([key, value]) => [key, value / total])),
    negativeResiduals,
  });
}

const latestYear = Math.max(...composition.filter((row) => row.economies > 100).map((row) => row.year));
const latestComposition = composition.find((row) => row.year === latestYear);
const baselineMassYear = 2000;
const baselineMass = totalMassByYear.get(baselineMassYear);
const latestMass = totalMassByYear.get(latestYear);
const reportedMassGrowthPct = (latestMass.tonnes / baselineMass.tonnes - 1) * 100;

const topEconomiesLatest = rpTotal
  .filter((row) => row.year === latestYear && positive(row.tonnes))
  .sort((a, b) => b.tonnes - a.tonnes)
  .slice(0, 12)
  .map((row) => ({
    m49: row.m49,
    country: row.country,
    countryZh: HIGHLIGHT_COUNTRY_CODES.get(row.m49)?.zh ?? null,
    tonnes: row.tonnes,
    intensityKgHa: row.intensity,
    useFlag: row.useFlag,
  }));

// Long-run country decoupling: 5-year windows, at least 3 observations per window.
const countryPanelMap = new Map();
for (const row of panelRows) {
  if (!countryPanelMap.has(row.m49)) countryPanelMap.set(row.m49, []);
  countryPanelMap.get(row.m49).push(row);
}
const decoupling = [];
for (const [m49, rows] of countryPanelMap) {
  const base = rows.filter((row) => row.year >= 2000 && row.year <= 2004);
  const recent = rows.filter((row) => row.year >= 2020 && row.year <= 2024);
  if (base.length < 3 || recent.length < 3) continue;
  const baselineIntensity = mean(base.map((row) => row.pesticideKgHa));
  const endIntensity = mean(recent.map((row) => row.pesticideKgHa));
  const baselineYield = mean(base.map((row) => row.cerealYieldKgHa));
  const endYield = mean(recent.map((row) => row.cerealYieldKgHa));
  const pesticideChangePct = (endIntensity / baselineIntensity - 1) * 100;
  const yieldChangePct = (endYield / baselineYield - 1) * 100;
  let regime;
  let label;
  if (yieldChangePct > 0 && pesticideChangePct < 0) {
    regime = "absolute-decoupling";
    label = "减量增产";
  } else if (yieldChangePct > 0 && pesticideChangePct >= 0 && pesticideChangePct < yieldChangePct) {
    regime = "relative-decoupling";
    label = "相对脱钩";
  } else if (yieldChangePct > 0) {
    regime = "coupled-growth";
    label = "投入同步增长";
  } else if (pesticideChangePct < 0) {
    regime = "both-decline";
    label = "双降";
  } else {
    regime = "tradeoff";
    label = "增产未实现";
  }
  decoupling.push({
    m49,
    country: rows[0].country,
    countryZh: HIGHLIGHT_COUNTRY_CODES.get(m49)?.zh ?? null,
    nBaseline: base.length,
    nRecent: recent.length,
    baselineIntensity,
    endIntensity,
    baselineYield,
    endYield,
    pesticideChangePct,
    yieldChangePct,
    regime,
    label,
  });
}
decoupling.sort((a, b) => a.m49 - b.m49);
const regimeSummary = ["absolute-decoupling", "relative-decoupling", "coupled-growth", "both-decline", "tradeoff"].map((regime) => {
  const rows = decoupling.filter((row) => row.regime === regime);
  return {
    regime,
    label: rows[0]?.label ?? regime,
    countries: rows.length,
    share: rows.length / decoupling.length,
    medianPesticideChangePct: rows.length ? median(rows.map((row) => row.pesticideChangePct)) : null,
    medianYieldChangePct: rows.length ? median(rows.map((row) => row.yieldChangePct)) : null,
  };
});

// Two-way fixed-effects elasticity: log(intensity) = beta * log(yield) + country FE + year FE + error.
// Alternating projections partial out both sets of fixed effects. Country-clustered SE.
function subtractGroupMeans(values, groups) {
  const sums = new Map();
  const counts = new Map();
  for (let i = 0; i < values.length; i += 1) {
    const group = groups[i];
    sums.set(group, (sums.get(group) ?? 0) + values[i]);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  for (let i = 0; i < values.length; i += 1) {
    const group = groups[i];
    values[i] -= sums.get(group) / counts.get(group);
  }
}

function twoWayDemean(values, countryGroups, yearGroups) {
  const residual = Float64Array.from(values);
  let iterations = 0;
  for (; iterations < 500; iterations += 1) {
    subtractGroupMeans(residual, countryGroups);
    subtractGroupMeans(residual, yearGroups);
    let maxAbs = 0;
    const means = new Map();
    const counts = new Map();
    for (let i = 0; i < residual.length; i += 1) {
      means.set(countryGroups[i], (means.get(countryGroups[i]) ?? 0) + residual[i]);
      counts.set(countryGroups[i], (counts.get(countryGroups[i]) ?? 0) + 1);
    }
    for (const [group, total] of means) maxAbs = Math.max(maxAbs, Math.abs(total / counts.get(group)));
    if (maxAbs < 1e-11) break;
  }
  return { residual, iterations };
}

function partialCorrelation(x, y, groups) {
  const xr = Float64Array.from(x);
  const yr = Float64Array.from(y);
  subtractGroupMeans(xr, groups);
  subtractGroupMeans(yr, groups);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xr.length; i += 1) {
    sxy += xr[i] * yr[i];
    sxx += xr[i] * xr[i];
    syy += yr[i] * yr[i];
  }
  return sxy / Math.sqrt(sxx * syy);
}

function pearson(x, y) {
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i += 1) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxy / Math.sqrt(sxx * syy);
}

function ranks(values) {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = new Array(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i + 1;
    while (j < order.length && order[j].value === order[i].value) j += 1;
    const rank = (i + 1 + j) / 2;
    for (let k = i; k < j; k += 1) result[order[k].index] = rank;
    i = j;
  }
  return result;
}
const spearman = (x, y) => pearson(ranks(x), ranks(y));

const feData = panelRows.map((row) => ({
  m49: row.m49,
  year: row.year,
  x: Math.log(row.cerealYieldKgHa),
  y: Math.log(row.pesticideKgHa),
  useFlag: row.useFlag,
}));

function fitTwoWayFe(rows) {
  const countryGroups = rows.map((row) => row.m49);
  const yearGroups = rows.map((row) => row.year);
  const x = twoWayDemean(rows.map((row) => row.x), countryGroups, yearGroups).residual;
  const yFit = twoWayDemean(rows.map((row) => row.y), countryGroups, yearGroups);
  const y = yFit.residual;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < rows.length; i += 1) {
    sxy += x[i] * y[i];
    sxx += x[i] * x[i];
    syy += y[i] * y[i];
  }
  const beta = sxy / sxx;
  const errors = new Float64Array(rows.length);
  let sse = 0;
  const clusterScores = new Map();
  for (let i = 0; i < rows.length; i += 1) {
    errors[i] = y[i] - beta * x[i];
    sse += errors[i] * errors[i];
    const score = x[i] * errors[i];
    clusterScores.set(rows[i].m49, (clusterScores.get(rows[i].m49) ?? 0) + score);
  }
  let meat = 0;
  for (const score of clusterScores.values()) meat += score * score;
  const clusterCount = clusterScores.size;
  const standardError = Math.sqrt(meat) / sxx;
  const critical = 1.96;
  return {
    beta,
    standardError,
    ci95: [beta - critical * standardError, beta + critical * standardError],
    withinR2: 1 - sse / syy,
    n: rows.length,
    countries: clusterCount,
    years: new Set(rows.map((row) => row.year)).size,
    sxx,
  };
}

const feAll = fitTwoWayFe(feData);
const officialRows = feData.filter((row) => row.useFlag === "Official figure");
const feOfficial = fitTwoWayFe(officialRows);
const latestRows = panelRows.filter((row) => row.year === latestYear);
const latestSpearman = spearman(
  latestRows.map((row) => row.cerealYieldKgHa),
  latestRows.map((row) => row.pesticideKgHa),
);

const flagCounts = {};
for (const row of panelRows) flagCounts[row.useFlag] = (flagCounts[row.useFlag] ?? 0) + 1;
const recentFlagCounts = {};
for (const row of panelRows.filter((item) => item.year >= 2020)) {
  recentFlagCounts[row.useFlag] = (recentFlagCounts[row.useFlag] ?? 0) + 1;
}

const fixedStart = fixedPanelSeries.find((row) => row.year === 2000);
const fixedEnd = fixedPanelSeries.find((row) => row.year === latestYear);
const fixedPanelChange = {
  baselineYear: 2000,
  endYear: latestYear,
  totalTonnesPct: (fixedEnd.totalTonnes / fixedStart.totalTonnes - 1) * 100,
  medianIntensityPct: (fixedEnd.medianIntensity / fixedStart.medianIntensity - 1) * 100,
  medianYieldPct: (fixedEnd.medianYield / fixedStart.medianYield - 1) * 100,
};

const highlightCountries = [...HIGHLIGHT_COUNTRY_CODES.entries()].map(([m49, meta]) => {
  const rows = panelRows.filter((row) => row.m49 === m49).sort((a, b) => a.year - b.year);
  const base = rows.find((row) => row.year === 2000) ?? rows.find((row) => row.year >= 2000);
  const change = decoupling.find((row) => row.m49 === m49) ?? null;
  return {
    m49,
    country: rows[0]?.country ?? String(m49),
    countryZh: meta.zh,
    change,
    series: rows.map((row) => ({
      year: row.year,
      intensity: row.pesticideKgHa,
      yieldKgHa: row.cerealYieldKgHa,
      intensityIndex: base ? (row.pesticideKgHa / base.pesticideKgHa) * 100 : null,
      yieldIndex: base ? (row.cerealYieldKgHa / base.cerealYieldKgHa) * 100 : null,
    })),
  };
});

const chartClip = { pesticideMin: -100, pesticideMax: 300, yieldMin: -100, yieldMax: 200 };
const decouplingOutsidePlot = decoupling.filter(
  (row) =>
    row.pesticideChangePct < chartClip.pesticideMin ||
    row.pesticideChangePct > chartClip.pesticideMax ||
    row.yieldChangePct < chartClip.yieldMin ||
    row.yieldChangePct > chartClip.yieldMax,
).length;

const analysis = {
  meta: {
    title: "减量与增产之间",
    titleEn: "Between Reduction and Yield",
    question: "当谷物单产继续提高时，农药使用强度是否同步上升，还是出现了减量增产与相对脱钩？",
    snapshotDate: DATE,
    generatedAt: `${DATE}T00:00:00+08:00`,
    version: "1.0.0",
    literatureBaseline: {
      citation: "陈淑宁, 任宗杰, 闫晓静, 张帅, 袁会珠. 2026. 全球不同国家的种植业农药用量、使用强度与粮食产量相关性分析. 植物保护, 52(6): 67–78.",
      doi: "10.16688/j.zwbh.2026188",
      url: "http://www.plantprotection.ac.cn/zwbh/article/abstract/20260607",
    },
  },
  coverage: {
    rawRpRows: qaReport.rawInventory.faostatRpRows,
    rawQclRows: qaReport.rawInventory.faostatQclRows,
    panelRows: panelRows.length,
    countries: countryIds.length,
    yearRange: [1990, latestYear],
    fixedPanelCountries: fixedCountries.length,
    fixedPanelRows: fixedRows.length,
    harmonization: "Country-year inner join on M49. QCL bulk area code 351 (labelled China) is mapped to RP M49 156 (China, mainland); raw files are unchanged.",
    annual: coverage,
    fixedPanel: fixedPanelSeries,
  },
  massAndComposition: {
    baselineYear: baselineMassYear,
    latestYear,
    reportedMass: {
      baselineTonnes: baselineMass.tonnes,
      latestTonnes: latestMass.tonnes,
      growthPct: reportedMassGrowthPct,
      baselineEconomies: baselineMass.economies,
      latestEconomies: latestMass.economies,
    },
    annualReportedMass: YEARS.map((year) => ({ year, ...(totalMassByYear.get(year) ?? { tonnes: null, economies: 0 }) })),
    composition,
    latest: latestComposition,
    labels: CLASS_LABELS,
    topEconomies: topEconomiesLatest,
  },
  decoupling: {
    baselineWindow: [2000, 2004],
    recentWindow: [2020, 2024],
    minObservationsPerWindow: 3,
    countries: decoupling.length,
    regimeSummary,
    countryRows: decoupling,
    plotClip: chartClip,
    outsidePlot: decouplingOutsidePlot,
  },
  association: {
    model: "ln(pesticide kg/ha) ~ ln(cereal yield kg/ha) + country FE + year FE",
    estimator: "alternating-projection two-way fixed effects; country-clustered standard error",
    allFlags: feAll,
    officialOnlySensitivity: feOfficial,
    officialOnlyRows: officialRows.length,
    latestCrossSection: { year: latestYear, n: latestRows.length, spearmanRho: latestSpearman },
    rawPearsonLogs: pearson(feData.map((row) => row.x), feData.map((row) => row.y)),
    yearDemeanedCorrelation: partialCorrelation(feData.map((row) => row.x), feData.map((row) => row.y), feData.map((row) => row.year)),
  },
  fixedPanelChange,
  highlightCountries,
  quality: {
    panelValidationPassed: panelValidation.passed,
    useFlagCounts: flagCounts,
    recentUseFlagCounts: recentFlagCounts,
    yieldFlagCounts: panelRows.reduce((counts, row) => {
      counts[row.yieldFlag] = (counts[row.yieldFlag] ?? 0) + 1;
      return counts;
    }, {}),
    negativeCompositionResiduals: composition.reduce((sum, row) => sum + row.negativeResiduals, 0),
    compositionEconomyYears: composition.reduce((sum, row) => sum + row.economies, 0),
    estimatedValueShare: ((flagCounts["Estimated value"] ?? 0) / panelRows.length),
    officialValueShare: ((flagCounts["Official figure"] ?? 0) / panelRows.length),
  },
};
await writeFile(OUT_JSON, JSON.stringify(analysis) + "\n", "utf8");

console.log(`Panel: ${panelRows.length} rows | ${countryIds.length} countries | ${analysis.coverage.yearRange.join("–")}`);
console.log(`Fixed panel: ${fixedCountries.length} countries | ${fixedRows.length} rows`);
console.log(`Reported mass ${baselineMassYear}: ${baselineMass.tonnes.toLocaleString()} t | ${latestYear}: ${latestMass.tonnes.toLocaleString()} t | change ${reportedMassGrowthPct.toFixed(1)}%`);
console.log(`Composition ${latestYear}:`, Object.fromEntries(Object.entries(latestComposition.shares).map(([key, value]) => [key, `${(value * 100).toFixed(1)}%`])));
console.log(`Decoupling n=${decoupling.length}:`, Object.fromEntries(regimeSummary.map((row) => [row.regime, row.countries])));
console.log(`FE beta=${feAll.beta.toFixed(3)} SE=${feAll.standardError.toFixed(3)} CI=[${feAll.ci95.map((v) => v.toFixed(3)).join(", ")}] withinR2=${feAll.withinR2.toFixed(3)}`);
console.log(`Official-only sensitivity: n=${feOfficial.n}, beta=${feOfficial.beta.toFixed(3)}, CI=[${feOfficial.ci95.map((v) => v.toFixed(3)).join(", ")}]`);
console.log(`Latest cross-section rho=${latestSpearman.toFixed(3)} | Year-demeaned correlation=${analysis.association.yearDemeanedCorrelation.toFixed(3)}`);
console.log(`Highlight changes:`, highlightCountries.map((row) => `${row.countryZh}:${row.change ? `${row.change.pesticideChangePct.toFixed(1)}%/${row.change.yieldChangePct.toFixed(1)}%` : "n/a"}`).join(" | "));
console.log(`Decoupling points outside plot: ${decouplingOutsidePlot}`);
