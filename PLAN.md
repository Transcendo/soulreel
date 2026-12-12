# SoulReel 架构与实施计划（PLAN）

> **仓库**：`git@github.com:Transcendo/soulreel.git`
> **版本与状态**：`Draft v0.2`（M0 完整架构、数据契约与试播集黄金样片已就绪，**待人工评审确认后冻结并启动 M1 代码实现**）
> **定位**：开源、模型无关的叙事世界模拟器（World Creator）与单元剧剧本制片工作台
> **人工评审入口**：先看本文全局蓝图，再按 [`docs/review-checklist.md`](docs/review-checklist.md) 逐项确认即可进入 M1

---

## 1. 愿景与定位

**SoulReel** 试图回答一个创作与工程交叉的核心问题：

> 如何搭建一个可复用的「盒中世界工作台」，让创作者定义好世界铁律、角色灵魂（Soul）与单集关卡，放进任意大模型，由 **Master 导演** 与 **独立角色 Subagent** 共同推演，稳定产出**有灵魂、有戏剧反差、可随时喊卡重拍、可无缝对接 AI 视频制作的高质量单元剧剧本**？

### 核心驱动力
1. **服务原创故事创作（从单元剧切入收敛状态空间）**：
   放弃极易失控的超长篇网文连载，从结构清晰、角色张力极强的**单元剧**（如《海绵宝宝》《熊出没》《猫和老鼠》式的「稳固盒中世界 + 鲜明性格缺陷铁三角 + 单集事件关卡 + 集末弹性复位」）切入，让角色在信息不对称与性格执念的碰撞中自己长出戏、撞出冲突与笑点。
2. **面向 AI 视频时代的展示与生产闭环**：
   单元剧单集短小自洽（3～6 分钟体量）、2～4 个常驻场景与核心角色外观高度固定，天然契合 AI 视频与代码化视频（Vibe Coding Video / 动态漫）的视觉一致性锚点。V1 先死磕**把戏演活、把剧本磨成精品**，再通过标准中间表示（`Script IR`）流向静态剧场透视页、分镜生产包、配音与视频渲染管线。
3. **开源引擎框架 + 开源示范世界分层沉淀**：
   引擎内核与世界资产彻底解耦。社区既可以在浏览器里直接审阅和 Fork 示范单元剧（如首个试播世界 [`worlds/lighthouse-bistro/`](worlds/lighthouse-bistro/)），也可以将 SoulReel 作为通用世界创造器接入自己的原创世界与模型通道。

---

## 2. 参考生态与差异化演进

SoulReel 吸收成熟开源实践的工程精华，并针对“多角色戏剧冲突与剧本生产”做出关键演进：

| 参考来源 | 吸收的核心设计 | SoulReel 的演进与差异 |
| --- | --- | --- |
| **Hermes Agent** | 窄腰内核与边缘扩展；多模型无锁定插拔；`SOUL.md` 人格基底；隔离 Subagent 委派；Prompt Cache 友好前缀与配置/密钥分离 | 将通用个人助理范式转化为**总导演微拍调度 + 独立角色 Subagent 剧场推演**，引入导演耳语（`director_cue`）与戏剧护栏 |
| **SillyTavern** | 角色卡（Character Card）资产心智；按需触发的世界书（Lorebook）；多候选重生成（Swipe/Branching） | 从“人机单线聊天框”转向“多角色剧场与导演审片台”；以 Clean-Room 边缘适配器单向导入 ST 资产并生成差异报告，不耦合旧前端与 DOM 插件 |
| **World in Box（WIB）** | Hexagonal Core/Ports 边界；公私记录严格分离；确定性账本与非破坏性分支；Fake Provider 离线闭环先行；通道安全与密钥零落盘 | 从“用户参与式长对话”转向“节拍驱动的单元剧编导引擎”，引入**尝试与裁决分离的 Rule Arbiter**、**四级视野隔离**与面向视频的 **`Script IR`** |

---

## 3. 六条核心架构准则（v0.2 强化版）

1. **窄腰内核，能力放边缘（Narrow Waist Core, Capability at the Edges）**
   - `packages/core` 只承担核心推演职责：领域契约、`WorldState`、总导演与微拍调度（`Director & Micro-Beat Loop`）、四级视野过滤器（`Perspective Filter`）、规则裁判契约（`Rule Arbiter`）、三段式提示词编译器（`Prompt Compiler`）与 `Script IR` 编译器。
   - 内核零 UI、零 HTTP、零厂商 SDK 依赖；模型通道、文件系统持久化、ST 导入、静态剧场 HTML、分镜/配音/视频导出全部通过边缘适配器实现。

2. **模型无关，按职责/角色细粒度路由与通道隔离（Model-Agnostic & Channel-Safe Routing）**
   - 通过统一 `ProviderPort` 兼容主流云端 API（StepFun / DeepSeek / OpenAI / Anthropic / Gemini / OpenRouter 等）及本地模型（Ollama / vLLM），内置零成本确定性 `Fake / Scripted Mock Provider`。
   - 支持按职责槽位路由：`director`、`arbiter`、`character:<id>`、`storyboard` 可分别绑定最契合的模型；切换模型只改配置，不改代码。
   - **密钥零落盘与通道强隔离**：模型能力按 `provider × channel × protocol × model` 显式建模，禁止未经授权跨通道转发凭据；API Key 仅从环境变量或安全存储读取，永不进入任何账本、IR 或导出 HTML。

3. **世界即文件，源码与运行态分离，剧本即一等公民（World-as-Files & Script-First）**
   - 每个世界是一个人类可读、可用 Git 协作的纯文本目录（YAML + Markdown）。**静态编剧源码在运行期严格只读**；每次推演与重拍分支独立写入 `episodes/epXX/runs/<run-id>/`。
   - 守护**单元剧弹性复位（Elastic Status Quo）**：单集内可以把餐馆折腾得鸡飞狗跳，下集默认按 `world.yaml` 干净复位；跨集彩蛋与关系余温通过可选的 `memories/*.recap.yaml` 显式挂载，绝不污染 `SOUL.md`。
   - 所有下游展示、分镜与视频工具统一消费标准化的 `Script IR`。

4. **角色自主涌现 + 四级视野隔离 + 导演暗递潜台词（Soul Subagents, 4-Tier Fog of War & Director Cues）**
   - 核心角色由独立 Subagent 驱动，装载各自的 `SOUL.md`（欲望、性格缺陷、口癖习惯、底线秘密、Few-shot 语感锚点），杜绝单模型“一人分饰多角”带来的全知接话与声线同质化。
   - **四级可见度过滤（`scene` / `whisper` / `soliloquy` / `private`）**：不仅严格隔离跨场景事件与角色私有 `inner_thought`，还原生支持**同场景角落耳语（`whisper`）**——非参与者在场仅能看到“某两人在角落嘀咕”的动作掩码（`public_mask`）而听不到台词，直接催生偷听、脑补与误会等高能喜剧戏码。
   - **导演耳语（`director_cue`）与节拍禁令（`dramatic_guardrails`）**：总导演可在唤醒角色时暗递仅该角色本回合可见的潜台词纸条，并禁止角色在冲突铺垫期过早和解或破梗，解决多 Agent“礼貌开会没戏味”的通病。

5. **尝试与裁决分离 + 微拍托管（Two-Phase Attempt/Verdict & Micro-Beat Delegation）**
   - **解决串行延迟**：总导演一次可下发 `1..3` 步的微拍对话队列（Micro-Beat Queue），纯对话拌嘴回合（`intent: null`）直接在角色间顺畅轮转，无需每句话都调一次总导演与裁判，LLM 调用次数降低约 40%～50%。
   - **解决“动作先演完、裁决后判败”的穿帮悖论**：当角色试图改变世界物理/规则状态（`intent != null`）时，其 `action` 严格限定为**尝试动作**（如“伸手去撬锁”），随即中断微拍队列唤醒 **Rule Arbiter**，结合世界铁律裁决出 `success | partial | backfire（喜剧反噬） | blocked` 及公开结果描写，并原子更新 `WorldState`。

6. **总编剧主权、非破坏性重拍（Take DAG）、三段式缓存友好与预算护栏**
   - 推演全过程写入追加式 `Event Ledger（ledger.jsonl）`。创作者随时可喊 **“卡（Cut）”**，注入导演批注并从任意事件序号 `fork` 出新重拍分支（`Take A` vs `Take B`），共享祖先历史与稳定 `entry_id`，不覆盖旧稿。
   - **三段式上下文栈（`S` 静态前缀 → `H` 角色单调亲历历史 → `D` 尾部瞬态世界书/状态/导演耳语）**，确保同一角色在整集推演中 `S + H` 前缀最大化命中 Prompt Cache。
   - 强制执行 Episode 与 Beat 双层回合数、请求次数与 Token 预算熔断护栏。

---

## 4. 总体分层架构图

```mermaid
flowchart TB
    subgraph L1["1. 创作与导演工作台 (Apps Layer)"]
        CLI["apps/cli<br/>validate / run / step / cut / retake / export"]
        SRV["apps/server + apps/web (Phase B)<br/>本地单写锁服务 · 交互审片 · Take 对比"]
    end

    subgraph L2["2. 世界资产与运行存储层 (World-as-Files & Run Storage)"]
        SRC["静态编剧源码 (只读)<br/>world.yaml · lorebook/*.yaml<br/>cast/*.soul.md · episode.yaml · memories/"]
        RUNS["演播运行目录 (episodes/epXX/runs/run-id/)<br/>run.manifest.json · ledger.jsonl (Take DAG)<br/>exports/take-id/"]
        ST["packages/compat-st (M3)<br/>SillyTavern 角色卡/世界书单向导入 + 差异报告"]
        ST -.规范化转换.-> SRC
    end

    subgraph L3["3. 窄腰推演内核 (packages/core · 零 SDK/UI 依赖)"]
        DIR["Master Director & Micro-Beat Scheduler<br/>节拍掌控 · 微拍队列(1..3步) · 抛变数 · 递耳语(director_cue)"]
        TRIG["Lorebook Engine<br/>常驻(S区) vs 动态触发(D区) · 逻辑回合 sticky/cooldown"]
        FOG["4-Tier Perspective Filter<br/>scene / whisper(含掩码) / soliloquy / private"]
        COMP["Deterministic Prompt Compiler<br/>S(静态前缀) -> H(单调亲历) -> D(尾部瞬态)"]
        SUB["Character Subagent Runner<br/>输出 inner_thought / action / dialogue / visibility / intent"]
        ARB["Two-Phase Rule Arbiter & WorldState<br/>仅在 intent!=null 时触发 · success/partial/backfire/blocked"]
        IRC["Script IR Compiler<br/>稳定层级 ID · 公私双轨索引"]

        DIR --> TRIG
        DIR --> FOG
        TRIG --> COMP
        FOG --> COMP
        COMP --> SUB
        SUB -->|"intent == null: 直接落账并继续微拍"| RUNS
        SUB -->|"intent != null: 挂起尝试并中断微拍"| ARB
        ARB -->|"裁决结果 + WorldState Patch"| RUNS
        RUNS -->|"快照与可见历史"| DIR
        RUNS -->|"按角色裁剪历史"| FOG
        RUNS --> IRC
    end

    subgraph L4["4. 模型路由与通道适配层 (packages/provider)"]
        ROUTER["Model Router & Budget Guard<br/>按槽位路由 · provider×channel×protocol×model 隔离"]
        P_MOCK["Fake / Scripted Mock Provider (离线确定性基准)"]
        P_CLOUD["OpenAI-Compat / StepFun Step Plan / DeepSeek / Anthropic / Gemini"]
        P_LOCAL["Local Ollama / vLLM"]
        ROUTER --- P_MOCK
        ROUTER --- P_CLOUD
        ROUTER --- P_LOCAL
    end

    subgraph L5["5. 标准产物与边缘导出层 (packages/exporters)"]
        IR["Script IR (script.ir.json)<br/>scenes -> beats -> entries (含可见度、状态快照与 X-Ray 调试引用)"]
        OUT_MD["可读剧本 (Markdown / Fountain)"]
        OUT_HTML["单文件静态剧场透视页 (Phase A · theater.html)<br/>剧本舞台 + 一键透视内心 OS/导演耳语 + WorldState 联动面板"]
        OUT_SB["分镜生产包 (M4 · storyboard.json)<br/>镜头卡 · 角色视觉锚点 · 配音情绪表 -> 对接代码化/AI 视频"]
        IRC --> IR
        IR --> OUT_MD
        IR --> OUT_HTML
        IR --> OUT_SB
    end

    CLI <--> L3
    SRV <--> L3
    SRC --> L3
    DIR <--> ROUTER
    SUB <--> ROUTER
    ARB <--> ROUTER
```

---

## 5. 核心推演闭环（微拍托管 + 尝试与裁决分离）

每一集围绕 4～6 个戏剧节拍（`Beat`）循环推进。相比“每句话调三次大模型”的朴素串行做法，v0.2 采用**微拍队列 + 按需中断裁决**机制：

```mermaid
sequenceDiagram
    participant H as 创作者 (总编剧)
    participant D as Master Director
    participant S as Micro-Beat Scheduler
    participant F as Perspective Filter & Compiler
    participant C as Character Subagent
    participant A as Rule Arbiter & WorldState
    participant L as Event Ledger (Take DAG)

    H->>D: 加载只读世界资产 + episode.yaml（初始化 run-id / take-root）
    loop 按 Beat 推进（受 Beat 与 Episode 双层预算护栏约束）
        D->>L: 读取当前 WorldState 与本拍进度
        D->>S: 下发场景/环境事件 + 微拍队列(1..3步，含各步专属 director_cue)
        loop 微拍队列消费（未超拍上限且无中断）
            S->>F: 选中当前行动角色 + 注入本步 director_cue
            F->>C: 编译三段式 Prompt [S 静态前缀 | H 亲历历史 | D 瞬态状态+世界书+耳语]
            C-->>S: 返回 {inner_thought, emotion, action, dialogue, visibility, intent}
            alt intent == null（纯对话 / 神态反应 / 同场耳语）
                S->>L: 立即提交演出事件（whisper 自动生成旁人掩码；private 仅本人可见）
            else intent != null（试图移动 / 抢夺 / 操作机关 / 触发铁律）
                S->>L: 记录角色「尝试动作（Attempt）」并中断剩余微拍队列
                S->>A: 提交 intent + WorldState + 世界铁律裁决
                A-->>L: 写入裁决事件（success / partial / backfire / blocked）并原子更新 WorldState
                A-->>D: 唤醒总导演基于新状态重新调度下一微拍
            end
            opt 创作者随时喊“卡 (Cut)”
                H->>D: 暂停 / 注入导演批注 / 从指定序号 Fork 新分支 (take-02) 重拍对比
            end
        end
    end
    L->>H: 编译输出 Script IR -> Markdown 剧本 / 单文件静态剧场 HTML / 分镜包
```

---

## 6. 配套详细设计文档索引

为便于分模块评审与后续按契约实施，详细技术方案拆分为以下规范文档与黄金样片：

| 文档 / 资产路径 | 解决的核心问题 |
| --- | --- |
| [`docs/review-checklist.md`](docs/review-checklist.md) | **【人工评审主入口】** 核心设计取舍摘要、4 项待拍板决策默认值确认单、M1 启动准入条件 |
| [`docs/architecture.md`](docs/architecture.md) | Monorepo 包依赖边界、组件职责矩阵、状态机、四级视野过滤算法、三段式缓存布局、Take 分支存储与通道安全规范 |
| [`docs/data-contracts.md`](docs/data-contracts.md) | `world.yaml`、`*.soul.md`、`lorebook/*.yaml`、`episode.yaml`、运行时 LLM 结构化输出、`ledger.jsonl` 与 `Script IR v0.1` 完整契约 |
| [`docs/viewer-and-workbench.md`](docs/viewer-and-workbench.md) | Phase A 单文件静态剧场透视页（X-Ray 模式 + WorldState 联动）与 Phase B 本地导演工作台 UX 及技术方案 |
| [`worlds/lighthouse-bistro/`](worlds/lighthouse-bistro/) | **【原创试播世界提案】** 《雾港7号灯塔餐吧》完整设定、3 位核心角色 `SOUL.md`、世界书、`ep01` 五拍蓝图，以及 **`golden-sample/` 黄金样片（含 `Script IR` 实例与可读舞台剧本对照）** |

---

## 7. 计划仓库目录结构（Hexagonal Monorepo）

```text
soulreel/
├── PLAN.md                         # 总体愿景、架构准则与分阶段路线图（本文档）
├── README.md                       # 开源项目主页、架构速览与试播集入口
├── AGENTS.md                       # 工程红线、窄腰边界、密钥通道安全与验证纪律
├── LICENSE                         # 代码开源协议（默认 MIT）
├── docs/
│   ├── review-checklist.md         # M0 人工评审清单与决策确认表
│   ├── architecture.md             # 内核运行时架构、视野隔离、缓存与重拍分支规范
│   ├── data-contracts.md           # 世界文件 Schema、I/O 契约与 Script IR v0.1 规范
│   └── viewer-and-workbench.md     # 静态剧场透视页（Phase A）与本地导演台（Phase B）方案
├── packages/                       # [M1 启动脚手架]
│   ├── core/                       # 纯净推演内核（Domain / Ports / Director / Filter / Arbiter / Compiler / IR）
│   ├── provider/                   # 模型路由、通道能力、预算护栏、Fake/Mock 与真实模型适配器
│   ├── storage-fs/                 # 只读世界资产加载、JSONL 事件账本、Take DAG 与原子快照
│   ├── exporters/                  # Script IR -> Markdown/Fountain、单文件静态剧场 HTML、Storyboard JSON
│   └── compat-st/                  # [M3] SillyTavern 角色卡 (JSON/PNG) & 世界书单向导入与差异报告
├── apps/                           # [M1~M3 分阶段交付]
│   ├── cli/                        # [M1] 命令行工作台（validate / run / step / cut / retake / export）
│   ├── server/                     # [M3] 本地 HTTP/SSE 宿主服务（单目录写锁，与 CLI 共核）
│   └── web/                        # [M3] 本地交互式导演审片与重拍工作台
├── worlds/
│   └── lighthouse-bistro/          # M0 原创示范世界：《雾港7号灯塔餐吧》
│       ├── world.yaml              # 世界圣经、3 个常驻场景与 4 条喜剧铁律
│       ├── lorebook/               # 常驻与条件触发世界书
│       ├── cast/                   # 3 位核心角色灵魂（captain_hu / chef_lin / apu）
│       └── episodes/
│           └── ep01/
│               ├── episode.yaml    # 第 1 集《金船锚神秘暗访日》五拍蓝图
│               └── golden-sample/  # 手工精校的 Beat 2 Script IR 黄金样片与舞台预览
└── tests/                          # [M1] Fake Provider 全链路确定性测试、零私密泄露断言与契约回归套件
```

---

## 8. 推荐工程默认值 vs 待人工评审确认项

为保证方案完整闭环、可立即进入工程实施，本方案已按最佳匹配设定**推荐工程默认值**；人工评审只需确认或调整下表中的关键项（详见 [`docs/review-checklist.md`](docs/review-checklist.md)）：

| 决策维度 | 本方案设定的推荐默认值 | 选型依据与可调范围 |
| --- | --- | --- |
| **1. 主开发语言与工具链** | **TypeScript (`strict`, ESM) + Node.js 24 LTS + `pnpm` workspace + `zod`** | 与现有 `world-in-box` 同栈；`WorldState` 与 `Script IR` 类型可从内核零胶水直通静态剧场 HTML 生成器与 M3 Web 导演台；M4 边缘视频工具通过标准 JSON 文件解耦，不受内核语言限制 |
| **2. 首个示范世界（Pilot World）** | **《雾港7号灯塔餐吧》（`lighthouse-bistro`）** | 100% 原创无版权包袱；3 固定场景 + 3 互补缺陷主角 + 蒸汽锅炉/传声铜管物理喜剧铁律，完美契合单元剧推演与后续视觉化展示（已在 `worlds/lighthouse-bistro/` 提供完整草案与样片，支持替换为你的其他原创构想） |
| **3. 首批模型通道优先级** | **`Scripted Mock`（M1 基线）+ `OpenAI-Compatible 通用通道` + `StepFun Step Plan 专属通道`** | 离线测试 100% 用 Mock；真实试戏优先打通你手头现成可用的通道（按 `provider × channel × protocol × model` 严格隔离配置，后续按需扩展 Anthropic / Gemini / Ollama） |
| **4. 开源协议组合** | **引擎代码 `MIT` + 原创示范世界资产 `CC-BY-4.0`** | 最大化开源框架传播友好度，同时保护原创示范世界与角色设定的署名权 |

---

## 9. 分阶段路线图与硬性验收出口（Exit Criteria）

严格区分「设计就绪」「代码实现」「Mock 离线验证通过」「真实模型联调通过」四种状态：

| 阶段 | 核心目标 | 关键交付物 | 硬性验收出口（Exit Criteria） |
| --- | --- | --- | --- |
| **M0：架构冻结与试播世界定稿**（当前待评审） | 锁定核心契约、技术栈与试播世界黄金样片 | `PLAN.md` v0.2、`docs/*` 三份详设规范、`worlds/lighthouse-bistro/` 完整设定与 `golden-sample/`、`review-checklist.md` | 人工评审确认架构契约与黄金样片戏味，冻结 v0.2 基线 |
| **M1：窄腰内核 MVP + Phase A 剧场初版** | 跑通端到端推演闭环并可视化审片 | Workspace 脚手架、`zod` 契约校验、`Fake/Mock` + 首个真实通道、`Director + Micro-Beat + Filter + Arbiter + Ledger`、CLI、Markdown 与基础静态剧场 HTML 导出 | ① `Fake Provider` 离线 100% 确定性跑通全集；② 自动化测试断言**零内心 OS / 耳语跨角色泄露**及 **`S` 区前缀字节级不变**；③ 真实模型完整演完 `ep01` 并导出可浏览器打开的剧场页 |
| **M2：剧本精磨闭环（重拍、世界书、多模型对戏）** | 把 `ep01` 打磨成可公开发布的高水准单元剧 | 按角色槽位多模型路由、Lorebook 逻辑回合 `sticky/cooldown` 触发、CLI 喊卡批注与 `Take DAG` 分幕重拍对比、完整版三栏静态剧场透视页（含 Take 切换与 WorldState 联动） | 使用真实模型通过重拍迭代产出创作者满意的 `ep01` 定稿剧本，静态剧场 HTML 可零依赖直接部署 GitHub Pages 展示 |
| **M3：本地 Web 导演台 & ST 生态导入** | 提升持续编导效率并打通存量角色卡生态 | `apps/server`（单写锁 + SSE）+ `apps/web` 本地导演台、`packages/compat-st` 单向导入器与差异报告、集末可选记忆胶囊 `memories/*.recap.yaml` | Web 与 CLI 共核操作一致；能在网页端暂停、批注、左右对比 Take A/B 并择优；导入 ST 角色卡/世界书并跑通 `ep02` |
| **M4：分镜与代码化/AI 视频生产桥接** | 打通“定稿剧本 → 视觉样片”边缘管线 | `Script IR -> Storyboard JSON` 生产包导出器（镜头景别提示、固定角色/场景视觉锚点、台词情绪与时长估算）+ 下游视频渲染/配音对接示例 | 基于 `ep01` 定稿 `Script IR` 一键生成完整分镜生产包，并跑通至少 1 支可展示的单元剧片段/动态样片 |
