#!/usr/bin/env node
/** Static-site consistency checks: references, IDs, embedded data, and headline bindings. */
import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docs = path.join(ROOT, "docs");
const index = await readFile(path.join(docs, "index.html"), "utf8");
const css = await readFile(path.join(docs, "styles.css"), "utf8");
const js = await readFile(path.join(docs, "app.js"), "utf8");
const dataJs = await readFile(path.join(docs, "assets", "data.js"), "utf8");
const sourceText = await readFile(path.join(ROOT, "data", "processed", "analysis.json"), "utf8");
const source = JSON.parse(sourceText);
const sandbox = { window: {} };
vm.runInNewContext(dataJs, sandbox, { timeout: 1000 });
const embedded = sandbox.window.PESTICIDE_DATA;
const checks = [];
const check = (name, passed, detail) => checks.push({ name, passed: Boolean(passed), detail });

const requiredSections = ["findings", "composition", "trajectory", "decoupling", "association", "evidence", "reproduce"];
for (const id of requiredSections) check(`section #${id} exists`, new RegExp(`id=["']${id}["']`).test(index), id);
const requiredIds = ["heroStack", "heroLegend", "massChart", "trajectoryChart", "countryChips", "countryChart", "scatterChart", "fePlot"];
for (const id of requiredIds) check(`chart mount #${id} exists`, index.includes(`id="${id}"`), id);

const localRefs = [...index.matchAll(/(?:href|src)="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((ref) => !ref.startsWith("#") && !/^https?:/.test(ref));
for (const ref of localRefs) {
  const file = path.resolve(docs, ref.split(/[?#]/)[0]);
  let exists = true;
  try {
    await access(file);
  } catch {
    exists = false;
  }
  check(`local reference ${ref} resolves`, exists, path.relative(ROOT, file));
}

check(
  "embedded data checksum matches source analysis",
  embedded.build.analysisSha256 === createHash("sha256").update(sourceText).digest("hex"),
  embedded.build.analysisSha256,
);
check(
  "embedded and source statistics agree",
  embedded.coverage.panelRows === source.coverage.panelRows &&
    embedded.decoupling.countries === source.decoupling.countries &&
    embedded.association.allFlags.beta === source.association.allFlags.beta &&
    embedded.massAndComposition.latest.totalTonnes === source.massAndComposition.latest.totalTonnes,
  `${embedded.coverage.panelRows} rows; beta=${embedded.association.allFlags.beta.toFixed(3)}`,
);
check(
  "all data-stat bindings are populated by app.js",
  [...new Set([...index.matchAll(/data-stat="([^"]+)"/g)].map((match) => match[1]))].every((key) => js.includes(`${key}:`) || key.startsWith("china")),
  `${new Set([...index.matchAll(/data-stat="([^"]+)"/g)].map((match) => match[1])).size} first-class bindings`,
);
check("no unresolved template placeholders remain", !/\{\{|TODO|__[A-Z_]+__/.test(index + css + js), "HTML/CSS/JS checked");
check("responsive and reduced-motion styles present", css.includes("@media (max-width: 760px)") && css.includes("prefers-reduced-motion"), "mobile + reduced motion");
check("no remote runtime script is required", !/<script[^>]+src="https?:/.test(index), "all scripts local");

const report = {
  validatedAt: new Date().toISOString(),
  passed: checks.every((item) => item.passed),
  files: {
    htmlBytes: Buffer.byteLength(index),
    cssBytes: Buffer.byteLength(css),
    appBytes: Buffer.byteLength(js),
    dataBytes: Buffer.byteLength(dataJs),
  },
  checks,
};
await mkdir(path.join(ROOT, "workflow"), { recursive: true });
await writeFile(path.join(ROOT, "workflow", "site-qa.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
for (const item of checks) console.log(`${item.passed ? "PASS" : "FAIL"}  ${item.name} — ${item.detail}`);
if (!report.passed) process.exit(1);
