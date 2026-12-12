# SoulReel 工程协作与架构红线（AGENTS.md）

> 本文档定义 SoulReel 仓库在设计、实现、测试与协作中的硬性工程约束。任何 Agent 或贡献者在修改代码与规范前，请先阅读 `PLAN.md`、`docs/architecture.md` 与 `docs/data-contracts.md`。

## 1. 语言与真源约定

- 文档、架构评审、默认提示词模板说明与提交沟通默认使用**简体中文**；代码标识符、Schema 字段名与协议枚举使用清晰一致的英文命名。
- **本地文件即唯一真相源（World-as-Files）**：
  - `worlds/<world-id>/` 下的静态编剧资产（`world.yaml`、`lorebook/*.yaml`、`cast/*.soul.md`、`episodes/epXX/episode.yaml`）在推演运行期**严格只读**。
  - 推演产生的事件账本、重拍分支（Takes）、状态快照与导出产物统一写入 `episodes/epXX/runs/<run-id>/`，严禁运行时反向覆盖或污染静态角色卡与世界设定文件。

## 2. 窄腰内核与依赖边界（Ports & Adapters）

- `packages/core` 只承载领域模型、端口接口（Ports）、总导演与微拍状态机（Director & Micro-Beat Runtime）、视野过滤器（Perspective Filter）、规则裁判契约（Rule Arbiter）、确定性提示词编译器（Prompt Compiler）、世界书触发器（Lorebook Engine）与 `Script IR` 编译器。
- **`packages/core` 严禁直接导入 UI 框架、HTTP 服务框架、文件系统 I/O 或任何特定大模型厂商 SDK**；所有外部能力必须通过 Core 定义的 Port 注入。
- CLI（`apps/cli`）与本地导演台服务（`apps/server` + `apps/web`）必须共用同一个 `packages/core`；前端不包含提示词拼装、视野裁剪或规则裁决逻辑。
- 同一运行目录（Run Directory）在同一时刻仅允许单一宿主持有写入锁，防止 CLI 与本地服务并发改写同一分支账本。

## 3. 视野隔离与缓存稳定性硬约束

- **零私密泄露红线**：角色 A 的 `inner_thought`、收到的 `director_cue`，以及角色 A 未参与的 `whisper` 明文台词，在任何情况下不得进入角色 B 的 `PromptPlan` 或公开剧本轨道。该约束必须有自动化断言测试覆盖。
- **三段式缓存友好布局（`S / H / D`）**：编译角色请求时必须严格遵守「`S` 静态前缀（整集字节级不变）→ `H` 角色亲历单调追加历史 → `D` 本回合瞬态世界状态/动态世界书/导演耳语」顺序，禁止将每回合变化的数据插入 `S` 区破坏 Prompt Caching。

## 4. 密钥安全与模型通道边界

- **密钥零落盘**：API Key 仅允许从运行环境变量或系统安全存储读取，**严禁**进入源码、配置文件、`run.manifest.json`、`ledger.jsonl`、`script.ir.json`、静态剧场 HTML、测试 Fixture、截图或终端日志。导出产物与 UI 仅允许记录脱敏的 `provider / channel / protocol / model` 标识。
- **通道严格隔离**：模型能力按 `provider × channel × protocol × model` 四元组显式声明与路由（例如专属套餐端点与通用 `/v1` 端点视为不同 `channel`）。禁止在未经用户配置许可的情况下自动跨通道、跨地域或向第三方代理转发凭据。

## 5. 外部兼容边界（Clean-Room 原则）

- SillyTavern 等外部生态资产仅作为数据格式与行为参考，通过 `packages/compat-st` 单向解析规范化为 SoulReel 自有结构，并输出明确的导入差异报告（`accepted / transformed / disabled / rejected`）。
- 独立实现解析与触发器，不复制外部项目源码、旧 DOM 脚本或前端插件体系。

## 6. 验证纪律与状态区分

- 严格区分四种状态：**设计待评审（Design Draft）**、**代码已实现（Implemented）**、**离线 Fake/Mock 验证通过（Mock Verified）**、**真实模型联调通过（Live Verified）**。未执行的验证不得标记为完成。
- 常规自动化测试默认使用确定性 `Fake / Scripted Mock Provider`，零外部网络依赖即可 100% 复现状态机、视野隔离与重拍分支。
- 真实模型联调必须显式启用，并强制配置单集最大回合数、单次超时、最大请求数与总 Token 预算护栏；缺少联调凭据时如实标记 `NOT_RUN / BLOCKED_EXTERNAL`。
- 仅在用户明确指令下执行 Git 远端推送或发布操作；不自动修改全局 Git 或系统环境配置。
