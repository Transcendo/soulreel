# M0 架构评审与跨模型复核清单（Review & Cross-Audit Checklist v0.3）

> **当前版本与状态**：`Design Draft v0.3`（架构规范、数据契约与三视角同源黄金样片已就绪，待人工评审与跨模型复核后冻结进入 M1）
> **核心升级**：将 SoulReel 正式确立为 **「叙事世界模型（Narrative World Model）+ 多机位视角投影工作台（Multi-POV Lens Workstation）」** —— 一次推演产出客观与多主体认知账本，支持自由切换**旁观者爽感视角、第一人称主观视角、限知第三人称跟拍、上帝全知与罗生门蒙太奇**。

---

## 1. 推荐审阅与复核路径

1. **先验戏剧张力与多视角反差效果**：[`../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md`](../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md)
   - 直接对比同一事件链（`seq 5..12`）切出的 **🍿 旁观者老周爽感视角** vs **👁️ 胡船长第一人称求生视角** vs **🎬 林胡椒限知跟拍悬疑视角**。
2. **审阅宏观定位与开源生态取舍**：[`../PLAN.md`](../PLAN.md)（重点看第 1～5 节：如何吸收生成式世界模型、导演-演员混合涌现与视频制片门禁的精华，并砍掉 1v1 聊天框、单线死剧本流水线、叙事即真相穿帮等糟粕）。
3. **复核底层状态机、认知切片算法与数据契约**：
   - 双层内核、分场景感官隔离、主役/旁观分层与两阶段多机位引擎：[`architecture.md`](architecture.md)
   - 世界 YAML/Markdown Schema、`LensSpec` 与 `Multi-POV Script IR v0.3`：[`data-contracts.md`](data-contracts.md)
   - 对应的机器可校验 JSON 样片：[`../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json`](../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json)
   - 多视角剧场工作站与「后台真相 vs 旁观爽感」双栏对照 UI：[`viewer-and-workbench.md`](viewer-and-workbench.md)

---

## 2. 跨模型架构复核：8 条硬性不变量自检表（Architectural Invariants）

供复核模型或架构评审者逐条挑刺检验本方案是否存在逻辑闭环缺口：

| 编号 | 架构不变量（Invariant） | 本方案的机制保障 | 样片 / 契约落点 |
| --- | --- | --- | --- |
| **I-1** | **世界即权威（无未裁决篡改）** | 常规连通移动由内核确定性拓扑校验（`move_to`）；涉险/夺物/违规操作机关必须填 `intent`，角色 `action` 仅限写「尝试过程」，由 `RuleArbiter` 裁决生成 `WorldStatePatch` | `architecture.md` §4.1<br>`beat-02.script.ir.json` (`seq 10 -> 11`) |
| **I-2** | **零跨房间病因泄露（分场景感官隔离）** | 跨场波及事件强制输出 `sensory_by_location`：大厅观察者只收到大厅侧铜管喷云表象，绝不夹带未目击的后厨打气筒病因 | `architecture.md` §4.2<br>`data-contracts.md` §2.4 |
| **I-3** | **同场耳语与隐蔽动作零台词泄密** | `whisper` 显式携带 `targets` 与 `public_mask`；同场非目标角色（含旁观者）在 `PerspectiveFilter` 与 `EpistemicSlicer` 中物理删除 `dialogue`，仅见 `public_mask` | `architecture.md` §6.1<br>`beat-02.script.ir.json` (`seq 8, 10`) |
| **I-4** | **先纯代码认知切片，后视角重述（防幻觉泄密）** | 切视角严禁把全知账本直接塞给 LLM“装不知道”；必须先经纯代码 `EpistemicSlicer` 剥离不可见字段，Stage 2 重述块强制绑定 `source_seq_refs[]` 溯源 | `architecture.md` §6.1–6.2<br>`data-contracts.md` §3.2 |
| **I-5** | **旁观者烘托高爽感且低 Token 开销** | 区分 `tier: "core"`（主循环行动）与 `tier: "foil"`（默认 0 Token 静默在场，仅高潮按需脉冲 1 句反应）+ 事后 0 模拟成本的 `spatial_camera` 虚拟路人机位 | `architecture.md` §5<br>`cast/old_zhou.soul.md` |
| **I-6** | **三段式缓存前缀字节级恒定** | 提示词强制按 `Zone S`（协议+常驻设定+完整 `SOUL.md`）→ `Zone H`（单调追加亲历流）→ `Zone D`（瞬态状态+动态世界书+导演耳语）排列，记录分段哈希 | `architecture.md` §7 |
| **I-7** | **编剧源码只读与 `O(1)` 非破坏性重拍** | `worlds/<id>/` 运行期严格只读；`runs/<run-id>/ledger.jsonl` 每步内联 `< 1KB` 状态快照，`Take DAG` 任意 `seq` 分叉零拷贝、零重放漂移 | `AGENTS.md` §1<br>`architecture.md` §8 |
| **I-8** | **密钥零落盘与通道强隔离** | 模型按 `provider × channel × protocol × model` 显式路由，禁止跨通道暗自转发密钥；导出 IR 与静态 HTML 采用白名单投影 | `AGENTS.md` §4 |

---

## 3. 待人工最终确认的 4 项工程拍板（可直接确认默认值或微调）

| 决策项 | 推荐默认值 | 说明与可调空间 | 评审确认 |
| --- | --- | --- | --- |
| **D-1 主开发语言与工具链** | **TypeScript (`strict`, ESM) + Node.js 24 LTS + `pnpm` workspace + `zod`** | 内核、CLI、单文件多视角剧场 HTML 编译器与本地 Web 工作台 100% 共享复杂认知切片与 `Script IR` 静态类型；下游视频工具通过标准 JSON 文件解耦 | `[ ] 确认默认` / `[ ] 调整` |
| **D-2 首个示范世界与角色配置** | **《雾港7号灯塔餐吧》**（老胡/林胡椒/阿噗 3 主役 + 4号桌老周 1 旁观席 + `ep01` 五拍蓝图） | 双隔音房间 + 传声铜管的设计天然放大“后台鸡飞狗跳 vs 前厅旁观者眼里宗师气派”的多视角反差；可微调或更换其他原创题材 | `[ ] 确认默认` / `[ ] 调整` |
| **D-3 首批模型通道优先级** | **离线确定性 `ScriptedMock` + `OpenAI-Compatible` + 常用主力云端/本地模型通道** | 按职责槽位（`director` / `arbiter` / `character:*` / `foil` / `lens_narrator`）配置即可切换，零代码改动 | `[ ] 确认默认` / `[ ] 指定优先通道` |
| **D-4 开源协议** | **框架与引擎代码 `MIT` + 原创示范世界资产 `CC-BY-4.0`** | 最大化开源框架传播友好度，同时保留示范作品署名权 | `[ ] 确认默认` / `[ ] 统一 MIT` |

---

## 4. 复核通过后的 M1 实施路径（W1 → W6）

确认冻结 `v0.3` 后，按 [`architecture.md` 第 9 节](architecture.md#9-m1m2-核心工程工作包拆解按依赖顺序推进) 串行交付：
1. **W1**：Monorepo 脚手架与 `packages/core/domain` Zod 契约（100% 校验通过 `lighthouse-bistro` 与 `v0.3` 多视角黄金样片）；
2. **W2**：`packages/storage-fs` 只读世界加载、进程单写锁、`ledger.jsonl` 与 `Take DAG` 分叉读取；
3. **W3**：分场景 `PerspectiveFilter`、**五大机位纯代码 `EpistemicSlicer`**、`LorebookEngine` 与 `S/H/D` 提示词编译器（落地**零跨房/跨视角泄密不变量测试**）；
4. **W4**：`EpisodeRuntime`（微拍队列 + 确定性移动 + 两阶段 `RuleArbiter` + `Foil` 旁观脉冲）与 `ScriptedMockProvider` 离线全链路贯通；
5. **W5**：`packages/exporters`（**支持秒切任意视角与双栏反差对照的单文件 `theater.html`** + 多视角 Markdown）与 `apps/cli`；
6. **W6**：接入真实模型通道与 `LensRenderer` 溯源重述器，跑出 `ep01` 多视角成稿剧场。
