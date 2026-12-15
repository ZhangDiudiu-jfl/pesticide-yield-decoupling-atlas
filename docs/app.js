/* global PESTICIDE_DATA */
(() => {
  "use strict";

  const D = window.PESTICIDE_DATA;
  if (!D) {
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:1rem;background:#fee">数据文件未加载。</p>');
    return;
  }

  const NS = "http://www.w3.org/2000/svg";
  const COLORS = {
    herbicides: "#c8ed72",
    fungicides_bactericides: "#f5c563",
    insecticides: "#e96c4c",
    other: "#73938a",
    intensity: "#248d7b",
    yield: "#d99728",
    absolute: "#198e77",
    relative: "#8bbd3e",
    coupled: "#dda134",
    decline: "#6f88a8",
    tradeoff: "#dc6245",
  };
  const CLASS_ORDER = ["herbicides", "fungicides_bactericides", "insecticides", "other"];
  const CLASS_LABELS = D.massAndComposition.labels;
  const REGIME_META = {
    "absolute-decoupling": { label: "减量增产", color: COLORS.absolute },
    "relative-decoupling": { label: "相对脱钩", color: COLORS.relative },
    "coupled-growth": { label: "投入同步增长", color: COLORS.coupled },
    "both-decline": { label: "双降", color: COLORS.decline },
    tradeoff: { label: "增产未实现", color: COLORS.tradeoff },
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const fmt = (value, digits = 1) => Number(value).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const signed = (value, digits = 1) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${fmt(Math.abs(value), digits)}%`;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const sum = (rows, getter) => rows.reduce((total, row) => total + getter(row), 0);

  function svgEl(tag, attrs = {}, text = null) {
    const el = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value != null) el.setAttribute(key, String(value));
    }
    if (text != null) el.textContent = text;
    return el;
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function tooltipHtml(title, rows, note = null) {
    return `<b>${title}</b>${rows.map(([label, value]) => `<div class="tip-row"><span>${label}</span><span>${value}</span></div>`).join("")}${note ? `<p class="tip-note">${note}</p>` : ""}`;
  }

  function showTooltip(tooltip, wrap, event, html) {
    tooltip.innerHTML = html;
    tooltip.hidden = false;
    const rect = wrap.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    tooltip.style.left = `${clamp(x + 16, 8, Math.max(8, rect.width - width - 8))}px`;
    tooltip.style.top = `${clamp(y - height - 12, 8, Math.max(8, rect.height - height - 8))}px`;
  }

  function hideTooltip(tooltip) {
    tooltip.hidden = true;
  }

  // Populate every headline from the processed analysis JSON.
  const latestComp = D.massAndComposition.latest;
  const shares = latestComp.shares;
  const fe = D.association.allFlags;
  const feOfficial = D.association.officialOnlySensitivity;
  const regime = Object.fromEntries(D.decoupling.regimeSummary.map((row) => [row.regime, row]));
  const china = D.highlightCountries.find((row) => row.m49 === 156);
  const stats = {
    panelCountries: D.coverage.countries.toLocaleString("zh-CN"),
    panelRows: D.coverage.panelRows.toLocaleString("zh-CN"),
    fixedCountries: D.coverage.fixedPanelCountries.toLocaleString("zh-CN"),
    massMt: fmt(D.massAndComposition.reportedMass.latestTonnes / 1e6, 2),
    massGrowth: fmt(D.massAndComposition.reportedMass.growthPct, 1),
    massGrowthSigned: signed(D.massAndComposition.reportedMass.growthPct, 1),
    baseEconomies: D.massAndComposition.reportedMass.baselineEconomies,
    latestEconomies: D.massAndComposition.reportedMass.latestEconomies,
    baselineMass: fmt(D.massAndComposition.reportedMass.baselineTonnes / 1e6, 2),
    latestMass: fmt(D.massAndComposition.reportedMass.latestTonnes / 1e6, 2),
    herbicideShare: fmt(shares.herbicides * 100, 1),
    herbicideSharePct: `${fmt(shares.herbicides * 100, 1)}%`,
    fungicideSharePct: `${fmt(shares.fungicides_bactericides * 100, 1)}%`,
    insecticideSharePct: `${fmt(shares.insecticides * 100, 1)}%`,
    compositionEconomies: latestComp.economies.toLocaleString("zh-CN"),
    absoluteCountries: regime["absolute-decoupling"].countries,
    decouplingCountries: D.decoupling.countries,
    feBeta: fmt(fe.beta, 2),
    feCI: `${fmt(fe.ci95[0], 2).replace("-", "−")}～${fmt(fe.ci95[1], 2)}`,
    withinR2: `${fmt(fe.withinR2 * 100, 1)}%`,
    officialShare: `${fmt(D.quality.officialValueShare * 100, 1)}%`,
    fixedMassChange: fmt(D.fixedPanelChange.totalTonnesPct, 1),
    fixedIntensityChange: fmt(D.fixedPanelChange.medianIntensityPct, 1),
    fixedYieldChange: fmt(D.fixedPanelChange.medianYieldPct, 1),
    fixedIntensityChangeSigned: signed(D.fixedPanelChange.medianIntensityPct, 1),
    fixedYieldChangeSigned: signed(D.fixedPanelChange.medianYieldPct, 1),
    latestRho: fmt(D.association.latestCrossSection.spearmanRho, 2),
    rawPearson: fmt(D.association.rawPearsonLogs, 2),
    yearCorrelation: fmt(D.association.yearDemeanedCorrelation, 2),
    officialBeta: fmt(feOfficial.beta, 3),
    feN: fe.n.toLocaleString("zh-CN"),
    officialN: feOfficial.n.toLocaleString("zh-CN"),
    scatterOutside: D.decoupling.outsidePlot,
    absCount: regime["absolute-decoupling"].countries,
    relCount: regime["relative-decoupling"].countries,
    coupledCount: regime["coupled-growth"].countries,
    bothDeclineCount: regime["both-decline"].countries,
    tradeoffCount: regime.tradeoff.countries,
  };
  if (china?.change) {
    Object.assign(stats, {
      chinaP: signed(china.change.pesticideChangePct, 1),
      chinaY: signed(china.change.yieldChangePct, 1),
      chinaBaseP: fmt(china.change.baselineIntensity, 2),
      chinaEndP: fmt(china.change.endIntensity, 2),
      chinaBaseY: fmt(china.change.baselineYield / 1000, 2),
      chinaEndY: fmt(china.change.endYield / 1000, 2),
    });
  }
  for (const el of $$('[data-stat]')) {
    const value = stats[el.dataset.stat];
    if (value != null) el.textContent = value;
  }

  // Hero composition bar and small finding bar.
  const heroStack = $("#heroStack");
  const heroLegend = $("#heroLegend");
  CLASS_ORDER.forEach((key, index) => {
    const percent = shares[key] * 100;
    const bar = document.createElement("span");
    bar.style.width = `${percent}%`;
    bar.style.background = COLORS[key];
    bar.style.animationDelay = `${index * 90}ms`;
    bar.title = `${CLASS_LABELS[key]} ${fmt(percent, 1)}%`;
    heroStack.append(bar);
    const item = document.createElement("div");
    item.innerHTML = `<i style="background:${COLORS[key]}"></i><span>${CLASS_LABELS[key]}</span><b>${fmt(percent, 1)}%</b>`;
    heroLegend.append(item);
  });
  const mini = $("#miniComposition");
  CLASS_ORDER.forEach((key) => {
    const span = document.createElement("span");
    span.style.width = `${shares[key] * 100}%`;
    span.style.background = COLORS[key];
    mini.append(span);
  });

  // -------------------- Mass & composition stacked bars --------------------
  const massChart = $("#massChart");
  const massWrap = massChart.parentElement;
  const massTooltip = $("#massTooltip");
  let massMode = "mass";

  function drawMassChart() {
    clear(massChart);
    const W = 920;
    const H = 430;
    const margin = { left: 64, right: 18, top: 20, bottom: 54 };
    const innerW = W - margin.left - margin.right;
    const innerH = H - margin.top - margin.bottom;
    const rows = D.massAndComposition.composition;
    const maxMass = Math.max(...rows.map((row) => row.totalTonnes));
    const yMax = massMode === "mass" ? Math.ceil(maxMass / 1e6) * 1e6 : 1;
    const labels = massMode === "mass"
      ? Array.from({ length: Math.round(yMax / 1e6) + 1 }, (_, i) => ({ value: i * 1e6, label: String(i) }))
      : [0, 0.25, 0.5, 0.75, 1].map((value) => ({ value, label: `${value * 100}%` }));
    const left = margin.left;
    const top = margin.top;
    const bottom = top + innerH;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "presentation" });
    svg.style.color = "#f5f5e9";

    for (const tick of labels) {
      const y = bottom - (tick.value / yMax) * innerH;
      svg.append(svgEl("line", { x1: left, x2: left + innerW, y1: y, y2: y, class: tick.value === 0 ? "zero-line" : "grid-line" }));
      svg.append(svgEl("text", { x: left - 10, y: y + 4, "text-anchor": "end", class: "tick-label" }, tick.label));
    }
    svg.append(svgEl("text", { x: 16, y: top + innerH / 2, transform: `rotate(-90 16 ${top + innerH / 2})`, "text-anchor": "middle", class: "axis-label" }, massMode === "mass" ? "折百质量（Mt）" : "占当年总量比例"));

    const band = innerW / rows.length;
    const barWidth = Math.max(8, band * 0.68);
    rows.forEach((row, index) => {
      const xCenter = left + band * (index + 0.5);
      const x = xCenter - barWidth / 2;
      let cumulative = 0;
      const group = svgEl("g", { class: "bar-column" });
      for (const key of CLASS_ORDER) {
        const value = massMode === "mass" ? row.tonnes[key] : row.tonnes[key] / row.totalTonnes;
        const height = (value / yMax) * innerH;
        const y = bottom - ((cumulative + value) / yMax) * innerH;
        group.append(svgEl("rect", { x, y, width: barWidth, height: Math.max(0, height), fill: COLORS[key], class: "bar-segment", rx: barWidth > 12 ? 1 : 0 }));
        cumulative += value;
      }
      const hit = svgEl("rect", { x: left + band * index, y: top, width: band, height: innerH, fill: "transparent", tabindex: "0", role: "button" });
      hit.setAttribute("aria-label", `${row.year} 年，总量 ${fmt(row.totalTonnes / 1e6, 2)} 百万吨`);
      const show = (event) => {
        const html = tooltipHtml(
          `${row.year} · ${row.economies} 个经济体`,
          [
            ...CLASS_ORDER.map((key) => [CLASS_LABELS[key], `${fmt(row.tonnes[key] / 1e6, 2)} Mt · ${fmt(row.shares[key] * 100, 1)}%`]),
            ["合计", `${fmt(row.totalTonnes / 1e6, 2)} Mt`],
          ],
          "其他类别为总量减去三类主要类别的残差。",
        );
        showTooltip(massTooltip, massWrap, event, html);
      };
      hit.addEventListener("pointermove", show);
      hit.addEventListener("pointerenter", show);
      hit.addEventListener("pointerleave", () => hideTooltip(massTooltip));
      hit.addEventListener("focus", () => {
        const rect = massWrap.getBoundingClientRect();
        show({ clientX: rect.left + rect.width * (xCenter / W), clientY: rect.top + rect.height * 0.35 });
      });
      hit.addEventListener("blur", () => hideTooltip(massTooltip));
      group.append(hit);
      svg.append(group);
    });

    const xTicks = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024];
    for (const year of xTicks) {
      const index = year - 1990;
      const x = left + band * (index + 0.5);
      svg.append(svgEl("line", { x1: x, x2: x, y1: bottom, y2: bottom + 5, stroke: "currentColor", opacity: 0.4 }));
      svg.append(svgEl("text", { x, y: bottom + 24, "text-anchor": "middle", class: "tick-label" }, year));
    }
    svg.append(svgEl("text", { x: left + innerW / 2, y: H - 8, "text-anchor": "middle", class: "axis-label" }, "年份"));
    massChart.append(svg);
  }

  for (const button of $$('[data-mass-mode]')) {
    button.addEventListener("click", () => {
      massMode = button.dataset.massMode;
      $$('[data-mass-mode]').forEach((item) => item.classList.toggle("active", item === button));
      drawMassChart();
    });
  }

  // -------------------- Fixed-panel indexed trajectory --------------------
  function drawTrajectory() {
    const container = $("#trajectoryChart");
    const wrap = container.parentElement;
    const tooltip = $("#trajectoryTooltip");
    clear(container);
    const W = 800;
    const H = 420;
    const margin = { left: 58, right: 54, top: 28, bottom: 50 };
    const innerW = W - margin.left - margin.right;
    const innerH = H - margin.top - margin.bottom;
    const base = D.coverage.fixedPanel.find((row) => row.year === 2000);
    const data = D.coverage.fixedPanel.map((row) => ({
      year: row.year,
      intensity: (row.medianIntensity / base.medianIntensity) * 100,
      yield: (row.medianYield / base.medianYield) * 100,
    }));
    const values = data.flatMap((row) => [row.intensity, row.yield]);
    const yMin = Math.floor((Math.min(...values) - 8) / 25) * 25;
    const yMax = Math.ceil((Math.max(...values) + 8) / 25) * 25;
    const x = (year) => margin.left + ((year - 1990) / 34) * innerW;
    const y = (value) => margin.top + innerH - ((value - yMin) / (yMax - yMin)) * innerH;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "presentation" });
    svg.style.color = "#153a31";
    for (let value = yMin; value <= yMax; value += 25) {
      svg.append(svgEl("line", { x1: margin.left, x2: W - margin.right, y1: y(value), y2: y(value), class: value === 100 ? "zero-line" : "grid-line" }));
      svg.append(svgEl("text", { x: margin.left - 10, y: y(value) + 4, "text-anchor": "end", class: "tick-label" }, value));
    }
    svg.append(svgEl("text", { x: 15, y: margin.top + innerH / 2, transform: `rotate(-90 15 ${margin.top + innerH / 2})`, "text-anchor": "middle", class: "axis-label" }, "指数（2000 = 100）"));
    for (const year of [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024]) {
      svg.append(svgEl("text", { x: x(year), y: H - 22, "text-anchor": "middle", class: "tick-label" }, year));
    }
    const drawSeries = (key, color, label) => {
      const path = data.map((row, i) => `${i === 0 ? "M" : "L"}${x(row.year).toFixed(1)},${y(row[key]).toFixed(1)}`).join(" ");
      svg.append(svgEl("path", { d: path, fill: "none", stroke: color, "stroke-width": 4, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      const last = data[data.length - 1];
      svg.append(svgEl("circle", { cx: x(last.year), cy: y(last[key]), r: 5, fill: color, stroke: "#fffdf7", "stroke-width": 3 }));
      svg.append(svgEl("text", { x: x(last.year) + 10, y: y(last[key]) + 4, fill: color, "font-size": 12, "font-weight": 700 }, `${label} ${fmt(last[key], 1)}`));
    };
    drawSeries("intensity", COLORS.intensity, "强度");
    drawSeries("yield", COLORS.yield, "单产");

    const guide = svgEl("line", { y1: margin.top, y2: margin.top + innerH, stroke: "#153a31", "stroke-width": 1, opacity: 0, "stroke-dasharray": "3 4" });
    const dotI = svgEl("circle", { r: 6, fill: COLORS.intensity, stroke: "#fff", "stroke-width": 3, opacity: 0 });
    const dotY = svgEl("circle", { r: 6, fill: COLORS.yield, stroke: "#fff", "stroke-width": 3, opacity: 0 });
    svg.append(guide, dotI, dotY);
    const overlay = svgEl("rect", { x: margin.left, y: margin.top, width: innerW, height: innerH, fill: "transparent" });
    overlay.addEventListener("pointermove", (event) => {
      const rect = svg.getBoundingClientRect();
      const localX = ((event.clientX - rect.left) / rect.width) * W;
      const year = clamp(Math.round(1990 + ((localX - margin.left) / innerW) * 34), 1990, 2024);
      const row = data.find((item) => item.year === year);
      guide.setAttribute("x1", x(year));
      guide.setAttribute("x2", x(year));
      guide.setAttribute("opacity", 0.35);
      dotI.setAttribute("cx", x(year));
      dotI.setAttribute("cy", y(row.intensity));
      dotI.setAttribute("opacity", 1);
      dotY.setAttribute("cx", x(year));
      dotY.setAttribute("cy", y(row.yield));
      dotY.setAttribute("opacity", 1);
      showTooltip(tooltip, wrap, event, tooltipHtml(`${year} · 131 国固定面板`, [
        ["中位用药强度指数", fmt(row.intensity, 1)],
        ["中位谷物单产指数", fmt(row.yield, 1)],
      ]));
    });
    overlay.addEventListener("pointerleave", () => {
      guide.setAttribute("opacity", 0);
      dotI.setAttribute("opacity", 0);
      dotY.setAttribute("opacity", 0);
      hideTooltip(tooltip);
    });
    svg.append(overlay);
    container.append(svg);
  }

  // -------------------- Country lens --------------------
  const countryChips = $("#countryChips");
  let activeCountry = 156;
  function drawCountry(country) {
    activeCountry = country.m49;
    $$("button", countryChips).forEach((button) => button.classList.toggle("active", Number(button.dataset.m49) === country.m49));
    const container = $("#countryChart");
    const wrap = container.parentElement;
    const tooltip = $("#countryTooltip");
    clear(container);
    const W = 820;
    const H = 370;
    const margin = { left: 58, right: 28, top: 24, bottom: 48 };
    const innerW = W - margin.left - margin.right;
    const innerH = H - margin.top - margin.bottom;
    const data = country.series.filter((row) => row.intensityIndex != null && row.yieldIndex != null);
    const all = data.flatMap((row) => [row.intensityIndex, row.yieldIndex]);
    const yMin = Math.max(0, Math.floor((Math.min(...all) - 8) / 25) * 25);
    const yMax = Math.ceil((Math.max(...all) + 8) / 25) * 25;
    const yearMin = data[0].year;
    const yearMax = data[data.length - 1].year;
    const x = (year) => margin.left + ((year - yearMin) / Math.max(1, yearMax - yearMin)) * innerW;
    const y = (value) => margin.top + innerH - ((value - yMin) / (yMax - yMin)) * innerH;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "presentation" });
    svg.style.color = "#153a31";
    for (let value = yMin; value <= yMax; value += 50) {
      svg.append(svgEl("line", { x1: margin.left, x2: W - margin.right, y1: y(value), y2: y(value), class: value === 100 ? "zero-line" : "grid-line" }));
      svg.append(svgEl("text", { x: margin.left - 9, y: y(value) + 4, "text-anchor": "end", class: "tick-label" }, value));
    }
    for (const year of [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024].filter((v) => v >= yearMin && v <= yearMax)) {
      svg.append(svgEl("text", { x: x(year), y: H - 20, "text-anchor": "middle", class: "tick-label" }, year));
    }
    for (const [key, color, label] of [["intensityIndex", COLORS.intensity, "用药强度"], ["yieldIndex", COLORS.yield, "谷物单产"]]) {
      const path = data.map((row, i) => `${i === 0 ? "M" : "L"}${x(row.year).toFixed(1)},${y(row[key]).toFixed(1)}`).join(" ");
      svg.append(svgEl("path", { d: path, fill: "none", stroke: color, "stroke-width": 3.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      const last = data[data.length - 1];
      svg.append(svgEl("circle", { cx: x(last.year), cy: y(last[key]), r: 4.5, fill: color, stroke: "#fff", "stroke-width": 2.5 }));
      svg.append(svgEl("text", { x: x(last.year) + 8, y: y(last[key]) + 4, fill: color, "font-size": 11, "font-weight": 700 }, label));
    }
    const guide = svgEl("line", { y1: margin.top, y2: margin.top + innerH, stroke: "#153a31", "stroke-width": 1, opacity: 0, "stroke-dasharray": "3 4" });
    const overlay = svgEl("rect", { x: margin.left, y: margin.top, width: innerW, height: innerH, fill: "transparent" });
    svg.append(guide, overlay);
    overlay.addEventListener("pointermove", (event) => {
      const rect = svg.getBoundingClientRect();
      const localX = ((event.clientX - rect.left) / rect.width) * W;
      const year = clamp(Math.round(yearMin + ((localX - margin.left) / innerW) * (yearMax - yearMin)), yearMin, yearMax);
      const row = data.find((item) => item.year === year);
      if (!row) return;
      guide.setAttribute("x1", x(year));
      guide.setAttribute("x2", x(year));
      guide.setAttribute("opacity", 0.35);
      showTooltip(tooltip, wrap, event, tooltipHtml(`${country.countryZh} · ${year}`, [
        ["用药强度", `${fmt(row.intensity, 2)} kg/ha`],
        ["谷物单产", `${fmt(row.yieldKgHa, 0)} kg/ha`],
        ["强度指数", fmt(row.intensityIndex, 1)],
        ["单产指数", fmt(row.yieldIndex, 1)],
      ]));
    });
    overlay.addEventListener("pointerleave", () => {
      guide.setAttribute("opacity", 0);
      hideTooltip(tooltip);
    });
    container.append(svg);

    const change = country.change;
    const readout = $("#countryReadout");
    readout.innerHTML = change
      ? `<div class="readout-country">${country.countryZh}</div><span class="readout-regime" style="background:${REGIME_META[change.regime].color};color:${change.regime === "absolute-decoupling" ? "#fff" : "#153a31"}">${change.label}</span><div class="readout-metrics"><div><span>用药强度变化</span><b>${signed(change.pesticideChangePct)}</b></div><div><span>谷物单产变化</span><b>${signed(change.yieldChangePct)}</b></div><div><span>2000–04 强度</span><b>${fmt(change.baselineIntensity, 2)} kg/ha</b></div><div><span>2020–24 强度</span><b>${fmt(change.endIntensity, 2)} kg/ha</b></div></div><p>图中两条线以 2000 年为 100，便于比较同一国家投入强度与产出路径。上方读数为 2000–2004 与 2020–2024 的五年均值变化。</p>`
      : `<div class="readout-country">${country.countryZh}</div><p>该国的端点窗口观测不足，未进入 160 国脱钩分类。</p>`;
  }

  D.highlightCountries.forEach((country) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.m49 = country.m49;
    button.textContent = country.countryZh;
    button.addEventListener("click", () => drawCountry(country));
    countryChips.append(button);
  });

  // -------------------- Decoupling scatter --------------------
  let activeRegime = "all";
  function drawScatter() {
    const container = $("#scatterChart");
    const wrap = container.parentElement;
    const tooltip = $("#scatterTooltip");
    clear(container);
    const clip = D.decoupling.plotClip;
    const W = 900;
    const H = 560;
    const margin = { left: 72, right: 26, top: 28, bottom: 68 };
    const innerW = W - margin.left - margin.right;
    const innerH = H - margin.top - margin.bottom;
    const x = (value) => margin.left + ((value - clip.pesticideMin) / (clip.pesticideMax - clip.pesticideMin)) * innerW;
    const y = (value) => margin.top + innerH - ((value - clip.yieldMin) / (clip.yieldMax - clip.yieldMin)) * innerH;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "presentation" });
    svg.style.color = "#153a31";

    const x0 = x(0);
    const y0 = y(0);
    svg.append(svgEl("rect", { x: margin.left, y: margin.top, width: x0 - margin.left, height: y0 - margin.top, fill: "#d9eed0", opacity: 0.48 }));
    svg.append(svgEl("rect", { x: x0, y: margin.top, width: margin.left + innerW - x0, height: y0 - margin.top, fill: "#f8e8bd", opacity: 0.45 }));
    svg.append(svgEl("rect", { x: margin.left, y: y0, width: x0 - margin.left, height: margin.top + innerH - y0, fill: "#dce5ee", opacity: 0.45 }));
    svg.append(svgEl("rect", { x: x0, y: y0, width: margin.left + innerW - x0, height: margin.top + innerH - y0, fill: "#f4d9cf", opacity: 0.44 }));
    svg.append(svgEl("text", { x: margin.left + 14, y: margin.top + 22, class: "quadrant-label" }, "减量增产"));
    svg.append(svgEl("text", { x: margin.left + innerW - 14, y: margin.top + 22, "text-anchor": "end", class: "quadrant-label" }, "单产与投入同向"));
    svg.append(svgEl("text", { x: margin.left + 14, y: margin.top + innerH - 14, class: "quadrant-label" }, "投入与产出均下降"));
    svg.append(svgEl("text", { x: margin.left + innerW - 14, y: margin.top + innerH - 14, "text-anchor": "end", class: "quadrant-label" }, "投入未降、单产未升"));

    const xTicks = [-100, 0, 100, 200, 300];
    const yTicks = [-100, 0, 100, 200];
    for (const tick of xTicks) {
      svg.append(svgEl("line", { x1: x(tick), x2: x(tick), y1: margin.top, y2: margin.top + innerH, class: tick === 0 ? "zero-line" : "grid-line" }));
      svg.append(svgEl("text", { x: x(tick), y: margin.top + innerH + 24, "text-anchor": "middle", class: "tick-label" }, `${tick}%`));
    }
    for (const tick of yTicks) {
      svg.append(svgEl("line", { x1: margin.left, x2: margin.left + innerW, y1: y(tick), y2: y(tick), class: tick === 0 ? "zero-line" : "grid-line" }));
      svg.append(svgEl("text", { x: margin.left - 12, y: y(tick) + 4, "text-anchor": "end", class: "tick-label" }, `${tick}%`));
    }
    svg.append(svgEl("text", { x: margin.left + innerW / 2, y: H - 14, "text-anchor": "middle", class: "axis-label" }, "用药强度变化（%）"));
    svg.append(svgEl("text", { x: 16, y: margin.top + innerH / 2, transform: `rotate(-90 16 ${margin.top + innerH / 2})`, "text-anchor": "middle", class: "axis-label" }, "谷物单产变化（%）"));

    const visible = D.decoupling.countryRows.filter((row) =>
      row.pesticideChangePct >= clip.pesticideMin && row.pesticideChangePct <= clip.pesticideMax &&
      row.yieldChangePct >= clip.yieldMin && row.yieldChangePct <= clip.yieldMax,
    );
    const pointGroup = svgEl("g");
    for (const row of visible) {
      const meta = REGIME_META[row.regime];
      const cx = x(row.pesticideChangePct);
      const cy = y(row.yieldChangePct);
      const circle = svgEl("circle", {
        cx,
        cy,
        r: row.m49 === 156 ? 8 : 5.2,
        fill: meta.color,
        opacity: row.m49 === 156 ? 1 : 0.88,
        class: `scatter-point${row.m49 === 156 ? " labeled" : ""}${activeRegime !== "all" && row.regime !== activeRegime ? " dimmed" : ""}`,
        tabindex: "0",
        role: "button",
        "aria-label": `${row.country}：强度 ${signed(row.pesticideChangePct)}，单产 ${signed(row.yieldChangePct)}`,
      });
      const show = (event) => {
        showTooltip(tooltip, wrap, event, tooltipHtml(row.countryZh || row.country, [
          ["类别", row.label],
          ["用药强度变化", signed(row.pesticideChangePct)],
          ["谷物单产变化", signed(row.yieldChangePct)],
          ["基期强度", `${fmt(row.baselineIntensity, 2)} kg/ha`],
          ["近期强度", `${fmt(row.endIntensity, 2)} kg/ha`],
        ], "窗口：2000–2004 → 2020–2024 五年均值"));
      };
      circle.addEventListener("pointerenter", show);
      circle.addEventListener("pointermove", show);
      circle.addEventListener("pointerleave", () => hideTooltip(tooltip));
      circle.addEventListener("focus", () => {
        const rect = wrap.getBoundingClientRect();
        show({ clientX: rect.left + rect.width * (cx / W), clientY: rect.top + rect.height * (cy / H) });
      });
      circle.addEventListener("blur", () => hideTooltip(tooltip));
      pointGroup.append(circle);
      if (row.m49 === 156) {
        pointGroup.append(svgEl("text", { x: cx + 12, y: cy - 9, class: "scatter-label", fill: "#153a31" }, "中国"));
      }
    }
    svg.append(pointGroup);
    container.append(svg);
  }

  function setRegime(regime) {
    activeRegime = regime;
    $$('.regime-card').forEach((card) => card.classList.toggle("active", card.dataset.regime === regime));
    drawScatter();
  }
  $$('.regime-card').forEach((card) => card.addEventListener("click", () => setRegime(card.dataset.regime)));
  $("#resetRegime").addEventListener("click", () => setRegime("all"));

  // -------------------- Fixed-effects coefficient plot --------------------
  function drawFePlot() {
    const container = $("#fePlot");
    clear(container);
    const W = 620;
    const H = 260;
    const margin = { left: 138, right: 40, top: 24, bottom: 52 };
    const innerW = W - margin.left - margin.right;
    const xMin = -0.2;
    const xMax = 1.2;
    const x = (value) => margin.left + ((value - xMin) / (xMax - xMin)) * innerW;
    const rows = [
      { label: "仅官方值", result: feOfficial, color: COLORS.herbicides, y: 78 },
      { label: "全部来源", result: fe, color: COLORS.aqua || "#68d8c4", y: 166 },
    ];
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "presentation" });
    svg.style.color = "#f5f5e9";
    for (const tick of [-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1, 1.2]) {
      svg.append(svgEl("line", { x1: x(tick), x2: x(tick), y1: margin.top, y2: H - margin.bottom, class: tick === 0 ? "zero-line" : "grid-line" }));
      svg.append(svgEl("text", { x: x(tick), y: H - margin.bottom + 22, "text-anchor": "middle", class: "tick-label" }, tick));
    }
    svg.append(svgEl("text", { x: margin.left + innerW / 2, y: H - 8, "text-anchor": "middle", class: "axis-label" }, "条件弹性 β 与 95% 置信区间"));
    for (const row of rows) {
      const ci = row.result.ci95;
      svg.append(svgEl("text", { x: margin.left - 16, y: row.y + 4, "text-anchor": "end", fill: "#f5f5e9", "font-size": 13 }, row.label));
      svg.append(svgEl("line", { x1: x(ci[0]), x2: x(ci[1]), y1: row.y, y2: row.y, stroke: row.color, "stroke-width": 5, "stroke-linecap": "round" }));
      svg.append(svgEl("line", { x1: x(ci[0]), x2: x(ci[0]), y1: row.y - 8, y2: row.y + 8, stroke: row.color, "stroke-width": 2.5 }));
      svg.append(svgEl("line", { x1: x(ci[1]), x2: x(ci[1]), y1: row.y - 8, y2: row.y + 8, stroke: row.color, "stroke-width": 2.5 }));
      svg.append(svgEl("circle", { cx: x(row.result.beta), cy: row.y, r: 8, fill: row.color, stroke: "#112f29", "stroke-width": 3 }));
      svg.append(svgEl("text", { x: x(ci[1]) + 12, y: row.y + 4, fill: row.color, "font-size": 13, "font-weight": 700 }, row.result.beta.toFixed(2)));
    }
    container.append(svg);
  }

  drawMassChart();
  drawTrajectory();
  drawCountry(D.highlightCountries.find((row) => row.m49 === 156) || D.highlightCountries[0]);
  drawScatter();
  drawFePlot();

  // Refine the country buttons' active state after the initial render.
  $$("button", countryChips).forEach((button) => button.classList.toggle("active", Number(button.dataset.m49) === activeCountry));

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("revealed");
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.08, rootMargin: "0px 0px -40px 0px" });
  $$('[data-reveal]').forEach((el, index) => {
    el.style.transitionDelay = `${Math.min(index % 5, 4) * 45}ms`;
    observer.observe(el);
  });

  // Make the top navigation useful without adding a mobile menu dependency.
  const sections = $$('main section[id]');
  const navLinks = $$('.nav-links a[href^="#"]');
  const navObserver = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    navLinks.forEach((link) => link.classList.toggle("is-current", link.getAttribute("href") === `#${visible.target.id}`));
  }, { rootMargin: "-25% 0px -60% 0px", threshold: [0.05, 0.2, 0.5] });
  sections.forEach((section) => navObserver.observe(section));
})();
