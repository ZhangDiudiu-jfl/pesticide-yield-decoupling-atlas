# 减量与增产之间：全球农药投入、谷物单产与国别脱钩（1990–2024）

一个面向 **资源利用与植物保护** 专业的 AI4S 数据分析与可视化项目。项目以陈淑宁等（2026，《植物保护》）的全球农药强度—谷物单产研究为直接文献基线，把 FAOSTAT Pesticides Use（RP）与 Crops and Livestock Products（QCL）的国家—年份数据连接起来，并增加农药类别结构、五年窗口脱钩分类、双向固定效应与报告口径敏感性分析。

在线报告位于仓库的 `docs/`，可直接部署为 GitHub Pages 项目站点。

- **在线报告：** https://zhangdiudiu-jfl.github.io/pesticide-yield-decoupling-atlas/
- **GitHub 仓库：** https://github.com/ZhangDiudiu-jfl/pesticide-yield-decoupling-atlas

## 核心发现

1. **报告总量继续增长，但结构已经变化。** 可报告农药折百质量从 2000 年 2.18 Mt 增至 2024 年 3.68 Mt，增长 69.3%，报告经济体从 209 个变为 208 个。2024 年除草剂、杀菌剂与杀细菌剂、杀虫剂和其他类别分别占 50.4%、23.9%、20.9% 和 4.8%。
2. **固定样本中，强度增长快于单产。** 在 35 年均有观测的 131 国固定面板中，2000–2024 年总折百质量增加 71.9%，中位用药强度增加 108.6%，中位谷物单产增加 34.9%。
3. **减量增产确实出现，但不是普遍路径。** 比较 2000–2004 与 2020–2024 的五年均值，在 160 个国家中，34 个“减量增产”、25 个“相对脱钩”、79 个“投入同步增长”、11 个“双降”、11 个“增产未实现”。中国属于“减量增产”（强度约 −3.8%，单产约 +30.3%）。
4. **跨国相关不能直接读成国内因果斜率。** 2024 年横截面的强度—单产 Spearman ρ = 0.43，原始对数相关 r = 0.51；控制国家和年份固定效应后，全样本条件弹性 β = 0.16（95% CI −0.01～0.33），组内 R² 仅 0.5%。仅取官方来源的敏感性分析得到 β = 0.73（95% CI 0.42～1.05），说明 FAO 来源标记会实质影响结果。

这些结果描述已报告投入、产出与统计关联，不估计农药对单产的因果效应，也不把折百质量当作毒性或生态风险。

## 科研问题与文献基线

**问题：** 当谷物单产继续提高时，农药使用强度是否同步上升，还是出现了减量增产与相对脱钩？

- 陈淑宁、任宗杰、闫晓静、张帅、袁会珠（2026）使用 FAOSTAT 1990–2023 年数据，从全球总量、强度、区域差异、典型国家和中国路径展开分析。本项目将其研究问题更新到 2024 年，并用固定样本、五年窗口和面板模型作方法扩展。
- Lechenet et al.（2017，*Nature Plants*）基于法国 946 个耕地农场，提供低农药使用与生产力、盈利能力可以兼容的田间证据。
- Pretty & Bharucha（2015，*Insects*）从综合病虫害管理与可持续集约化角度，说明减量需要监测、生态调控、农民参与和多措施组合。

完整文献卡片和来源链接见在线报告“证据”章节。

## 自建 SKILL 与工作流

自建 SKILL 位于 [`skills/pesticide-yield-decoupling/SKILL.md`](skills/pesticide-yield-decoupling/SKILL.md)，规定输入契约、缺失与来源标记处理、固定样本、脱钩分类、固定效应模型、质量门槛和输出格式；解释边界见 [`references/interpretation.md`](skills/pesticide-yield-decoupling/references/interpretation.md)。

```mermaid
flowchart LR
  A[FAOSTAT RP + QCL 原始快照] --> B[fetch：保存 URL、过滤条件、SHA-256]
  B --> C[自建 SKILL：validate_panel.mjs]
  C --> D[analyze：结构、脱钩、双向固定效应]
  D --> E[独立 QA：不变量核对]
  E --> F[build：静态 Pages]
  F --> G[文件、浏览器、移动端 QA]
```

`analysis/02_analyze.mjs` 实际导入并调用 SKILL 中的 `validatePanel()`；调用轨迹见 [`workflow/invocation-log.json`](workflow/invocation-log.json)，机器可读的门槛结果见 `workflow/panel-qa.json`、`workflow/analysis-qa.json`、`workflow/site-qa.json` 和 `workflow/browser-qa.json`。

## 数据与样本

- **RP 农药使用**：利用 FAOSTAT 官方 Pesticides Use 智能数据集提取总量、除草剂、杀菌剂与杀细菌剂、杀虫剂等 7 个类别文件；原始响应保持不变。
- **QCL 谷物单产**：从 FAOSTAT 官方全量 normalized bulk 中流式筛选 `Cereals, primary`（item 1717）和 `Yield`（element 5412，kg/ha），原全量文件不入库，只保留逐行筛选快照及元数据。
- **连接**：按 M49 与年份内连接，正值强度与正值单产进入分析。QCL 中标注为 China 的 area code 351 与 RP 的 China, mainland（M49 156）做了显式代码协调，原始文件未修改。
- **面板**：5,749 个国家—年份、178 个国家或地区，1990–2024；其中 131 国 × 35 年 = 4,585 行为固定面板。
- **主比较定义**：2000–2004 与 2020–2024 两个五年均值，每个窗口至少 3 年有效观测，共 160 国。
- **固定效应模型**：`ln(农药 kg/ha) = β ln(谷物单产 kg/ha) + 国家固定效应 + 年份固定效应 + 误差`，交替投影去除双向固定效应，按国家聚类标准误。

FAOSTAT 的 RP 记录包含官方值、估计值、代理机构插补值与外部机构值；这些标记保存在处理后 CSV，并进入敏感性分析。成分分析只在同一年中总量与三类主要类别共同报告的 197 个经济体上计算，其他类别为总量减去三类后的残差。

## 复现

环境：Node.js ≥ 20；抓取 QCL 时另需系统 `tar` 解压 ZIP。分析、统计、页面生成与文件验证没有第三方运行时依赖。

```bash
node analysis/01_fetch_data.mjs 2026-12-16
node analysis/02_analyze.mjs
node analysis/03_validate.mjs
node analysis/04_build_site.mjs
node analysis/05_validate_site.mjs
node analysis/serve_site.mjs
```

最后一条命令在 `http://127.0.0.1:4173/` 预览静态报告。`npm run pipeline` 可重跑分析、验证与构建；`npm run fetch -- --refresh` 可重新下载官方数据。报告日期由参数固定，以保持证据快照可追踪。

## 仓库结构

```text
analysis/01_fetch_data.mjs       官方数据抓取与快照元数据
analysis/02_analyze.mjs          SKILL 调用、统计分析、处理表与网页数据
analysis/03_validate.mjs         独立不变量核对
analysis/04_build_site.mjs       静态数据嵌入与下载文件构建
analysis/05_validate_site.mjs    页面绑定、路径与数据一致性检查
skills/pesticide-yield-decoupling 自建可复用工作流
data/raw/                        版本冻结原始快照与元数据
data/processed/                  清洗后面板与 analysis.json
workflow/                        SKILL 调用与 QA 日志
docs/                            GitHub Pages 静态网站
```

## 解释边界

- 折百质量不等于毒性、环境风险、残留水平或田间防效。
- 固定效应只吸收不随时间变化的国家差异和共同年份冲击，不能排除时变遗漏变量。
- 国家统计值混合不同作物、农场和生态系统，不能直接转化为具体农药处方。
- 报告制度与代理指标影响结论；官方值子样本的弹性与全样本不同，必须并列呈现。
- 本文是观测性资源效率审计；田间减量保产需要试验、农民田间学校、抗性治理和生态监测证据共同支持。

## 数据引用与许可

FAO. FAOSTAT: Pesticides Use (RP) and Crops and Livestock Products (QCL), accessed 2026-12-16. Licences: CC BY 4.0. 本仓库代码使用 MIT License；FAO 原始数据保留其 CC BY 4.0 许可与引用要求。
