# SoulReel 技术架构：世界推演内核与多机位视角引擎（Architecture v0.3）

> **状态**：`Design Draft v0.3`（待人工评审与跨模型复核，尚未启动代码实现）
> **上游蓝图**：[`../PLAN.md`](../PLAN.md)
> **配套数据契约**：[`data-contracts.md`](data-contracts.md)

---

## 1. 核心架构哲学：把「世界事实发生」与「摄影机怎么讲」彻底分开

传统 AI 剧本生成工具最大的结构缺陷，是让大模型**一边凭空编造发生了什么、一边用固定的单一视角把台词写死**。一旦写死：
- 角色之间没有真实的信息不对称（全知接话，没有误会与反讽）；
- 跨房间因果穿帮（身在大厅的人莫名知道后厨谁拧坏了阀门）；
- **无法切视角**：创作者想看“同一个故事在角落旁观者眼里有多震撼（爽剧烘托感）”，只能推倒重编，结果重编出来的事实又和原版对不上。

SoulReel `v0.3` 在内核层建立严格的**双层解耦架构**：

1. **下层：`World Simulation & Epistemic Core`（盒中世界与多主体认知推演层）**
   - 负责“客观世界发生了什么”以及“当时当地每个在场主体（含主役与旁观者）感官接收到了什么表象、心里怎么想”。
   - 唯一产物是不可变的**世界认知账本（`Epistemic World Ledger`）**。
2. **上层：`Narrative Lens & Camera Engine`（多机位视角投影与重述层）**
   - 像在已建好的三维世界模型里架设任意虚拟机位：先把认知账本**纯代码确定性裁剪**为目标观察者的可见事实切片（`EpistemicSlice`），再零延迟投影到工作台视图，或交由受事实溯源约束的 `LensRenderer` 编译成对应人称（旁观者爽剧版 / 第一人称独白版 / 限知跟拍版 / 上帝全知版 / 罗生门反转版）的剧本与分镜。

---

## 2. 模块划分与依赖方向（Hexagonal Monorepo）

```text
apps/cli        ──┐
apps/server     ──┼──► packages/core/{domain,simulation,lenses} ◄──┬── packages/provider
apps/web ──(HTTP)─┘                                                ├── packages/storage-fs
                                                                   ├── packages/exporters
                                                                   └── packages/importers (M3)
```

| 包路径 | 核心职责 | 严禁越界红线 |
| --- | --- | --- |
| `packages/core` | `domain`（Zod 契约）、`simulation`（总导演、微拍状态机、空间与四级视野过滤、规则裁判、世界书时钟、`S/H/D` 提示词编译）、`lenses`（确定性认知切片器 `EpistemicSlicer` 与多视角投影编译器 `NarrativeLensCompiler`） | 严禁导入 `node:fs`、HTTP、UI 组件或任何大模型厂商 SDK；时钟、随机种子、ID 生成器均经 Port 注入 |
| `packages/provider` | 实现 `ModelRouterPort`；管理 `provider × channel × protocol × model` 能力矩阵、JSON 结构校验修复、预算计量、`ScriptedMockProvider` 与云/端适配器 | 严禁持有世界状态；严禁跨 `channel` 隐式转发密钥或将凭据写入诊断元数据 |
| `packages/storage-fs` | 实现只读 `WorldLoaderPort` 与单写锁 `RunStorePort`（`run.manifest.json`、追加式 `ledger.jsonl`、`Take DAG` 分叉读取与原子导出） | 运行期严禁写入或篡改 `worlds/<id>/` 下的静态编剧资产；不在锁内等待模型网络 I/O |
| `packages/exporters` | 消费 `Multi-POV Script IR`，纯函数输出：多视角 Markdown/Fountain 剧本、单文件多视角剧场 `theater.html`（Phase A）、带 `camera_pov` 的 `storyboard.json`（M4） | 白名单投影，绝不夹带本地绝对路径、连接配置或环境变量密钥 |
| `packages/importers` | （M3 可选边缘）将外部社区角色卡（JSON/PNG）或 Fountain 大纲单向规范化为自有世界文件并输出 `ImportReport` | 彻底剥离外部宏脚本、正则拼贴与 DOM 钩子；未知激活条件一律标为 `disabled/rejected` |
| `apps/cli` / `server` / `web` | CLI 与本地 HTTP+SSE 导演台共用 `packages/core`；单运行目录互斥写锁保护 | 前端不自行拼装模型 Prompt，不绕过 `EpistemicSlicer` 直接拼凑视角数据 |

---

## 3. 内核组件职责矩阵（Ownership Matrix）

| 所属子域 | 组件 | 输入 → 输出 | 唯一职责 |
| --- | --- | --- | --- |
| **Simulation** | `EpisodeRuntime` | `(EpisodeBlueprint, Command, Snapshot) → StepCommit` | 掌控单集推进锁、节拍边界、常规移动确定性校验、取消信号与双层预算熔断 |
| **Simulation** | `MasterDirector` | `(DirectorSnapshot, BeatSpec, CreatorNote?) → DirectorPlan` | 规划切场/环境事件、下发 `1..3` 步微拍队列、撰写角色私密 `director_cue`，并决定高潮后是否脉冲唤醒在场旁观席 |
| **Simulation** | `MicroBeatScheduler` | `(MicroBeatQueue, TurnResult) → NextAction` | 确定性轮转微拍队列；遇非空 `intent`、非法移动或人工喊“卡”立即中断队列 |
| **Simulation** | `PerspectiveFilter` | `(LedgerEvents[], ViewerId) → ActorWitnessedHistory` | 推演期为即将行动的个体裁剪亲历历史（严格执行空间在场、分房感官面与耳语掩码） |
| **Simulation** | `LorebookEngine` | `(Entries[], ScanWindow, PriorWIState) → WIPlan` | 按已提交演员逻辑回合推进 `delay / sticky / cooldown`，在 Token 预算内确定性裁剪 |
| **Simulation** | `PromptCompiler` | `(ActorHistory, WIPlan, EphemeralTail) → PromptPlan` | 编译 `S`（静态前缀）/ `H`（单调历史）/ `D`（瞬态尾部）三段消息并计算分段哈希 |
| **Simulation** | `RuleArbiter` | `(WorldState, WorldRules[], PendingAttempt) → ArbiterVerdict` | 仅在 `intent != null` 时激活：裁决 `success / partial / backfire / blocked`，输出 `state_patches[]` 与**分场景感官投射 `sensory_by_location`** |
| **Lenses** | `EpistemicSlicer` | `(LedgerEvents[], LensSpec) → EpistemicSlice` | **纯确定性代码（零 LLM）**：按五大机位规则剥离该视角未目击的一切异地病因、他人 OS 与后台秘密 |
| **Lenses** | `NarrativeLensCompiler` | `(EpistemicSlice, LensSpec, Mode) → ScriptIR` | `viewport` 模式零延迟输出多视角审阅结构；`renarrate` 模式在严格 `source_seq_refs` 溯源约束下编译特定人称剧本与镜头景别 |

---

## 4. 世界推演状态机：微拍托管、常规移动免审与两阶段裁决

### 4.1 区分「常规移动」、「纯表演对话」与「涉险规则意图」

为兼顾推演速度与世界物理严谨性，角色行动按对世界规则的冲击度分为三级：

1. **纯表演与对话（`move_to: null, intent: null`）**：普通台词、微表情、同场耳语（`whisper`）。**零裁判 LLM 调用**，直接落账并推进微拍队列下一角色。
2. **常规相邻场景移动（`move_to: "<loc_id>", intent: null`）**：例如推开未上锁的双向弹簧门从大厅走进后厨。由 `EpisodeRuntime` 查验 `world.yaml` 的 `connected_to` 拓扑及是否存在封锁标签（如 `door_locked`）：
   - 若合法连通且无封锁：**零裁判 LLM 调用**，由内核确定性更新该角色 `cast_locations` 并记录进退场可见事件；
   - 若不连通或被封锁：自动升级为受阻意图交由 `RuleArbiter` 或驳回修正。
3. **涉险/改变世界状态的规则意图（`intent != null`）**：撬锁、抢夺他人手中物品、用打气筒强行给高压锅炉打气等。
   - 角色本回合的 `action` 严格限定为**尝试过程**（如*“把橡皮管套上裂口猛踩踏板”*），严禁自说自话写出成功结果；
   - 立即**中断剩余微拍队列**，唤醒 `RuleArbiter` 结合世界铁律裁决成败或喜剧反噬（`backfire`）。

```mermaid
stateDiagram-v2
    [*] --> BeatInit: 进入戏剧节拍 (Beat)
    BeatInit --> DirectorPlanning: 读取全局 WorldState
    DirectorPlanning --> MicroQueueLoop: 下发可选环境事件 + 微拍队列(1..3步)

    state MicroQueueLoop {
        [*] --> SliceActorView: PerspectiveFilter + S/H/D 编译
        SliceActorView --> RunActor: 唤醒主役 (含私密 director_cue)
        RunActor --> EvalTurnOutput: 校验结构化演出 + 常规相邻移动拓扑
        EvalTurnOutput --> CommitDirect: intent == null (纯对话/耳语/合法相邻移动)
        EvalTurnOutput --> CommitAttempt: intent != null (涉险操作/争夺/触发铁律)
    }

    CommitDirect --> NextInQueue: 写入认知账本
    NextInQueue --> MicroQueueLoop: 队列未空 & 未触上限 & 无 Cut
    NextInQueue --> DirectorPlanning: 队列消费完毕

    CommitAttempt --> RuleArbitrating: 中断剩余微拍队列! 落盘尝试动作
    RuleArbitrating --> CommitVerdict: 裁决 outcome + 分房间写入 sensory_by_location + 更新 WorldState
    CommitVerdict --> OptionalFoilPulse: 高潮/反噬事件且同场存在 Foil 旁观席?
    OptionalFoilPulse --> RunFoilReaction: 是 -> 轻量唤醒旁观者输出 1 句震惊/脑补烘托反应
    OptionalFoilPulse --> DirectorPlanning: 否 -> 交回总导演重排下一微拍
    RunFoilReaction --> DirectorPlanning: 旁观反应落账 -> 交回总导演

    DirectorPlanning --> NextBeatOrEnd: 节拍目标达成 或 触达 beat.max_turns
    NextBeatOrEnd --> BeatInit: 进入下一拍
    NextBeatOrEnd --> SimulationReady: 全集事实落盘 -> 可任意切多机位视角!
```

### 4.2 分场景感官隔离（`sensory_by_location`）——消灭跨房间因果泄露

这是构建真实世界模型的关键细节：当一个动作发生在场景 A，却跨场景波及了场景 B（例如阿噗在**后厨**往锅炉里猛打冷气，导致浓汤泡沫顺暗管从**一楼大厅**的传声铜管喷了出来），`RuleArbiter` 必须分别输出每个受影响场景的**局内感官表象**：

- **`canonical_truth`（仅上帝全知视角与导演可见）**：*“阿噗在后厨副进气口猛灌冷气引发骨汤十倍起泡，泡沫顺暗管倒灌至一楼传声管喷出。”*
- **`sensory_by_location["galley_kitchen"]`（仅后厨在场者可见）**：*“锅炉发出一声巨型打嗝般的闷响，压力表指针唰地抡圆三圈重回绿区，暗管里传来一阵诡异的倒吸咕噜声。”*
- **`sensory_by_location["bistro_hall"]`（仅一楼大厅在场者与旁观食客可见）**：*“毫无征兆地，立柱旁的黄铜传声管发出一声鲸鱼吐息般的轰鸣，紧接着『噗——！！』地喷出一朵半米高的奶白海皇浓汤蘑菇云，不偏不倚糊了吧台旁胡船长满头满脸！”*

**效果**：身处一楼大厅的旁观食客（以及胡船长本人）在账本切片中**绝对读不到“阿噗踩打气筒”这半个字**！大厅里的食客只会震惊于“老船长刚弹了下怀表盖，铜管就自动喷出了绝世浓汤奶盖”——误会链与旁观爽感不靠人工硬编，直接从物理空间隔离中自然涌现！

---

## 5. 主役与旁观烘托席分层机制（`Core Cast` vs. `Foil / Witness`）

为什么很多爽剧、反差喜剧必须有“在场旁观者”？因为如果没有路人/配角的震惊、错愕或“迪化脑补”，主角装得再妙也缺少一面放大爽感的镜子；但如果把每个路人都做成同等权重的全轮询 Agent，又会喧宾夺主且烧光 Token。

SoulReel 采用**三级观察者与演员分层设计**：

| 层级 (`tier`) | 账本物理存在 | 主循环调度权重 | 核心戏剧与视角价值 |
| --- | --- | --- | --- |
| **`core`（核心主役）**<br>每集 2～4 人 | 拥有完整 `SOUL.md`、位置与道具归属 | 参与微拍主队列，可自由移动并发起 `intent` 改变世界状态 | 推动核心冲突、制造秘密与行动碰撞 |
| **`foil`（在场旁观/烘托席）**<br>每集 0～3 人 | 拥有精简 `SOUL.md`（侧重**认知滤镜/脑补倾向 `lens_bias`**）与真实场景位置 | **默认静默旁观（0 Token）**；仅当同场发生重大反差/裁决高潮时由导演按需触发 `1` 次轻量反应（`foil_reaction`），绝不抢夺主线方向盘 | ① 现场提供高能捧哏/震惊烘托反应；<br>② 事后作为**有鲜明性格色彩的旁观者视角机位**（如迷信航海传说的老水手 vs 挑剔刻薄的巡查员） |
| **`spatial_bystander`（事后虚拟空间机位）**<br>任意数量 | 推演期无需预先创建！审片期动态绑定至任意 `location_id`（如“大厅角落普通食客”） | **推演期 0 调用、0 成本** | 推演完成后，创作者可随时在任意房间架设一台“纯路人固定机位”，查看剥离一切后台秘密后的纯粹外部戏剧效果 |

---

## 6. 多机位视角投影引擎（Two-Stage `NarrativeLensEngine`）

同一份 `Epistemic World Ledger` 落盘后，通过严格的两阶段管线支持自由切换视角：

### 6.1 Stage 1：纯代码确定性认知切片器（`EpistemicSlicer` · 零 LLM、信息论防泄密）

**铁律**：绝不允许把包含他人 `inner_thought` 或异地未目击事件的完整账本丢给大模型，指望靠一句 Prompt *“请你假装不知道后厨发生了什么”*来切视角（大模型必然会产生认知污染与剧透泄漏）。

`EpistemicSlicer(ledger, lensSpec)` 在纯 TypeScript 代码层严格按机位类型裁剪出 `EpistemicSlice`：

| 机位类型 (`lens_type`) | 空间裁剪规则 | 耳语 (`whisper`) 裁剪规则 | 内心活动 (`inner_thought`) 与病因裁剪规则 |
| --- | --- | --- | --- |
| **`omniscient`**<br>上帝全知机位 | 全场景可见 | 明文台词 + `public_mask` 均可见 | 全员 `inner_thought`、`director_cue` 与 `canonical_truth` 全透明（可按 UI 开关折叠） |
| **`bystander_witness`**<br>旁观者爽感机位<br>*(绑定 `foil_id` 或 `location_id`)* | **仅限该旁观者当时所在 `location_id`** 的 `sensory_by_location` 与同场事件 | 若旁观者非耳语目标，**物理删除 `dialogue` 字段，仅保留 `public_mask`！** | **物理删除所有主役的 `inner_thought`、`intent` 与异地 `canonical_truth`**；仅保留旁观者本人的感官印象与脑补反应 |
| **`first_person`**<br>第一人称主观机位<br>*(绑定 `anchor_actor_id`)* | **仅限“我”在场时段与所在房间**的感官事件（进场前历史物理截断） | “我”参与的耳语见明文；同场他人背着“我”的耳语**仅见 `public_mask`** | **仅保留“我”一人的 `inner_thought`**（作为第一人称心理独白素材），其余所有人的心理字段物理清零 |
| **`third_person_limited`**<br>限知第三人称跟拍<br>*(绑定 `anchor_actor_id`)* | 与 `anchor_actor_id` 全程同进同出（过肩跟拍机位） | 同上（主角听不见的耳语，观众也只看到远处两人嘀咕的画面） | 仅保留跟随主角一人的微心理潜台词，他人完全黑盒，保持电影悬念感 |
| **`rashomon_montage`**<br>罗生门交叉蒙太奇 | 按分段表 `segments: [{ seq_from, seq_to, sub_lens }]` 分段调用上述确定性切片器 | 按各段绑定的 `sub_lens` 严格执行 | 支持同一时间段 `seq = 8..11` **先切 `bystander_witness` 放前厅震惊奇观，再切 `first_person(apu)` 倒叙揭晓三分钟前后厨的打气筒闹剧！** |

### 6.2 Stage 2：双模式机位渲染（`Instant Viewport` vs. `Grounded Re-Narration`）

拿到 100% 干净无泄密的 `EpistemicSlice` 后，工作站提供两种消费模式：

1. **模式 A：零成本即时认知视口（`Instant Viewport` · 0 Token · `< 5ms`）**
   - 直接在 Web 工作台或离线单文件 `theater.html` 中实时渲染该机位下的可见事件流、耳语掩码、跨房余波与双栏真相反差对比。**无需联网、无需等待大模型，点击任何一个人物头像即可秒切他的世界！**
2. **模式 B：受事实溯源约束的机位成稿编译（`Grounded Re-Narration & Shot Framing`）**
   - 当创作者选定某个极佳视角（如*“用4号桌老水手的旁观视角把这一集导出成爽剧短视频脚本与分镜”*）时，唤醒 `lens_narrator` 槽位模型，输入**仅含 `EpistemicSlice` + 该机位叙事风格/景别指南**。
   - **防幻觉溯源硬约束**：输出的每个叙事段落/镜头必须附带 `source_seq_refs: number[]` 指回切片序号，且禁止生成任何与切片期末 `WorldState` 冲突的物理结果。同时自动标注匹配该视角的摄影机位（如 `bystander_low_angle_awe`、`first_person_pov_handheld`、`over_the_shoulder`），直通下游 `Storyboard JSON`。

---

## 7. 三段式缓存友好提示词编译（`S / H / D` Prompt Layout）

推演期所有角色请求均按严格静态到动态的物理顺序编译，最大化命中各模型通道的 Prefix Prompt Cache：

- **`Zone S`（整集字节级 100% 恒定前缀）**：系统演出协议 + `world.yaml` 常驻常识 + `mode: "constant"` 常驻世界书（按 `priority DESC, id ASC` 固定排序）+ 该角色完整 `SOUL.md`。
- **`Zone H`（单调追加亲历认知历史）**：经 `PerspectiveFilter` 裁剪的该角色亲历事件流（`1 .. turn-1`），同一 `Take` 内只追加不回改，持续延长缓存命中前缀。
- **`Zone D`（单回合瞬态尾部）**：当前房间局内 `WorldState` 快照 + 本轮新激活的 `triggered` 动态世界书 + 本拍 `dramatic_guardrails` + 总导演私密 `director_cue`。

每次调用均在账本 `diagnostics` 中记录 `{ hash_s, hash_h, hash_d, prompt_tokens, cached_tokens }`，用实测数据度量前缀稳定性。

---

## 8. 非破坏性重拍树（`Take DAG`）、通道安全与预算护栏

- **`O(1)` 任意回合喊卡重拍（`Take DAG`）**：单元剧每步 `WorldState` 仅约 `< 1 KB`，每条账本事件直接内联快照。从 `seq = 8` 注入批注分叉 `take-02` 时，直接引用 `take-root[1..8]` 祖先链并从 `seq = 9` 追加新事件，零文件复制、零重放误差，且未改动前缀的 `entry_id` 保持恒定。
- **通道四元组强隔离与密钥零落盘**：模型槽位按 `provider × channel × protocol × model` 显式路由；API Key 仅从环境变量读取，绝不进入任何账本、IR 或静态 HTML。
- **双层预算熔断**：单拍 `beat.max_turns` 防闲聊死循环 + 全集 `max_total_turns / max_llm_requests / max_total_tokens / request_timeout_ms` 硬顶熔断。

---

## 9. M1～M2 核心工程工作包拆解（按依赖顺序推进）

| 工作包 | 核心交付内容 | 硬性可检验出口（Exit Verification） |
| --- | --- | --- |
| **W1** | Monorepo 脚手架与 `packages/core/domain` Zod 契约（含 `LensSpec`、`sensory_by_location` 与 `Multi-POV Script IR v0.3`） | `worlds/lighthouse-bistro/` 全套设定与多视角黄金样片 100% 通过类型与 Schema 校验 |
| **W2** | `packages/storage-fs` 只读资产加载、单进程写锁、追加式 `ledger.jsonl` 与 `Take DAG` 祖先拼合读取 | 任意 `seq` 分叉重拍与 `O(1)` 状态回放单元测试 100% 通过 |
| **W3** | 分场景 `PerspectiveFilter`、**五大机位纯代码 `EpistemicSlicer`**、`LorebookEngine` 与 `S/H/D` `PromptCompiler` | 自动化不变量测试证明：**旁观者与非在场角色对异地病因、他人 `inner_thought`、非目标 `whisper` 明文的泄露率严格等于 `0` Byte**；连续回合 `Zone S` 哈希恒定 |
| **W4** | `EpisodeRuntime`（微拍队列 + 确定性相邻移动 + 两阶段 `RuleArbiter` + `Foil` 旁观脉冲）+ `ScriptedMockProvider` | 零网络离线 100% 确定性跑通 `ep01` 全集，并直接切出上帝、第一人称、旁观者三种认知切片 |
| **W5** | `packages/exporters`（**单文件多视角剧场 `theater.html`** + 多视角 Markdown）+ `apps/cli` | `soulreel simulate / retake / lens / export` 全链路贯通；静态 `theater.html` 支持离线秒切任意角色/旁观者视野及双栏反差对照 |
| **W6** | 真实模型通道适配、预算护栏联调与 `LensRenderer` 机位文风重述验证 | 用真实模型演完 `ep01`，导出一套「群像舞台版」与一套「旁观者爽剧版」剧本及可交互多视角剧场页 |
