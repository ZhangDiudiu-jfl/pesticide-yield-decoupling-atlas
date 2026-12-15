---
name: pesticide-yield-decoupling
description: Audit country-year pesticide intensity and cereal yield data for composition change, relative or absolute decoupling, and within-country association. Use for reproducible plant-protection resource-efficiency reports based on FAOSTAT-like panels; do not use it to claim that pesticide use causes yield gains or that active-ingredient mass measures toxicity.
---

# Pesticide–Yield Decoupling Audit

## Purpose

Turn a dated country-year panel into a transparent plant-protection resource audit: how much active ingredient is reported, which pesticide classes carry that mass, whether yield gains occur alongside lower or higher intensity, and whether an association survives country and year fixed effects.

Read [references/interpretation.md](references/interpretation.md) before writing conclusions.

## Required data contract

Keep each downloaded source file unchanged under `data/raw/` with a metadata sidecar containing URL, retrieval time, filter, row count, and SHA-256. Build a tidy panel with the columns checked by [scripts/validate_panel.mjs](scripts/validate_panel.mjs):

`m49_code, country, year, pesticide_kg_ha, cereal_yield_kg_ha, pesticide_tonnes` plus optional source flags.

Use `NULL`-aware handling: empty cells remain missing and never become zero. Preserve the source flag (official, estimated, imputed) so readers can audit reporting quality.

## Workflow

1. **Validate inputs.** Run `node skills/pesticide-yield-decoupling/scripts/validate_panel.mjs <panel.csv> workflow/panel-qa.json`. Reject duplicate country-year rows, nonpositive transformed values, and implausible ranges.
2. **Separate coverage from composition.** Report annual country counts. For fixed-panel trends, use countries observed in every year; for reported totals, use all nonmissing economies but show how coverage changes.
3. **Measure mass and structure.** Sum active-ingredient tonnes by major class. Calculate shares only on a common set of country-year records for total and named classes. Treat the residual as “other classes” and disclose any reporting inconsistency.
4. **Classify long-run change.** Compare multi-year baseline and recent windows, not single volatile years. Report both yield change and intensity change, classify quadrants, and show medians rather than relying on extreme small-denominator ratios.
5. **Estimate an association with panel structure.** Regress log intensity on log yield with country and year fixed effects. Cluster the standard error by country. Report elasticity, confidence interval, sample size, and the within-country R². Do not label this elasticity as a causal yield response.
6. **Render and verify.** Publish a static report containing a mass/composition chart, long-run trajectory, country decoupling view, reporting-quality notes, literature context, source links, snapshot checksums, and exact reproduction commands. Run independent invariant checks before publishing.

## Quality gates

- Headline totals, shares, coverage counts, decoupling counts, and regression rows are regenerated from raw snapshots.
- Active-ingredient mass is never presented as toxicity, environmental risk, or field efficacy.
- Estimated/imputed source flags remain visible; sensitivity to source flags is stated.
- Country fixed effects absorb stable national differences; year fixed effects absorb common shocks. Remaining association is still observational.
- The report explicitly separates decoupling (resource-efficiency framing), IPM evidence, and policy recommendations.

## Outputs

Deliver raw and processed data, validation and invocation logs, machine-readable statistics, a reproducible analysis script, and a static GitHub Pages report.
