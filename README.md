# SoulReel

> **开源、模型无关的叙事世界模拟器（World Creator）与单元剧剧本制片工作台**
> *Define the world rules and character souls. Let independent subagents clash under a Master Director. Cut, retake, and export straight to theater & AI video pipelines.*

[![Status: M0 Design Ready for Review](https://img.shields.io/badge/status-M0_design_review-d98a2b)](#项目当前状态)
[![License: MIT](https://img.shields.io/badge/code_license-MIT-1e3a5f)](LICENSE)
[![World Assets: CC--BY--4.0](https://img.shields.io/badge/pilot_world-CC--BY--4.0-2b8cbe)](worlds/lighthouse-bistro/world.yaml)

---

## 项目当前状态

- **当前阶段**：**`M0 架构设计与试播集黄金样片待人工评审`（Design Draft v0.2，尚未开始编写运行代码）**。
- **评审入口**：请从 **[`docs/review-checklist.md`](docs/review-checklist.md)** 开始审阅架构取舍、黄金样片与待拍板确认项。

---

## 为什么做 SoulReel？

用大模型写长篇连载小说极易陷入“状态爆炸、人物越聊越同质化、全知视角接话毫无戏剧张力”的泥潭。

**SoulReel** 选择从戏剧结构最扎实、最适配 AI 视频时代一致性要求的**单元剧（Episodic Boxed-World Sitcom / Drama）**切入——就像《海绵宝宝》《熊出没》《猫和老鼠》那样：**固定的 2～4 个常驻地标 + 3～4 个性格缺陷鲜明的核心角色 + 单集独立关卡事件 + 集末弹性复位**。

### 核心特性设计

- **独立角色灵魂与四级视野隔离（4-Tier Fog of War）**：每个角色由装载专属 `SOUL.md` 的独立 Subagent 驱动。严格隔离跨场景事件、私有内心 OS（`inner_thought`）与**同场景角落耳语（`whisper`，同场旁人仅见动作掩码 `public_mask`）**，让误会、脑补与戏剧反讽自然涌现。
- **总导演微拍调度 + 暗递潜台词（`director_cue`）**：总导演一次编排 `1..3` 步微拍轮转，减少近半无效串行调用，并通过私密耳语与节拍禁令防止多 Agent“礼貌开会”。
- **尝试与裁决两阶段分离（Two-Phase Rule Arbiter）**：普通拌嘴免调裁判；涉及物理/规则变更时，角色仅输出「尝试动作」，由 `RuleArbiter` 依据世界铁律裁决 `success / partial / backfire（喜剧反噬） / blocked`，彻底消灭“台词先演成功、裁决后判失败”的穿帮。
- **三段式缓存友好前缀（`S / H / D` Layout）**：严格分离静态前缀（`S`）、单调亲历历史（`H`）与尾部瞬态状态/动态世界书（`D`），最大化命中各厂商 Prefix Prompt Caching。
- **随时喊“卡”与非破坏性重拍（Take DAG）**：静态世界设定（YAML + Markdown）运行期严格只读；推演写入追加式 `ledger.jsonl`，支持从任意回合注入导演批注 `fork` 出 `Take A / Take B` 对照审片。
- **标准 `Script IR` 与单文件静态剧场透视页**：一键导出零依赖单文件 `theater.html`，支持切换「观众纯净模式」、「X-Ray 内心 OS / 导演耳语透视模式」与「单角色局内视野滤镜」，后续无缝桥接分镜生产包（`storyboard.json`）与代码化/AI 视频管线。

---

## 文档与示范资产导航

### 1. 架构与工程规范
- **[`PLAN.md`](PLAN.md)**：总体愿景、六条核心架构准则、分层架构图与 M0～M4 路线图
- **[`docs/review-checklist.md`](docs/review-checklist.md)**：**M0 人工评审指南与四项决策确认单**
- **[`docs/architecture.md`](docs/architecture.md)**：Ports & Adapters 依赖边界、微拍与两阶段裁决状态机、四级视野过滤真值表、`S/H/D` 缓存契约、Take 分支存储与 M1 工作包拆解
- **[`docs/data-contracts.md`](docs/data-contracts.md)**：`world.yaml`、`*.soul.md`、`lorebook/*.yaml`、`episode.yaml`、运行时结构化 I/O 与 `Script IR v0.2` Schema
- **[`docs/viewer-and-workbench.md`](docs/viewer-and-workbench.md)**：Phase A 单文件静态剧场透视页与 Phase B 本地交互导演台方案
- **[`AGENTS.md`](AGENTS.md)**：工程红线、密钥零落盘、通道隔离与四态验证纪律

### 2. 原创示范世界提案：《雾港7号灯塔餐吧》（`worlds/lighthouse-bistro/`）
- **[`world.yaml`](worlds/lighthouse-bistro/world.yaml)**：世界圣经、3 个常驻场景与 4 条物理/喜剧铁律
- **[`lorebook/bistro-lore.yaml`](worlds/lighthouse-bistro/lorebook/bistro-lore.yaml)**：常驻经营背景与动态触发世界书词条
- **核心铁三角角色灵魂（`cast/`）**：
  - [`captain_hu.soul.md`](worlds/lighthouse-bistro/cast/captain_hu.soul.md) — **胡铁锚（老胡）**：死要面子又极度抠门的前二流船长店长
  - [`chef_lin.soul.md`](worlds/lighthouse-bistro/cast/chef_lin.soul.md) — **林胡椒**：暴躁完美主义、过度脑补的主厨艺术家
  - [`apu.soul.md`](worlds/lighthouse-bistro/cast/apu.soul.md) — **阿噗**：热心过度、字面执行狂兼野生改装迷水獭学徒
- **试播集与黄金样片（`episodes/ep01/`）**：
  - [`episode.yaml`](worlds/lighthouse-bistro/episodes/ep01/episode.yaml) — 第 1 集《金船锚神秘暗访日》完整五拍关卡蓝图
  - **[`golden-sample/beat-02-preview.md`](worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md)** — **Beat 2 舞台剧本与 X-Ray 内心透视可读样片**
  - [`golden-sample/beat-02.script.ir.json`](worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json) — 对应的标准 `Script IR v0.2` 契约基准文件

---

## 开源协议

- 引擎框架与工具代码采用 **[MIT License](LICENSE)**。
- `worlds/lighthouse-bistro/` 下的原创示范世界设定与剧本样片默认采用 **CC-BY-4.0**（待 M0 评审最终确认）。
