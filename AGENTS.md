# SoulReel 工程协作与架构红线（AGENTS.md）

> 本文档定义 SoulReel 仓库在架构演进、代码实现、测试验证与多智能体协作中的硬性工程约束。任何 Agent 或贡献者在修改规范与代码前，请先通读 `PLAN.md`、`docs/architecture.md` 与 `docs/data-contracts.md`。

## 1. 语言与文件真源约定

- 架构设计、评审文档、默认提示词说明与提交记录默认使用**简体中文**；代码标识符、Schema 字段与协议枚举使用语义清晰的英文命名。
- **世界即文件（World-as-Files），编剧源码与演播运行态严格物理分离**：
  - `worlds/<world-id>/` 下的静态世界设定（`world.yaml`、`lorebook/*.yaml`、`cast/*.soul.md`、`episodes/epXX/episode.yaml`）在推演运行期**严格只读**。
  - 推演产生的世界事实与认知账本（`ledger.jsonl`）、重拍分支树（`Take DAG`）与多视角导出产物统一写入 `episodes/epXX/runs/<run-id>/`，严禁运行期反向覆写静态角色与世界设定文件。

## 2. 窄腰内核与依赖边界（Hexagonal Ports & Adapters）

- `packages/core` 仅承载领域契约（Zod）、端口接口（Ports）、世界推演与微拍状态机（`EpisodeRuntime`）、空间与四级视野裁剪器（`PerspectiveFilter` / `EpistemicSlicer`）、规则裁判协议（`RuleArbiter`）、世界书引擎（`LorebookEngine`）、三段式提示词编译器（`PromptCompiler`）与多机位视角投影编译器（`NarrativeLensEngine` / `ScriptIRCompiler`）。
- **`packages/core` 严禁直接导入 UI 框架、HTTP 服务、文件系统 I/O 或任何特定大模型厂商 SDK**；所有外部 I/O、时钟、随机源均通过 Port 或显式不可变输入注入。
- CLI（`apps/cli`）与本地工作台服务（`apps/server` + `apps/web`）必须共用同一 `packages/core`；前端不持有视野裁剪、提示词拼装或规则裁决逻辑。
- 同一运行目录（`runs/<run-id>/`）在同一时刻仅允许单一宿主持有进程互斥写锁。

## 3. 世界事实真源与多视角认知隔离硬约束（Epistemic Invariants）

- **世界即权威（World-as-Authority）**：角色不得通过台词或动作文本直接篡改未经校验的物理状态；常规相邻移动走内核确定性拓扑校验，受阻/涉险/改变世界状态的意图必须经 `RuleArbiter` 裁决并生成显式 `WorldStatePatch` 后方可生效。
- **分场景感官隔离（Per-Location Sensory Isolation）**：跨房间连锁事件（如后厨操作引发大厅异响）必须拆分客观病因与**分场景感官投射（`sensory_by_location`）**；身处大厅的角色或旁观者仅允许接收大厅侧可感知的结果现象，严禁在文本中夹带未目击的后厨病因。
- **零私密越界红线**：角色 A 的 `inner_thought`、收到的 `director_cue`，以及角色 A 未参与的 `whisper` 明文台词，严禁进入角色 B（或旁观者 `bystander`）的 `PromptPlan` 与认知切片。
- **两阶段多机位投影红线（Slice Before Re-Narration）**：切换任意叙事视角（第一人称 / 限知第三人称 / 旁观者爽感视角 / 罗生门剪辑）时，**必须先经过 Stage 1 确定性代码认知切片（`EpistemicSlicer`）剥离不可见信息**，再交由 Stage 2 视图或重述器渲染；严禁把全知账本直接丢给大模型靠提示词“假装不知道”，且重述输出必须带 `source_seq_refs` 溯源引用，不得捏造账本外的因果事实。
- **三段式缓存友好前缀（`S / H / D`）**：角色推演上下文严格保持「`S` 静态前缀（整集字节级恒定）→ `H` 单调追加的亲历认知历史 → `D` 尾部瞬态状态/动态世界书/导演耳语」顺序，禁止将每回合变化的数据混入 `S` 区破坏 Prefix Prompt Caching。

## 4. 密钥安全与模型通道边界

- **密钥零落盘**：API Key 仅允许从运行环境变量或系统安全存储读取，**严禁**写入源码、配置文件、`run.manifest.json`、`ledger.jsonl`、`script.ir.json`、静态剧场 HTML、测试 Fixture 或日志。产物与 UI 仅允许展示脱敏的 `provider / channel / protocol / model` 标识。
- **通道严格隔离**：模型能力按 `provider × channel × protocol × model` 四元组显式声明与路由（专属套餐端点与通用端点视为不同 `channel`），严禁未经用户显式配置自动跨通道、跨地域或向第三方代理转发凭据。

## 5. 外部生态解耦准则（取其精华、去其糟粕）

- 核心领域模型保持完全独立，不绑定任何外部聊天软件或第三方框架的历史包袱。
- 外部社区资产（如角色卡 JSON/PNG、Fountain 剧本等）仅通过独立边缘转换包单向规范化导入，并输出明确的差异报告（`accepted / transformed / disabled / rejected`），严禁引入外部正则拼贴、宏脚本或旧 DOM 插件机制。

## 6. 验证纪律与四态区分

- 严格区分：**设计待评审（Design Draft）**、**代码已实现（Implemented）**、**离线 Mock 验证通过（Mock Verified）**、**真实模型联调通过（Live Verified）** 四种状态。
- 常规自动化测试默认使用零网络依赖的确定性 `ScriptedMockProvider`，100% 覆盖状态机、分场景视野无泄露、多视角确定性切片与 `Take DAG` 分叉。
- 真实模型联调必须显式启用并受双层预算护栏（回合数、请求次数、总 Token、单次超时）保护；缺少外部凭据时如实记录 `NOT_RUN / BLOCKED_EXTERNAL`。
- 仅在用户明确授权下执行 Git 远端推送或发布操作。
