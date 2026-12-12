# SoulReel 技术架构与推演内核契约（Architecture v0.2）

> **状态**：`Design Draft v0.2`（待人工评审，尚未启动代码实现）
> **上游蓝图**：[`../PLAN.md`](../PLAN.md)
> **配套数据规范**：[`data-contracts.md`](data-contracts.md)

---

## 1. 模块划分与依赖方向（Ports & Adapters）

SoulReel 采用模块化单体（`pnpm` workspace + TypeScript `strict` ESM），严守**窄腰内核向内、边缘适配向外**的单向依赖规则：

```text
apps/cli        ──┐
apps/server     ──┼──► packages/core ◄──┬── packages/provider
apps/web ──(HTTP)─┘                     ├── packages/storage-fs
                                        ├── packages/exporters
                                        └── packages/compat-st (M3)
```

| 包路径 | 核心职责 | 严禁越界事项 |
| --- | --- | --- |
| `packages/core` | 领域实体与校验契约（Zod）、Ports 接口、总导演与微拍调度器（`EpisodeRuntime`）、四级视野过滤器（`PerspectiveFilter`）、世界书激活引擎（`LorebookEngine`）、三段式提示词编译器（`PromptCompiler`）、规则裁判协议（`RuleArbiter`）、`ScriptIRCompiler` | 严禁导入 `node:fs`、HTTP 框架、DOM/React 或任何大模型厂商 SDK；时间、随机种子、ID 生成器均通过 Port 或显式参数注入 |
| `packages/provider` | 实现 `ModelRouterPort`；管理 `provider × channel × protocol × model` 能力档案、结构化输出解析与修复、预算计量、`ScriptedMockProvider` 及各云端/本地协议适配器 | 严禁持有世界业务状态；严禁跨 `channel` 隐式回退或将 API Key 写入返回元数据 |
| `packages/storage-fs` | 实现 `WorldLoaderPort`（只读加载 YAML/Markdown 世界资产）与 `RunStorePort`（单目录进程写锁、`run.manifest.json`、追加式 `ledger.jsonl`、Take 分支树与原子快照导出） | 严禁修改 `worlds/<id>/` 下的静态编剧源码；不在文件锁内等待漫长网络 I/O |
| `packages/exporters` | 消费标准 `Script IR`，纯函数编译输出：Markdown / Fountain 剧本、单文件内联静态剧场 `theater.html`（Phase A）、`storyboard.json` 分镜包（M4） | 不反向读取私有运行内存，不夹带环境连接信息或密钥 |
| `packages/compat-st` | （M3）解析 SillyTavern JSON/PNG 角色卡与世界书，转换为 SoulReel 世界目录文件并输出 `ImportReport` | 不执行外部脚本/宏/正则 DOM 钩子；未知危险触发条件必须显式置为 `disabled/rejected` |
| `apps/cli` | 命令行宿主（`validate` / `run` / `step` / `cut` / `retake` / `export`）；本地无服务运行时直接持有运行目录写锁调用 Core，若本地服务已占用则通过 HTTP 委托 | 不在 CLI 层重写调度或拼装提示词 |
| `apps/server` & `apps/web` | （Phase B / M3）本地 HTTP + SSE 导演台服务与前端审片界面 | 前端不直接拼接模型请求、不自行计算视野过滤，以服务端持久化提交事件为准 |

---

## 2. 内核组件职责矩阵（Ownership Matrix）

禁止在组件间传递可随意原地篡改的全局大字典（Mutable God Context）。所有状态推进均基于**不可变输入快照 → 确定性计划/输出 → 账本原子提交**：

| 内核组件 | 输入 → 输出 | 唯一职责 |
| --- | --- | --- |
| `EpisodeRuntime` | `(EpisodeBlueprint, RunCommand, Snapshot) → TurnOutcome` | 掌控单集生命周期、活动写锁、Beat 推进边界、取消信号（`AbortSignal`）、双层预算护栏与最终账本提交 |
| `MasterDirector` | `(DirectorViewSnapshot, BeatSpec, CreatorNote?) → DirectorPlan` | 判断是否切拍/切场/注入环境变数，生成 `1..3` 步的微拍行动队列（`MicroBeatQueue`）并为目标角色撰写私密 `director_cue` |
| `MicroBeatScheduler` | `(MicroBeatQueue, LastTurnResult) → NextStepAction` | 纯确定性状态机：在未超拍上限且无中断信号时依次唤醒队列角色；遇非空 `intent`、异常或人工喊“卡”立即中断队列交回裁判或总导演 |
| `LorebookEngine` | `(LorebookEntries, ScanContext, PriorWIState) → WIActivationPlan` | 区分常驻（`constant`）与条件触发（`triggered`）；按逻辑已提交回合计算 `sticky / cooldown / delay`，在预算上限内按优先级裁剪 |
| `PerspectiveFilter` | `(LedgerEvents[], WorldStateTimeline, ViewerCharId) → CharacterView` | 执行四级可见度裁剪（`scene / whisper / soliloquy / private`），过滤不在场历史，将非本人参与的同场耳语替换为动作掩码（`public_mask`） |
| `PromptCompiler` | `(CharacterView | DirectorView, WIActivationPlan, SlotProfile) → PromptPlan` | 纯函数编译三段式上下文（`S` 静态前缀 / `H` 单调历史 / `D` 尾部瞬态），输出分段哈希供缓存命中诊断 |
| `CharacterRunner` | `(PromptPlan, ActorSchema) → CharacterPerformance` | 调用绑定槽位模型并校验结构化表演输出；强制校验“`intent != null` 时 `action` 不得预设成功结果”约束 |
| `RuleArbiter` | `(WorldState, WorldRules[], PendingAttempt) → ArbiterVerdict` | 仅在 `intent != null` 时激活：按世界铁律裁决 `success / partial / backfire / blocked`，输出公开环境描写与结构化 `WorldStatePatch[]` |
| `ScriptIRCompiler` | `(RunManifest, TakeId, LedgerEvents[], WorldSpec) → ScriptIR` | 将指定 `Take` 分支的完整有效路径（含祖先事件）编译为稳定的 `episode -> scenes -> beats -> entries` 标准中间表示 |

---

## 3. 核心状态机与「尝试-裁决」两阶段协议

### 3.1 为什么必须拆分「表演尝试」与「世界裁决」？

在多角色剧场推演中，若允许角色在单次生成中同时写出改变世界状态的动作结果与台词（例如*“一脚踹开铁门抢走秘方”*），随后的裁判若判定*“铁门通了高压电，踹门失败”*，已生成的台词与动作便当场穿帮。同时，若每句普通拌嘴都串行调用 `Director → Character → Arbiter` 三次模型，延迟与成本均不可接受。

因此，SoulReel 内核采用**微拍队列免调轮转 + 非空意图两阶段裁决**：

```mermaid
stateDiagram-v2
    [*] --> BeatInit: 进入新节拍 (Beat)
    BeatInit --> DirectorPlanning: 读取 WorldState & 节拍目标
    DirectorPlanning --> QueueRunning: 下发可选环境事件 + 微拍队列(1..3步)

    state QueueRunning {
        [*] --> CompileActorPrompt
        CompileActorPrompt --> InvokeCharacter: S + H + D (含 director_cue)
        InvokeCharacter --> CheckIntent: 解析结构化演出
        CheckIntent --> CommitPureTurn: intent == null (纯对话/神态/耳语)
        CheckIntent --> CommitAttemptPending: intent != null (试图移动/夺宝/触发机关)
    }

    CommitPureTurn --> QueueNextCheck: 追加公开/耳语/私有事件至账本
    QueueNextCheck --> QueueRunning: 队列未空 & 未达 max_turns & 无人工 Cut
    QueueNextCheck --> DirectorPlanning: 队列消费完毕 (仍在本拍内)

    CommitAttemptPending --> RuleArbitrating: 中断剩余微拍队列! 落盘尝试动作
    RuleArbitrating --> ApplyWorldPatch: 裁决 success / partial / backfire / blocked
    ApplyWorldPatch --> DirectorPlanning: 写入环境结果事件 + 更新 WorldState

    DirectorPlanning --> BeatAdvance: 节拍目标达成 或 触达 beat.max_turns
    BeatAdvance --> BeatInit: 存在下一拍
    BeatAdvance --> EpisodeCompleted: 全集节拍完成 -> 编译 Script IR

    QueueRunning --> PausedByCreator: 创作者喊“卡 (Cut)” / 预算护栏触发
    PausedByCreator --> DirectorPlanning: 注入批注继续 或 Fork 新 Take 重拍
```

### 3.2 提交原子性与异常恢复

- 每个逻辑回合（`LogicalTurn`）分配单调递增的整数 `seq`（在同一 `Take` 路径上严格连续：`1, 2, 3...`）。
- 模型流式输出或重试期间的中间草稿不推进 `seq`，也不推进世界书逻辑时钟；仅当结构化输出通过 `zod` 校验（允许最多 `1` 次自动格式修复重试）后，才连同 `usage` 与状态版本号 `state_rev` 原子追加写入 `ledger.jsonl`。
- 若创作者按 `Ctrl+C` 或在导演台点击“卡（Cut）”，`AbortSignal` 立即传播至正在进行的 `Provider` 请求；迟到的网络响应因 `run_token` 失效被直接丢弃，绝不污染账本。

---

## 4. 四级视野隔离规范（4-Tier Perspective Filter）

视野隔离是制造喜剧错位、悬念与戏剧反讽的核心引擎。每条账本事件必须携带显式 `VisibilityEnvelope`，`PerspectiveFilter` 在为角色 `V` 构建历史窗口 `H` 时严格按以下真值表裁剪：

| 可见度级别 (`scope`) | 典型产生源 | 角色 `V` 在场且属目标 | 角色 `V` 同场景但非目标 | 角色 `V` 不在该场景 | `Script IR` 公开轨 / X-Ray 轨 |
| --- | --- | --- | --- | --- | --- |
| **`scene`** | 正常动作与台词、场景环境事件、裁判公开结果 | 完整可见 `action + dialogue` | 完整可见 `action + dialogue` | **完全不可见** | 公开轨完整保留 |
| **`whisper`** | 角色拉同场某人角落耳语（指定 `participants`） | 完整可见 `action + dialogue` | **仅见 `public_mask` 掩码动作，剥离明文 `dialogue`！** | **完全不可见** | 公开轨标注【耳语】+ 掩码说明 |
| **`soliloquy`** | 面向观众的内心独白 / 画外音（VO） | 仅说话人本人可见 | **完全不可见** | **完全不可见** | 公开轨标注【独白/VO】 |
| **`private`** | `inner_thought`、收到的 `director_cue`、总导演调度推理 | 仅所属角色本人可见过往 `inner_thought`（`director_cue` 过期不留存或仅本人留痕） | **严禁可见** | **严禁可见** | 仅写入 X-Ray 调试透视轨 |

### 4.1 时间-空间在场判定（Temporal-Spatial Presence）

- **严禁追溯透视**：角色 `V` 在 `seq = 12` 从后厨（`galley_kitchen`）推门进入大厅（`bistro_hall`），`PerspectiveFilter` 仅允许 `V` 看到：
  1. `seq = 12` 进场时刻大厅的**当前静态快照**（谁在大厅、桌上放着什么道具及其当前状态）；
  2. `seq >= 12` 且 `V` 仍留在大厅期间发生的事件。
  - `seq = 1..11` 大厅里发生过的争吵或密谋对 `V` **完全不可见**，除非在场角色主动复述（甚至故意添油加醋撒谎）。
- **特殊跨场传声规则**：若世界铁律显式触发跨场传播（例如示范世界中未塞软木塞的“一楼至塔顶传声铜管”），由 `RuleArbiter` 或 `MasterDirector` 显式向目标场景（`lantern_deck`）投递一条独立的 `scene` 级失真声音事件（如*“传声铜管里传来断断续续的吼声：‘……千万别让评审发现……炸了……’”*），绝不破坏底层空间隔离不变式。

---

## 5. 三段式缓存友好提示词编译（`S / H / D` Prompt Layout）

为兼顾各大模型厂商的 Prefix Prompt Caching（如 OpenAI / DeepSeek / StepFun / Anthropic / Gemini 前缀缓存）与动态世界书触发，`PromptCompiler` 严禁将动态状态塞入系统提示词头部，统一强制编译为三段式消息序列：

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Zone S : Static Prefix（整集同一角色字节级 100% 恒定）                  │
│  [System Msg 1]                                                         │
│   1. SoulReel 角色表演协议与 JSON 输出契约（含尝试/意图分离硬规则）      │
│   2. world.yaml 核心基调与常驻世界常识                                  │
│   3. lorebook 中 mode="constant" 的常驻词条（按 priority DESC, id ASC） │
│   4. cast/<character_id>.soul.md 完整角色灵魂档案                       │
├─────────────────────────────────────────────────────────────────────────┤
│ Zone H : Monotonic Witnessed History（随回合单调追加，不回改历史消息）  │
│  [User/Assistant Turn Pairs 1 .. k]                                     │
│   按 seq 严格递增排列该角色亲历的可见事件流与本人历史表演输出            │
│   （同一 Take 内前 k 轮字节不变，持续延长缓存命中前缀！）                │
├─────────────────────────────────────────────────────────────────────────┤
│ Zone D : Ephemeral Turn Tail（仅尾部 1 条消息每回合刷新）               │
│  [Final User Msg]                                                       │
│   1. 当前所在场景与局内可见 WorldState 快照（在场人物、可见道具状态）    │
│   2. 本回合新命中的 mode="triggered" 动态世界书词条（受 Token 预算约束）│
│   3. 当前节拍戏剧护栏（dramatic_guardrails）                            │
│   4. 总导演私密耳语（director_cue，若有）                               │
│   5. 行动唤醒指令                                                       │
└─────────────────────────────────────────────────────────────────────────┘
```

- **缓存可观测性**：每次编译生成 `PromptPlan` 时，自动计算并记录 `hash_S`、`hash_H_prefix` 与 `hash_D`，连同 Provider 返回的 `prompt_tokens` / `cached_tokens` 写入运行诊断记录，不做无证据的缓存节省宣称。
- **超长集压缩预留（`contextEpoch`）**：单元剧单集通常控制在 `20~40` 个逻辑回合（远低于主流模型窗口，无需有损压缩即可跑完全集，`contextEpoch = 0`）。若特长剧集超出配置的 `window_token_soft_limit`，仅在跨 Beat 切场边界生成该角色视角的阶段记忆摘要并递增 `contextEpoch = 1`，绝不在同一拍激烈交锋中途打断前缀缓存。

---

## 6. 世界书触发时间语义（Deterministic Lorebook Clock）

吸取成熟互动叙事引擎经验，避免因模型重试或裁判调用导致世界书冷却时间错乱：

1. **逻辑时钟定义**：世界书的 `delay`、`sticky`、`cooldown` 统一按**已成功提交的演员逻辑回合（Committed Actor Turn）**计数；总导演规划、裁判裁决、格式重试与人工重拍预览均不额外消耗时钟。
2. **扫描输入源**：扫描最近 `scan_depth`（默认 `3`）个公开场景事件文本 + 当前场景 ID + 当前 `WorldState.tags[]`（如 `"boiler_overheating"`）。
3. **预算裁剪确定性**：当多个 `triggered` 条目同时命中且总估算 Token 超出 `episode.budget.lorebook_max_tokens` 时，严格按 `priority DESC -> weight DESC -> id ASC` 确定性截取，并把实际采纳清单 `activated_lore_ids[]` 记入本回合账本供剧场页 X-Ray 透视核查。

---

## 7. 非破坏性重拍分支树（Take DAG）与存储布局

创作者在审片时对第 2 拍某句反应不满意，喊“卡”重拍时，**绝不覆盖原账本，也不全量复制前序文件**：

```text
worlds/lighthouse-bistro/episodes/ep01/
├── episode.yaml                       # [静态只读] 第 1 集编剧蓝图
├── golden-sample/                     # [静态只读] M0 人工评审黄金样片
└── runs/
    └── 20261212-run-001/              # 单次制片工作会话
        ├── .lock                      # 宿主进程互斥写锁（含 pid 与启动时间戳）
        ├── run.manifest.json          # Take 分支树拓扑、槽位模型记录（无密钥）、累计用量
        ├── ledger.jsonl               # 追加式全分支事件流（每行带 take_id 与 seq）
        └── exports/
            ├── take-root/
            │   ├── script.ir.json
            │   ├── script.md
            │   └── theater.html
            └── take-02/               # 从 take-root 的 seq=8 分叉重拍的新候选版
                ├── script.ir.json
                ├── script.md
                └── theater.html
```

- **Fork 语义**：假设 `take-root` 已演到 `seq = 15`。创作者回到 `seq = 8` 注入导演批注*“老胡这里不要直接认怂，要硬撑着吹牛把锅甩给天气”*发起重拍：
  - `run.manifest.json` 新增节点：`take-02: { parent_take: "take-root", fork_seq: 8, creator_note: "...", status: "active" }`。
  - 读取 `take-02` 的完整历史时，存储层自动拼合 `take-root[1..8] + take-02[9..N]`。
  - `seq = 1..8` 对应的 `Script IR` `entry_id` 在两版中完全一致，便于前端左右高亮 Diff 从第 9 步开始的分歧，也保证未来下游未改动镜头的分镜/配音资产无需重算。

---

## 8. 模型路由、通道能力与预算护栏

### 8.1 按职责/角色槽位路由（Slot Routing）

配置文件（如工作区 `soulreel.config.yaml`）将模型连接定义与角色槽位解耦：

- **职责槽位**：
  - `director`：建议路由至全局逻辑强、擅长结构规划与喜剧包袱编排的模型；
  - `arbiter`：建议路由至指令遵循严密、JSON 输出极稳的高性价比快模型；
  - `character:default` 与 `character:<id>`：可全部走同一主力模型，也可为不同性格角色分配声线/文风更具辨识度的不同模型（多模型同台飙戏）。
- **四元组能力绑定**：每个连接条目显式声明 `{ provider, channel, protocol, model, base_url_env_or_preset, api_key_env, capabilities }`。例如 `stepfun + step_plan + chat_completions` 与通用 `openai_compat` 独立声明，绝不混用端点与密钥环境变量。

### 8.2 双层预算熔断护栏（Budget Guardrails）

每次模型调用前检查、调用后记账：
1. **单拍护栏（Beat Guard）**：`beat.max_turns`（默认 `6~8` 轮）。触达上限仍未自然收拍时，强制将 `force_beat_wrap: true` 传入 `MasterDirector` 收束本拍切入下一拍，根治无限闲聊死循环。
2. **全集硬护栏（Episode Hard Cap）**：`max_total_turns`、`max_llm_requests`、`max_total_tokens`、`request_timeout_ms`。任一指标触顶立即安全挂起运行（状态置为 `paused_budget_cap`），保留全部已落盘账本并导出当前进度剧本，绝不失控烧钱。

---

## 9. M1 内核实施工作包拆解（待 M0 评审通过后按序执行）

为避免并行返工，M1 代码实施按以下 6 个有明确验收出口的工作包串行推进：

| 序号 | 工作包 | 可检验出口（Exit Artifact） |
| --- | --- | --- |
| **W1** | Monorepo 脚手架与 `packages/core` Zod 数据契约 | `pnpm typecheck` 与测试入口就绪；`worlds/lighthouse-bistro/` 全套 YAML/MD 与 `golden-sample` IR 100% 通过 Schema 校验 |
| **W2** | `packages/storage-fs` 只读加载器、追加账本与 `Take DAG` | 进程写锁、事件原子追加、任意 `seq` 分叉重拍读取与祖先快照重建单测 100% 通过 |
| **W3** | 四级 `PerspectiveFilter`、`LorebookEngine` 与三段式 `PromptCompiler` | 自动化断言测试证明：**零 `private / whisper` 跨角色泄露**，且连续多回合同一角色 `Zone S` 哈希 100% 恒定 |
| **W4** | `EpisodeRuntime`（微拍队列 + 两阶段 `RuleArbiter`）+ `ScriptedMockProvider` | 零网络离线确定性跑通 `ep01` 全集 5 拍（含耳语掩码与 `backfire` 喜剧反噬），编译产出合法的 `Script IR` |
| **W5** | `packages/exporters`（Markdown 剧本 + Phase A 单文件静态剧场 HTML）+ `apps/cli` | `soulreel validate / run / retake / export` 闭环可用；导出的单文件 `theater.html` 可直接在浏览器打开审阅舞台剧本与 X-Ray 内心 OS |
| **W6** | 首个真实模型通道适配器接入与 `ep01` 真实试戏验收 | 在预算护栏保护下完成 `lighthouse-bistro/ep01` 真实模型端到端推演，记录真实 Token/缓存诊断与剧场展示页 |
