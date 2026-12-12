# SoulReel

> **开源、模型无关的叙事世界模型（Narrative World Model）与多视角单元剧制片工作台**
> *One World Truth, Arbitrary Narrative Lenses — Simulate a grounded pocket world once, freely switch to any protagonist, rival, or bystander perspective, and export straight to theater & AI video pipelines.*

[![Status: M0 Architecture v0.3 Ready for Review](https://img.shields.io/badge/status-M0_v0.3_design_review-d98a2b)](#项目当前状态)
[![License: MIT](https://img.shields.io/badge/code_license-MIT-1e3a5f)](LICENSE)
[![Pilot World: CC--BY--4.0](https://img.shields.io/badge/pilot_world-CC--BY--4.0-2b8cbe)](worlds/lighthouse-bistro/world.yaml)

---

## 项目当前状态

- **当前阶段**：**`M0 架构设计 v0.3 与多视角黄金样片待评审 / 跨模型复核`（Design Draft v0.3，尚未开始编写运行代码）**。
- **快速评审入口**：
  1. 架构复核与 8 条硬性不变量自检表：**[`docs/review-checklist.md`](docs/review-checklist.md)**
  2. 同一幕戏在**「旁观者爽感视角 vs 第一人称求生视角 vs 限知跟拍视角」**下的直观效果对比：**[`worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md`](worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md)**

---

## 为什么做 SoulReel？

同一个故事，用不同视角讲出来，戏剧冲击力完全不同：
- 从**主角第一人称**看，可能是兜里没钱、后台手忙脚乱捂窟窿的惊险求生；
- 从**在场旁观者/路人视角（Bystander POV）**看，所有后台的狼狈都被物理空间隔绝，只剩下云淡风轻的台词、惊天动地的外部奇观与脑补烘托——这正是许多高赞**爽剧、反差喜剧与罗生门悬疑片**真正让人觉得 *awesome* 的秘密。

现有绝大多数 AI 剧本/短剧工具都是“一句话直出单线死剧本”的文本流水线，既没有底层的**客观世界状态与多主体认知差**，也无法在故事推演后自由切换任何人的视角。

**SoulReel** 用「**盒中世界模型 + 多机位叙事投影引擎**」双层架构重构这一流程：

1. **世界即权威（World-as-Authority）与分场景感官隔离**：
   独立角色 Subagent 在总导演微拍调度下交锋，涉险意图经 `RuleArbiter` 按世界铁律裁决（含 `backfire` 喜剧反噬），并按房间生成独立的**感官投射面（`sensory_by_location`）**与**同场耳语掩码（`public_mask`）**，沉淀为唯一的**世界认知账本（`Epistemic World Ledger`）**。
2. **主役驱动 + 旁观烘托分层生态（`Core Cast` & `Foil Witnesses`）**：
   除核心主役外，支持低成本在场旁观席（默认静默零开销，高潮节点脉冲输出震惊烘托反应）与事后任意架设的虚拟路人空间机位。
3. **一次推演，五大机位自由切镜（Slice Before Re-Narration）**：
   先经纯代码 `EpistemicSlicer` 确定性剥离未目击病因与他人的私有内心（信息论防剧透泄密），再零延迟切换或编译为：**🌐 上帝全知视角**、**🍿 旁观者爽感视角**、**👁️ 第一人称主观视角**、**🎬 限知第三人称跟拍**、**🔀 罗生门多视角蒙太奇**。
4. **多视角工作台与 AI 视频一致性桥接**：
   支持导出零依赖单文件 `theater.html`（离线秒切任意人视角 + **「后台真相 vs 旁观爽感」左右双栏对照**）、随时喊“卡”非破坏性重拍（`Take DAG`），并通过带 `camera_pov` 机位锚点的 `Multi-POV Script IR` 无缝衔接下游分镜、配音与代码化/AI 视频管线。

---

## 文档与示范资产导航

### 1. 架构规范与契约文档
- **[`PLAN.md`](PLAN.md)**：总体愿景、开源生态“取其精华去其糟粕”矩阵、七条核心准则、双核分层架构图与 M0～M4 路线图
- **[`docs/review-checklist.md`](docs/review-checklist.md)**：**M0 人工评审与跨模型架构复核清单（含 8 条硬性不变量自检表）**
- **[`docs/architecture.md`](docs/architecture.md)**：Hexagonal 依赖边界、微拍与两阶段裁决状态机、分场景感官隔离、主役/旁观分层、**两阶段多机位视角投影引擎（`EpistemicSlicer` + `LensRenderer`）**、`S/H/D` 缓存契约与 `Take DAG`
- **[`docs/data-contracts.md`](docs/data-contracts.md)**：`world.yaml`、`*.soul.md`（`core / foil`）、`lorebook/*.yaml`、`episode.yaml`、`LensSpec` 与 `Multi-POV Script IR v0.3` 完整契约
- **[`docs/viewer-and-workbench.md`](docs/viewer-and-workbench.md)**：多视角剧场工作台（机位秒切器 + 双栏真相反差对照）Phase A 静态单文件与 Phase B 本地交互导演台方案
- **[`AGENTS.md`](AGENTS.md)**：工程红线、认知隔离不变量、密钥零落盘与四态验证纪律

### 2. 原创示范世界与三视角黄金样片：《雾港7号灯塔餐吧》（`worlds/lighthouse-bistro/`）
- **[`world.yaml`](worlds/lighthouse-bistro/world.yaml)** & **[`lorebook/bistro-lore.yaml`](worlds/lighthouse-bistro/lorebook/bistro-lore.yaml)**：3 个常驻场景（隔音后厨 + 一楼大厅 + 塔顶灯室 + 穿墙传声铜管）与 4 条物理喜剧铁律
- **主役与旁观席角色档案（`cast/`）**：
  - [`captain_hu.soul.md`](worlds/lighthouse-bistro/cast/captain_hu.soul.md) `core` — **胡铁锚（老胡）**：死要面子又极度抠门的前船长掌柜
  - [`chef_lin.soul.md`](worlds/lighthouse-bistro/cast/chef_lin.soul.md) `core` — **林胡椒**：完美主义、多疑暴躁的主厨艺术家
  - [`apu.soul.md`](worlds/lighthouse-bistro/cast/apu.soul.md) `core` — **阿噗**：字面执行狂兼野生改装迷水獭学徒
  - [`old_zhou.soul.md`](worlds/lighthouse-bistro/cast/old_zhou.soul.md) `foil` — **老周（4号桌退休舵手）**：在场吃瓜旁观席，天然把意外脑补为宗师秘术的爽感放大器
- **试播集与三视角同源黄金样片（`episodes/ep01/`）**：
  - [`episode.yaml`](worlds/lighthouse-bistro/episodes/ep01/episode.yaml) — 试播集《金船锚神秘暗访日》五拍蓝图与推荐机位预设
  - **[`golden-sample/beat-02-preview.md`](worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md)** — **同一幕事件切出的「旁观者爽感版 / 第一人称求生版 / 限知悬疑版」三机位直观对照**
  - [`golden-sample/beat-02.script.ir.json`](worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json) — 对应的 `Multi-POV Script IR v0.3` 机器可校验基准文件

---

## 开源协议

- 引擎框架与工具代码采用 **[MIT License](LICENSE)**。
- `worlds/lighthouse-bistro/` 下的原创示范世界与多视角样片默认采用 **CC-BY-4.0**。
