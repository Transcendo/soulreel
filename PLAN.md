# SoulReel 架构与实施计划（PLAN）

> **仓库**：`git@github.com:Transcendo/soulreel.git`
> **版本与状态**：`Draft v0.3`（升级「叙事世界模型 + 多机位视角自由投影」核心架构，待人工评审与交叉复核后冻结启动 M1）
> **定位**：开源、模型无关的 **叙事世界模型（Narrative World Model）与多视角单元剧制片工作台**
> **核心理念**：**One World Truth, Arbitrary Narrative Lenses** —— 一次盒中世界推演，自由切换上帝全知、第一人称、限知跟拍与**旁观者爽感视角**
> **评审与复核入口**：[`docs/review-checklist.md`](docs/review-checklist.md)

---

## 1. 愿景与核心洞察

**SoulReel** 试图从底层解决 AI 故事创作与短剧/漫剧制片中的一个根本矛盾：

> **同一个故事，用不同视角讲出来，戏剧张力天差地别。**
> 为什么很多高赞爽剧、反差喜剧和悬疑短片，从**旁观者/路人视角（Bystander POV）**看比从主角第一人称看更震撼、更 awesome？因为主角视角看到的是后台的日常或狼狈算计，而旁观者只看到极具冲击力的外部结果与脑补反差！

然而，现有绝大多数 AI 写剧本或 AI 短剧工具都是**“单线文本流水线”**——让一个编剧 Agent 从头到尾吐出一份死剧本，既没有底层的**客观世界状态与多主体认知差**，也无法在故事发生后自由切换任何人的视角去观察和重述。

### SoulReel 的破局思路：像构建「世界模型」一样构建叙事工作站

1. **底层是「盒中世界模型（World & Epistemic Model）」，而非一次性剧本生成器**：
   从结构扎实、极易控制一致性且张力极强的**单元剧**（固定 2～4 个常驻地标 + 鲜明性格缺陷主役 + 在场旁观烘托席 + 单集事件关卡 + 集末弹性复位）切入。引擎推演产出的是**客观世界事实 + 每个在场个体（含主役与旁观者）的感官切片与认知状态账本（`Epistemic World Ledger`）**。
2. **上层是「多机位叙事摄影机（Multi-POV Narrative Lens Engine）」**：
   世界推演落盘后，工作站就像拥有一台可自由附着在任何人身上的虚拟摄影机——创作者可以**零成本随时切换到任意主役、对手、甚至角落吃瓜旁观者的视角**，查看他当时当地真正看到、听到、误解了什么，并一键将该视角编译为**旁观者爽剧版、第一人称独白版、限知第三人称电影版、上帝全知群像版或罗生门反转剪辑版**剧本与分镜。
3. **面向 AI 视频与代码化视频生产的一致性中间层**：
   先在世界模型与多视角工作台上把“戏核、信息差与最佳叙事机位”打磨到极致，再通过带机位元数据的标准 **`Script IR`** 流向单文件剧场透视页、分镜生产包（含主观/过肩/旁观仰视景别锚点）、配音与视频渲染工具链。

---

## 2. 开源生态精华吸收与反模式摒弃（取其精华、去其糟粕）

SoulReel 不依附于任何既有工具的历史架构，而是广泛吸收 GitHub 前沿开源探索的工程精华，同时坚决砍掉各自场景下的历史糟粕：

| 开源领域与代表探索 | 吸收的核心精华（What We Absorb） | 摒弃的历史糟粕（What We Reject） |
| --- | --- | --- |
| **生成式多智能体世界模型**<br>*(DeepMind Concordia / AllTheWorldAPlay / Generative Agents)* | **World-as-Authority（世界即权威）**：角色意图须先经世界规则结算再成为事实；**客观发生（Ground Truth）与主体感知（Observation）严格解耦**；可组合的角色/环境实体设计 | 摒弃无戏剧节拍约束的“开放沙盒漫无目的闲聊”（聊上百轮无核心冲突），以及每回合全员轮询带来的高昂 Token 浪费 |
| **导演-演员协同与叙事分层研究**<br>*(CoDi / StoryBox / FicWorld)* | **Top-Down 导演节拍控制 + Bottom-Up 角色性格涌现**；吸收经典叙事学 **`Fabula`（底层世界事实推演）与 `Syuzhet`（表层多视角叙事重述）两层分离**思想 | 摒弃每步串行调用 4～6 次大模型（反思→规划→动作→结算→叙事）的沉重延迟链；改用**微拍队列 + 按需中断裁决** |
| **AI 漫剧与多智能体视频管线**<br>*(ViMax / VideoAgents / Kineo)* | **人工签收门禁（Human Sign-off Gates）**（未确认剧本绝不盲跑昂贵下游生成）；跨镜头角色与场景固定视觉锚点（`visual_anchor`）；结构化分镜与机位交接契约 | 摒弃“一句话直出单线死剧本”的伪多智能体流水线与动辄几十上百个专职 Agent 的部门膨胀（无底层世界模型、无真实信息差） |
| **动态世界书与角色资产心智**<br>*(社区 Lorebook / Fountain 开放剧本生态)* | 纯文本可读资产（YAML / Markdown / Fountain）；按场景、关键词与状态标签动态激活并受显式 Token 预算约束的 **Lorebook** 机制 | **彻底摒弃 1v1 人机聊天框心智**、脆弱的正则/宏字符串拼贴（Prompt Soup）与前端 DOM 脚本耦合 |

---

## 3. 七条核心架构准则（v0.3）

1. **窄腰内核，能力放边缘（Narrow Waist Core, Capability at the Edges）**
   - `packages/core` 严格保持零 UI、零 HTTP、零文件系统 I/O、零特定大模型 SDK 依赖。
   - 内核只聚焦五件事：`WorldState & RuleArbiter`、`Director & Micro-Beat Runtime`、`Epistemic Perspective Slicer`、`Deterministic Prompt Compiler`、`Narrative Lens & Script IR Compiler`。所有模型通道、持久化、静态剧场页与下游视频对接均置于边缘适配器。

2. **世界事实与叙事视角彻底解耦（One World Truth, N Narrative Lenses）**
   - 推演引擎记录的是**多维世界认知账本（`Epistemic World Ledger`）**：同时保存客观因果、**分场景感官投射（`sensory_by_location`）**、四级可见度边界与各主体的私有心理。
   - **先确定性切片，后视角重述（Slice Before Re-Narration）**：切换任意角色或旁观者视角时，必须先由纯代码确定性剥离该视角不可见的一切后厨病因、他人内心 OS 与耳语明文，从信息论根源杜绝大模型重述时的“全知泄密”。

3. **主役驱动 + 旁观烘托分层角色生态（Core Cast & Foil/Witness Tiering）**
   - 将世界中的人物分为 **`Core Cast`（核心主役，2～4 人，主动推进剧情与冲突）** 与 **`Foil / Witness`（在场旁观者/烘托席，0～N 人，拥有真实空间位置与认知偏见滤镜，仅在关键高潮触发轻量反应脉冲或提供旁观视角机位）**，同时支持事后在任意场景放置**零模拟成本的虚拟空间旁观机位（`Virtual Spatial Bystander`）**。
   - 既保留了爽剧/反差喜剧中至关重要的“路人震惊烘托感”，又绝不让路人抢走主线方向盘或烧穿 Token 预算。

4. **微拍队列托管 + 尝试与裁决两阶段分离（Micro-Beat Queue & Two-Phase Verdict）**
   - **微拍免调轮转 + 确定性常规移动**：总导演一次下发 `1..3` 步微拍队列（含私密 `director_cue`）；纯对话拌嘴与未上锁相邻房间移动由内核零裁判调用直接流转，串行调用立减 40%～50%。
   - **涉险意图先尝试、后裁决**：凡涉及撬锁、夺宝、违规操作机关等改变世界规则状态的 `intent`，角色只准输出**尝试动作**，随即中断队列唤醒 `RuleArbiter` 依据世界铁律裁决 `success / partial / backfire（喜剧反噬） / blocked`，彻底根治“动作先写成功、裁判后判失败”的穿帮。

5. **世界即文件，源码与运行态物理隔离（World-as-Files & Elastic Reset）**
   - `worlds/<id>/` 下的 YAML + Markdown 设定在运行期严格只读，Git Diff 干净可协作；运行账本与重拍分支树（`Take DAG`）独立落入 `episodes/epXX/runs/<run-id>/`。
   - 守护**单元剧弹性复位**：单集内可以把世界折腾得天翻地覆，下集默认按 `world.yaml` 干净复位，跨集余温通过可选 `memories/*.recap.yaml` 显式挂载。

6. **模型无关、细粒度槽位路由与通道强隔离（Model-Agnostic & Channel-Safe）**
   - `director`、`arbiter`、`character:<id>`、`foil:default`、`lens_narrator` 可按职责分别绑定最擅长的云端或本地模型，内置离线确定性 `ScriptedMockProvider`。
   - 严格按 `provider × channel × protocol × model` 隔离通道能力与环境变量密钥，**API Key 零落盘、零入账、零导出**。

7. **总编剧主权、非破坏性重拍、三段式缓存前缀与双层预算护栏**
   - 任意回合可喊“卡（Cut）”注入批注并 `O(1)` 分叉出 `Take A / Take B` 对照审片。
   - 严格执行 **`S`（整集恒定静态前缀）→ `H`（单调追加亲历历史）→ `D`（尾部瞬态世界书/状态/导演耳语）** 三段式编译，最大化命中 Prefix Prompt Cache；受单拍与全集双层 Token/回合熔断保护。

---

## 4. 总体分层架构图（World Model + Multi-POV Lens Workstation）

```mermaid
flowchart TB
    subgraph L1["1. 多视角剧场与导演工作站 (Workstation & Apps Layer)"]
        CLI["apps/cli<br/>validate / simulate / cut / retake / lens / export"]
        WB["工作台视图 (Phase A: 单文件剧场 HTML | Phase B: 本地交互导演台)<br/>🎥 任意视角秒切 · 左右双视角对照 (如 后台真相 vs 旁观者爽感) · Take 对比"]
    end

    subgraph L2["2. 世界资产与认知账本存储层 (World-as-Files & Epistemic Storage)"]
        SRC["静态世界资产 (运行期只读)<br/>world.yaml (拓扑+铁律) · lorebook/*.yaml<br/>cast/*.soul.md (Core 主役 + Foil 旁观席) · episode.yaml"]
        LEDGER[("Epistemic World Ledger (runs/run-id/ledger.jsonl)<br/>客观因果事实 + 分场景感官面 (sensory_by_location)<br/>+ 四级可见度掩码 + 各主体私有内心 OS + Take DAG")]
    end

    subgraph L3A["3A. 窄腰推演内核：世界事实生成 (packages/core/simulation)"]
        DIR["Master Director & Micro-Beat Scheduler<br/>节拍掌控 · 微拍队列(1..3步) · 暗递潜台词(director_cue)"]
        TRIG["Lorebook Engine<br/>常驻(S区) vs 动态触发(D区) · 逻辑回合时钟"]
        FOG["Spatial & 4-Tier Perspective Filter<br/>按在场时空裁剪 scene / whisper(掩码) / soliloquy / private"]
        COMP["S / H / D Prompt Compiler<br/>静态前缀恒定 · 缓存友好"]
        ACT["Actor & Foil Runner<br/>主役表演输出 + 关键高潮旁观者轻量反应脉冲"]
        ARB["Rule Arbiter & WorldState Authority<br/>常规移动确定性校验 · 涉险意图裁决(含 backfire) + 分场景感官投射"]

        DIR --> TRIG
        DIR --> FOG
        TRIG --> COMP
        FOG --> COMP
        COMP --> ACT
        ACT -->|"纯对话 / 常规相邻移动"| LEDGER
        ACT -->|"intent != null (挂起尝试并中断微拍)"| ARB
        ARB -->|"客观状态变更 + 分房间感官结果"| LEDGER
        LEDGER -->|"全局快照"| DIR
        LEDGER -->|"局内历史"| FOG
    end

    subgraph L3B["3B. 多机位视角投影内核：同一故事 N 种讲法 (packages/core/lenses)"]
        SLICE["Stage 1: Epistemic Slicer (纯代码零 LLM · 绝对防泄密)<br/>按目标机位剥离未目击病因、他人 OS 与后台秘密"]
        LENS["Stage 2: Narrative Lens & Camera Compiler<br/>① Instant Viewport (0 Token 即时认知透视)<br/>② Grounded Re-Narrator (带溯源校验的机位重述与景别编排)"]
        L1_MODES["五大标准机位 (Lens Modes)<br/>🌐 上帝全知 (Omniscient) | 🍿 旁观者爽感 (Bystander Witness)<br/>👁️ 第一人称 (1st-Person) | 🎬 限知跟拍 (3rd-Limited) | 🔀 罗生门蒙太奇"]

        LEDGER --> SLICE
        L1_MODES --> SLICE
        SLICE --> LENS
    end

    subgraph L4["4. 模型路由与通道适配层 (packages/provider)"]
        ROUTER["Slot Model Router & Budget Guard<br/>director / arbiter / character:* / foil / lens_narrator"]
        PROVIDERS["ScriptedMock | StepFun | DeepSeek | OpenAI | Anthropic | Gemini | Local Ollama/vLLM"]
        ROUTER --- PROVIDERS
    end

    subgraph L5["5. 多视角标准产物与边缘导出层 (packages/exporters)"]
        IR["Multi-POV Script IR v0.3 (script.ir.json)<br/>承载基准事件流 + 多视角投影变体 + 镜头机位锚点 (camera_pov)"]
        OUT1["多视角剧本导出 (Markdown / Fountain)<br/>同一集可分别导出：群像舞台版 / 旁观者爽剧版 / 主角独白版"]
        OUT2["单文件多视角剧场工作台 (theater.html)<br/>离线秒切任意角色与旁观者视野 + 双栏反差对照 + WorldState 联动"]
        OUT3["分镜与 AI 视频生产包 (M4 · storyboard.json)<br/>绑定主观/过肩/旁观仰视机位 Prompt + 角色视觉一致性锚点"]

        LENS --> IR
        IR --> OUT1
        IR --> OUT2
        IR --> OUT3
    end

    CLI <--> L3A
    CLI <--> L3B
    WB <--> L3B
    WB -.Phase B 交互重拍.-> L3A
    SRC --> L3A
    L3A <--> ROUTER
    L3B <--> ROUTER
```

---

## 5. 双闭环工作流：「一次盒中世界推演」+「任意机位视角投影」

```mermaid
sequenceDiagram
    participant U as 创作者 (总导演)
    participant D as Director & Micro-Beat
    participant A as Core Cast & Foil Witnesses
    participant R as Rule Arbiter & WorldState
    participant W as Epistemic World Ledger
    participant S as Epistemic Slicer (零 LLM)
    participant N as Lens Compiler & Viewer

    rect rgb(245, 248, 252)
    Note over U,W: 阶段一：盒中世界推演闭环（产出唯一客观与认知真源）
    U->>D: 加载世界资产 + episode.yaml（启动 run-id / take-root）
    loop 按戏剧节拍 Beat 推进（双层预算护栏）
        D->>A: 下发微拍队列(1..3步) + 角色专属私密 director_cue (S+H+D 缓存前缀)
        A-->>D: 输出 {inner_thought, action, dialogue, visibility, move_to?, intent?}
        alt 纯对话 / 耳语 / 常规相邻房间移动 (intent == null)
            D->>W: 校验移动并直接落账（whisper 自动为同场他人生成动作掩码）
        else 涉险或改变世界规则状态 (intent != null)
            D->>R: 记录「尝试动作」，中断微拍队列提交裁决
            R-->>W: 裁决 success/partial/backfire/blocked + 更新 WorldState + 分房间写入 sensory_by_location
            opt 高潮事件触发在场旁观席 (Foil Pulse)
                D->>A: 唤醒同场 Foil 旁观角色输出 1 句外部震惊/脑补反应写入账本
            end
        end
        opt 创作者随时喊“卡 (Cut)”
            U->>D: 注入导演批注，从任意 seq O(1) 分叉新分支 (take-02) 重拍
        end
    end
    end

    rect rgb(253, 248, 242)
    Note over U,N: 阶段二：多机位视角自由切镜闭环（无需重跑世界物理推演！）
    U->>S: 选择任意观察机位（如：🍿 旁观者4号桌老水手 / 👁️ 胡船长第一人称 / 🔀 罗生门反转）
    S->>W: 确定性剥离该机位未目击的后厨病因、他人内心 OS 与非本人耳语
    S->>N: 输出绝对无泄密的认知事实切片 (EpistemicSlice)
    alt 即时工作台审阅 (Instant Viewport · 0 Token)
        N-->>U: 毫秒级切换该人物眼中的事件流、误解链与双栏真相反差对照
    else 导出特定视角定稿剧本 / 分镜 (Grounded Lens Compilation)
        N-->>U: 编译输出对应人称与机位景别的 Script IR / 爽剧剧本 / Storyboard JSON
    end
    end
```

---

## 6. 配套详细设计文档与多视角黄金样片索引

| 文档 / 资产路径 | 核心内容 |
| --- | --- |
| [`docs/review-checklist.md`](docs/review-checklist.md) | **【人工评审与交叉复核清单】** 核心架构不变量自检表、设计取舍、4 项拍板默认值与 M1 工作包 |
| [`docs/architecture.md`](docs/architecture.md) | Hexagonal 依赖边界、微拍与两阶段裁决状态机、分场景感官投射、主役/旁观分层调度、**两阶段多机位视角引擎（`EpistemicSlicer` + `LensRenderer`）**、`S/H/D` 缓存契约与 `Take DAG` |
| [`docs/data-contracts.md`](docs/data-contracts.md) | `world.yaml`、`*.soul.md`（含 `core / foil` 分层）、`lorebook/*.yaml`、`episode.yaml`、运行时 I/O、认知账本与 **`Multi-POV Script IR v0.3`（含 `LensSpec` 与机位景别契约）** |
| [`docs/viewer-and-workbench.md`](docs/viewer-and-workbench.md) | **多视角剧场工作站设计**：视角机位切换器、**「后台狼狈真相 vs 旁观者爽感画面」双栏同步对照视图**、单文件离线剧场 HTML（Phase A）与本地交互导演台（Phase B） |
| [`worlds/lighthouse-bistro/`](worlds/lighthouse-bistro/) | **【原创试播世界 + 多视角黄金样片】** 《雾港7号灯塔餐吧》（3 主役 + 1 在场旁观老水手 `old_zhou`），`golden-sample/` 直接提供同一幕戏在**上帝全知 / 胡船长第一人称 / 旁观者爽感视角**下的三版同源对照！ |

---

## 7. 计划仓库目录结构（Hexagonal Monorepo）

```text
soulreel/
├── PLAN.md                         # 总体愿景、架构准则与路线图（本文档）
├── README.md                       # 开源项目主页、核心理念与快速导航
├── AGENTS.md                       # 工程红线、认知隔离不变量、密钥安全与验证纪律
├── LICENSE                         # 引擎代码开源协议（MIT）
├── docs/
│   ├── review-checklist.md         # 人工评审与跨模型架构复核清单
│   ├── architecture.md             # 世界推演内核 + 多机位视角投影引擎技术规范
│   ├── data-contracts.md           # 领域文件 Schema、认知账本与 Multi-POV Script IR v0.3
│   └── viewer-and-workbench.md     # 多视角剧场透视工作台（Phase A 静态页 + Phase B 交互台）
├── packages/                       # [M1 启动脚手架]
│   ├── core/                       # 零外部 I/O 与 SDK 依赖：
│   │   ├── domain/                 #   Zod 数据契约、WorldState、LensSpec、ScriptIR
│   │   ├── simulation/             #   Director、MicroBeat、PerspectiveFilter、Arbiter、Lorebook、PromptCompiler
│   │   └── lenses/                 #   EpistemicSlicer (确定性视角切片) & NarrativeLensCompiler (多视角投影)
│   ├── provider/                   # 槽位模型路由、通道能力矩阵、预算护栏、ScriptedMock 与各模型适配器
│   ├── storage-fs/                 # 只读世界资产加载、Epistemic Ledger (JSONL)、Take DAG 与进程单写锁
│   ├── exporters/                  # Script IR -> 多视角 Markdown/Fountain、单文件多视角剧场 HTML、Storyboard JSON
│   └── importers/                  # [M3 可选边缘] 外部角色卡/剧本格式单向规范化导入与差异报告
├── apps/                           # [M1~M3 分阶段交付]
│   ├── cli/                        # [M1] soulreel validate / simulate / cut / retake / lens / export
│   ├── server/                     # [M3] 本地 HTTP/SSE 工作台宿主服务（与 CLI 共核）
│   └── web/                        # [M3] 本地交互式世界模型与多视角导演工作台
├── worlds/
│   └── lighthouse-bistro/          # M0 原创示范世界：《雾港7号灯塔餐吧》
│       ├── world.yaml              # 世界拓扑、画风锚点与 4 条物理/喜剧铁律
│       ├── lorebook/               # 常驻与条件触发世界书
│       ├── cast/                   # 3 位 Core 主役 + 1 位 Foil 在场旁观食客（old_zhou）
│       └── episodes/
│           └── ep01/
│               ├── episode.yaml    # 试播集《金船锚神秘暗访日》五拍蓝图
│               └── golden-sample/  # Beat 2 世界认知切片 + 三种叙事机位同源对照样片
└── tests/                          # [M1] Mock 全链路确定性测试、零跨房/跨视角泄密不变量测试套件
```

---

## 8. 推荐工程默认值（与人工拍板项分离）

| 决策维度 | 推荐默认值 | 独立工程依据 |
| --- | --- | --- |
| **1. 主开发语言与工具链** | **TypeScript (`strict`, ESM) + Node.js 24 LTS + `pnpm` workspace + `zod`** | `WorldState`、`EpistemicSlice`、`LensSpec` 与 `Script IR` 的复杂嵌套契约可在内核、CLI、单文件多视角剧场 HTML 编译器与本地 Web 工作台之间 100% 共享静态类型与运行时校验，零跨语言同步损耗；下游 Python/第三方视频渲染器通过标准 JSON 文件消费产物，完全解耦 |
| **2. 首个示范世界** | **《雾港7号灯塔餐吧》（`lighthouse-bistro`）** | 原创零版权包袱；具备清晰的双房间隔音/传声管跨场因果结构（后厨操作 vs 大厅呈现）与在场食客旁观席，能最直观地验证“后台手忙脚乱 vs 旁观者眼里高深莫测”的多视角戏剧反差 |
| **3. 首批模型通道策略** | **`ScriptedMock`（离线确定性基线）+ `OpenAI-Compatible` + 常用国产/海外主力模型通道（StepFun / DeepSeek / Anthropic / Gemini / Ollama）** | 按 `provider × channel × protocol × model` 声明式接入，离线 CI 零成本 100% 可复现，真实创作可按“导演 / 裁判 / 主役 / 视角重述器”自由混搭最佳模型 |
| **4. 开源协议** | **引擎框架代码 `MIT` + 原创示范世界资产 `CC-BY-4.0`** | 兼顾开源软件最大自由度与原创世界观署名保护 |

---

## 9. 分阶段路线图与硬性验收出口（Exit Criteria）

| 阶段 | 核心目标 | 关键交付物 | 硬性验收出口（Exit Criteria） |
| --- | --- | --- | --- |
| **M0：架构冻结与多视角样片定稿**（当前） | 锁定「世界模型 + 多视角投影」架构契约与试播集黄金样片 | `PLAN.md` v0.3、`docs/*` 详设文档、`worlds/lighthouse-bistro/`（含旁观席与三视角黄金样片）、`review-checklist.md` | 通过跨模型架构复核与人工评审，确认无逻辑漏洞且多视角样片戏剧张力达标 |
| **M1：世界推演内核 + 确定性多视角剧场 MVP** | 跑通「一次世界推演 → 零成本切换任意人/旁观者认知视角」闭环 | Monorepo 脚手架、Zod 契约、微拍+两阶段裁判内核、分场景感官隔离、`EpistemicSlicer`（五大机位确定性切片）、CLI、**单文件多视角静态剧场 `theater.html`（支持秒切上帝/第一人称/旁观者视野与双栏反差对照）** | ① `ScriptedMock` 100% 确定性跑通全集；② 自动化不变量测试证明**跨房间未目击病因、内心 OS、耳语在旁观者与非目标视角下 0% 泄露**，且 `Zone S` 缓存前缀哈希 100% 恒定；③ 真实模型跑完 `ep01` 并可在导出的 `theater.html` 中自由切换各角色与旁观者视野 |
| **M2：机位文风重述器 + 分幕重拍精磨闭环** | 把同一份世界事实一键编译出不同人称的高质量成稿剧本 | `LensRenderer`（带 `source_seq_refs` 溯源防幻觉的第一人称/限知跟拍/旁观者爽剧版/罗生门剪辑重述器）、按角色多模型路由、Lorebook `sticky/cooldown`、CLI 喊卡批注与 `Take DAG` 重拍对比 | 同一份 `ep01` 推演账本可一键产出「群像舞台版」与「旁观者爽剧版」两套截然不同但事实 100% 自洽的定稿剧本，静态剧场工作台可直接发布展示 |
| **M3：本地交互式世界与多视角导演工作台** | 提升实时审片、多视角对比重拍与多集连续创作效率 | `apps/server` + `apps/web` 本地导演台（实时 SSE 观演、随时喊卡、左右双机位/双 Take 并排对照）、集末可选记忆胶囊 `memories/*.recap.yaml`、可选外部资产导入器 | Web 与 CLI 共核一致；创作者可在网页上一边对照“旁观者视角爽度”一边微调导演批注重拍单拍，并无缝续演 `ep02` |
| **M4：带机位锚点的分镜与 AI 视频生产桥接** | 打通“选定最佳叙事视角 → 分镜景别 → 视频样片”管线 | `Multi-POV Script IR -> Storyboard JSON` 编译器（将所选叙事视角自动映射为主观镜头/过肩跟拍/旁观餐桌低机位仰拍等 `camera_pov` 指令 + 固定角色/场景视觉锚点）及下游视频工具对接示例 | 基于 `ep01` 的「旁观者爽感视角」与「上帝全知视角」分别导出差异化分镜生产包，并跑通至少 1 支视觉样片 |
