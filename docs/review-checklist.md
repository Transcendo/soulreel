# M0 人工评审指南与决策确认单（Human Review Checklist）

> **当前阶段**：`M0 架构方案与黄金样片就绪 · 待人工评审`（尚未启动业务代码实现）
> **评审目的**：确认核心推演机制、数据契约、技术栈默认值与首个示范世界调性，确认后即冻结 `v0.2` 基线并按序启动 `M1`（W1～W6）。

---

## 1. 建议审阅路径（10 分钟全览）

1. **看戏剧效果与颗粒度（3 分钟）**：直接打开 [`../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md`](../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02-preview.md)
   - 重点看：**表面台词 vs `inner_thought` 反差**、**同场 `whisper` 耳语掩码引发的林胡椒错误脑补**、以及**阿噗打气筒 `attempt_turn` → 规则裁判 `backfire` 喷泡沫**这三处是否就是你想要的单元剧喜剧味。
2. **看全局蓝图与路线图（3 分钟）**：浏览 [`../PLAN.md`](../PLAN.md) 第 3～5 节与第 8～9 节。
3. **看技术深水区契约（4 分钟，按需深读）**：
   - 运行时状态机、四级视野隔离真值表、三段式 `S/H/D` 缓存前缀布局、重拍 `Take DAG`：[`architecture.md`](architecture.md)
   - 世界 YAML/Markdown 文件结构与 `Script IR v0.2` JSON 契约：[`data-contracts.md`](data-contracts.md)
   - Phase A 单文件静态剧场透视页与 Phase B 本地导演台边界：[`viewer-and-workbench.md`](viewer-and-workbench.md)

---

## 2. 本版方案重点解决的 5 个核心机制（请评审是否认同）

| 编号 | 机制设计 | 解决的实战痛点 | 审阅状态 |
| --- | --- | --- | --- |
| **M-1** | **微拍队列（1..3步）+ 尝试与裁决分离** | 避免每句拌嘴都串行调 3 次大模型；根治“角色台词里先写抢宝成功、下一步裁判却判失败”的时序穿帮悖论 | `[ ] 待确认` |
| **M-2** | **四级可见度（含同场 `whisper` 动作掩码）** | 不仅防跨场透视与内心 OS 泄露，还让同场未参与耳语的角色只看到 `public_mask`，自然催生偷听与误会笑点 | `[ ] 待确认` |
| **M-3** | **导演暗递耳语（`director_cue`）+ 节拍禁令** | 防止多 Agent 角色变成“礼貌开会、三句话握手言和”，由总导演暗中维持错位张力与喜剧节奏 | `[ ] 待确认` |
| **M-4** | **三段式上下文栈（`S` 静态 → `H` 单调亲历 → `D` 瞬态尾部）** | 动态触发的世界书与当前 `WorldState` 全部放 `D` 区尾部，确保同一角色整集 `S + H` 最大化命中 Prompt Cache | `[ ] 待确认` |
| **M-5** | **编剧源码只读 + `runs/` 追加账本与单元剧弹性复位** | 推演与重拍（`Take DAG`）零污染 Git 角色卡；每步内联轻量 `WorldState` 快照实现 `O(1)` 任意回合分叉重拍与状态回放 | `[ ] 待确认` |

---

## 3. 四项拍板决策确认表（可直接回复“全部按默认值”或逐项微调）

| 决策项 | 方案推荐默认值 | 备选 / 可调整说明 | 人工拍板意见 |
| --- | --- | --- | --- |
| **D-1 主开发语言与工程栈** | **TypeScript (`strict`, ESM) + Node.js 24 LTS + `pnpm` workspace + `zod`** | 备选：Python (`uv` + `Pydantic`)。推荐 TS 是因为与现有 `world-in-box` 同栈，且内核到静态剧场 HTML / M3 Web 导演台零跨语言类型胶水成本；M4 视频工具通过 `Script IR / Storyboard JSON` 文件解耦不受影响 | `[ ] 默认 TS` / `[ ] 改选：___` |
| **D-2 首个示范世界（Pilot World）** | **《雾港7号灯塔餐吧》（`lighthouse-bistro`）**（3 场景 + 老胡/林胡椒/阿噗铁三角 + `ep01` 金船锚暗访日） | 已在 `worlds/lighthouse-bistro/` 完成全套设定与黄金样片草案；你可直接采用、微调人物口癖，或指定另一个你更想先拍的原创题材 | `[ ] 采用灯塔餐吧` / `[ ] 微调或换题材：___` |
| **D-3 首批联调真实模型通道** | **M1 离线基线：`ScriptedMockProvider`**<br>**首批真实通道：`StepFun Step Plan 专属通道` + `通用 OpenAI-Compatible 通道`** | 按 `provider × channel × protocol × model` 严格隔离端点与环境变量（如 `STEPFUN_API_KEY` 仅走已确认的 Step Plan 端点，绝不乱发其他通道）；也可优先加 DeepSeek / Gemini / Anthropic / Ollama | `[ ] 默认通道` / `[ ] 指定优先模型：___` |
| **D-4 开源协议** | **框架与引擎代码：`MIT`**<br>**原创示范世界与剧本资产：`CC-BY-4.0`** | 代码最大自由度开源，原创角色与世界观保留署名要求（也可统一使用 MIT） | `[ ] MIT + CC-BY-4.0` / `[ ] 统一 MIT` |

---

## 4. 评审通过后的 M1 执行顺序（无需再次拆计划，直接按包推进）

一旦你确认上述清单，我们将冻结 `v0.2` 设计文档并严格按 [`architecture.md` 第 9 节](architecture.md#9-m1-内核实施工作包拆解待-m0-评审通过后按序执行) 推进：

1. **W1**：初始化 `pnpm` Monorepo 脚手架与 `packages/core` Zod 契约，跑通 `lighthouse-bistro` 全套资产与 `golden-sample` 自动校验；
2. **W2**：实现 `packages/storage-fs` 只读世界加载器、单写锁、`ledger.jsonl` 与 `Take DAG` 分叉读取；
3. **W3**：实现四级 `PerspectiveFilter`、`LorebookEngine` 与三段式 `PromptCompiler`，落地**零私密泄露断言**与**静态前缀哈希恒定测试**；
4. **W4**：实现 `EpisodeRuntime`（微拍队列 + 两阶段 `RuleArbiter`）与 `ScriptedMockProvider`，离线 100% 确定性跑通 `ep01` 并生成 `Script IR`；
5. **W5**：实现 `packages/exporters`（Markdown 剧本 + **Phase A 单文件静态剧场透视 HTML**）与 `apps/cli`；
6. **W6**：接入你确认的首批真实模型通道，在预算护栏保护下跑出第一版真实大模型演绎的 `ep01` 剧场页交你审片。
