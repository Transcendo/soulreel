# SoulReel 领域数据契约与 Schema 规范（Data Contracts v0.2）

> **状态**：`Design Draft v0.2`（待人工评审，冻结后在 `packages/core` 中映射为 `zod` 严格校验器）
> **原则**：**纯文本人类可读、Git Diff 友好、公私严格分轨、稳定语义 ID**

---

## 1. 静态编剧资产契约（Authoring Files · 运行期只读）

所有世界设定存放在 `worlds/<world-id>/` 下，不包含任何运行时状态或模型凭据。

### 1.1 世界圣经：`world.yaml`

定义盒中世界的物理边界、叙事基调、统一视觉锚点与供 `RuleArbiter` 裁决的世界铁律：

```yaml
schema_version: "0.2"
id: "lighthouse-bistro"
name: "雾港7号灯塔餐吧"
license: "CC-BY-4.0"
logline: "一座半淹没奇幻海港边的破旧灯塔小餐吧里，爱面子又抠门的前船长、暴躁完美主义主厨与热心改装狂学徒，每天把日常经营折腾成鸡飞狗跳的灾难喜剧。"

tone:
  genre: ["单元剧情景喜剧", "奇幻海港日常", "错位与物理反噬喜剧"]
  comedy_pillars:
    - "信息差误会：每个人都在隐瞒自己的小篓子，结果凑成大篓子"
    - "过犹不及：越想省钱或越想装高雅，道具越会在最关键的一秒翻车"
    - "弹性复位：单集里天塌下来也只是烟熏妆，下集照常开门营业"
  dialogue_style: "短促有画面感、口癖鲜明、拒绝书面腔与说教总结"

visual_style:
  art_direction: "温暖手绘绘本质感融合定格动画微缩模型光影（绘本水彩肌理 + 黄铜蒸汽暖光 + 海雾冷蓝对比）"
  aspect_ratio: "16:9"
  color_palette: ["黄铜暖琥珀 #D98A2B", "迷雾深海蓝 #1E3A5F", "浓汤奶白 #F6EFE2", "警戒珊瑚红 #D94E34"]

locations:
  - id: "bistro_hall"
    name: "一楼灯塔餐吧大厅"
    description: "八角形橡木老吧台、总卡壳的发条点唱机、四张摇晃圆桌，墙角有一根直通塔顶的黄铜传声管。"
    connected_to: ["galley_kitchen", "lantern_deck"]
    visual_anchor: "Octagonal cozy wooden tavern inside lighthouse ground floor, brass speaking tube on pillar, warm Edison bulbs, rainy portholes"
  - id: "galley_kitchen"
    name: "半地下蒸汽后厨"
    description: "布满铜管的狭窄船舱式厨房，中央蹲着一台脾气暴躁的铆钉高压浓汤锅炉，双向弹簧门通往大厅。"
    connected_to: ["bistro_hall"]
    visual_anchor: "Steampunk ship-galley kitchen, oversized riveted brass soup boiler with pressure gauges, hanging cast-iron pots"
  - id: "lantern_deck"
    name: "塔顶巨型透镜灯室"
    description: "螺旋铁梯尽头的玻璃灯室，巨大的手摇水银菲涅尔透镜缓慢旋转，墙边是传声铜管的喇叭口。"
    connected_to: ["bistro_hall"]
    visual_anchor: "Top of vintage lighthouse glass lantern room, giant rotating Fresnel lens, brass speaking tube horn, foggy harbor view"

rules:
  - id: "rule_boiler_temper"
    name: "高压锅炉暴脾气定律"
    trigger_hint: "当有人用非正规手段敲击、堵阀或强行给蒸汽锅炉增压时"
    consequence: "必定触发 backfire（喜剧反噬）：锅炉不会正常升温，而是喷射浓汤泡沫或把锅盖顶飞。"
  - id: "rule_speaking_tube"
    name: "黄铜传声管断章取义定律"
    trigger_hint: "当传声管未塞软木塞（tube_plugged == false）且一楼吧台附近有人大声争执或锅炉喷发时"
    consequence: "声音或泡沫会顺铜管窜到塔顶灯室，但传上去的话必定漏掉主语，引发塔顶人员误解。"
  - id: "rule_stingy_substitute"
    name: "铁公鸡平替必翻车定律"
    trigger_hint: "当使用省钱土法材料（胶带、打气筒、回形针）替代正规维修零件承受高压或高负载时"
    consequence: "前两分钟看似奏效（partial），一旦遇到关键客人或高潮节点必定当众崩开（backfire）。"
  - id: "rule_cartoon_resilience"
    name: "单元剧不死金身定律"
    trigger_hint: "发生蒸汽喷发、摔跤、触电或重物掉落时"
    consequence: "严禁产生真实血腥伤亡；一律表现为爆炸头、烟熏脸、头顶海草或短暂转圈眼冒金星，拍拍灰即可继续演。"
```

---

### 1.2 角色灵魂档案：`cast/<character-id>.soul.md`

采用 **YAML Frontmatter（机器可读路由与关系/视觉元数据）+ Markdown 结构化正文（直接进入 `Zone S` 静态缓存前缀）**：

```markdown
---
schema_version: "0.2"
id: "captain_hu"
name: "胡铁锚（老胡）"
role: "protagonist"
default_location: "bistro_hall"
model_slot: "character:captain_hu"   # 未单独配置时自动回退至 character:default
color_theme: "#D98A2B"
visual_anchor: "Stout middle-aged sea captain turned tavern owner, braided salt-and-pepper beard, patched navy coat with shiny brass buttons, clutching an old brass pocket watch"
relationships:
  chef_lin:
    attitude: "既仰仗她的厨艺撑门面，又天天怕她要求涨薪或买贵食材"
    address_as: "林大厨 / 小林啊"
  apu:
    attitude: "免费的万能苦力，虽然总闯祸但不用发正式工钱"
    address_as: "阿噗 / 臭小子"
---

# 核心欲望（Desire）
把破旧的7号灯塔餐吧吹嘘成雾港第一传奇名店，攒够金币买回自己当年抵押掉的三桅帆船，绝对不能在同行和食客面前丢半点船长架子。

# 性格缺陷与执念（Flaw）
极度抠门 + 死要面子。花一枚银币就像拔他一根胡子；遇到设备损坏第一反应永远是“藏起来、用胶带糊上、再编个航海传奇故事圆过去”，谎话张口就来但漏洞百出。

# 行为习惯与口癖（Habits & Voice）
- **标志性小动作**：一心虚或盘算省钱鬼点子，左手拇指就会疯狂弹响黄铜怀表盖（“咔哒、咔哒”）。
- **句式与口癖**：高频使用航海黑话包装寒酸现状——“这不叫漏水，这叫沉浸式甲板海风体验！”、“想当年我在风暴角……”。句子短促，爱打哈哈转移话题。

# 底线与私有秘密（Secrets & Bottom-line）
- **秘密**：餐吧其实已经拖欠港务局两个月灯塔维护费了；吧台抽屉暗格里藏着他偷偷用便宜麦芽糖勾兑的“百年朗姆酒”。
- **底线**：嘴上再抠门，真遇到大风浪绝不会关掉塔顶引航灯，也不会真把林胡椒和阿噗赶走。

# 语感锚点示例（Few-Shot Voice Anchors）
- 面对质疑时：“咳！（咔哒弹了下表盖）换阀门？新阀门哪有老黄铜懂大西洋的脾气！拿胶布缠两圈，这叫老船长的柔性密封术！”
- 心虚哄人时：“小林啊，你看这锅底的黑印子——多有岁月沉淀的烟火气！美食家就吃这一套！”
```

---

### 1.3 世界书词条：`lorebook/*.yaml`

每个文件可包含一个或多个世界书条目：

```yaml
schema_version: "0.2"
entries:
  - id: "lore_gold_anchor_guide"
    title: "《雾港美食指南》金船锚星级"
    enabled: true
    mode: "triggered"          # constant (进 Zone S) | triggered (进 Zone D)
    priority: 90
    token_weight: 120
    triggers:
      keywords: ["金船锚", "美食指南", "暗访", "评审", "星级"]
      locations: []
      state_tags: ["inspector_rumor_active"]
    timing:
      delay: 0                 # 至少已完成多少逻辑回合后才允许首次激活
      sticky: 3                # 激活后持续生效的演员逻辑回合数（含当轮）
      cooldown: 2              # sticky 结束后冷却抑制回合数
    content: |
      《雾港美食指南》每年派出戴灰礼帽、携银壳怀表记录本的匿名评审员暗访餐馆。
      拿到一颗“金船锚”意味着客流翻十倍；但若被评为“生锈铁锚”，餐馆当月就会沦为全港笑柄。
```

---

### 1.4 单集剧本蓝图：`episodes/epXX/episode.yaml`

定义本集关卡、初始世界状态、有序节拍表与双层预算护栏：

```yaml
schema_version: "0.2"
id: "ep01"
world_id: "lighthouse-bistro"
title: "金船锚神秘暗访日"
premise: "传闻金船锚毒舌评审今日冒雨暗访，偏偏后厨主锅炉减压阀断了；老胡偷偷让阿噗土法顶替，林胡椒却把走错门躲雨的保险推销员当成了微服大评审。"

cast: ["captain_hu", "chef_lin", "apu"]
inherit_memories: []           # 单元剧默认空数组（干净复位）；续集可填 ["ep01"]

initial_state:
  time_of_day: "傍晚暴雨将至"
  weather: "海雾夹杂阵雨"
  tags: ["inspector_rumor_active", "boiler_valve_cracked"]
  cast_locations:
    captain_hu: "bistro_hall"
    apu: "bistro_hall"
    chef_lin: "galley_kitchen"
  props:
    steam_boiler:
      name: "高压浓汤蒸汽锅炉"
      location: "galley_kitchen"
      holder: null
      state: "减压阀裂开丝丝漏气，压力表指针乱颤"
    signature_soup_base:
      name: "最后一罐秘制海皇浓汤膏"
      location: "galley_kitchen"
      holder: "chef_lin"
      state: "仅剩最后一人份底料"
    speaking_tube_plug:
      name: "传声铜管软木塞"
      location: "bistro_hall"
      holder: null
      state: "掉在吧台脚垫下（tube_plugged=false）"
    foot_air_pump:
      name: "阿噗改装的双筒脚踏打气筒"
      location: "bistro_hall"
      holder: "apu"
      state: "缠满弹簧与橡皮管，随时可能散架"

beats:
  - id: "beat_01"
    title: "暴风雨前的暗访传闻"
    location: "bistro_hall"
    goal: "建立全员对『金船锚评审今天暗访』的极度亢奋与各自算盘，同时暴露锅炉异响隐患。"
    dramatic_guardrails:
      - "本拍只铺垫期待与隐患，评审（推销员）尚未进门"
    min_turns: 3
    max_turns: 5

  - id: "beat_02"
    title: "阀门断裂与角落密谋"
    location: "bistro_hall"
    goal: "老胡发现换正规阀门要花重金，拉阿噗在角落耳语密谋用土法打气筒混过去，结果阿噗在后厨实操触发第一次小反噬，且严禁让林胡椒看穿真相。"
    injected_event: "阿噗手里攥着刚从锅炉上掰断的半截黄铜减压阀冲出后厨弹簧门，而林胡椒在后厨喊着怎么气压还没上来。"
    dramatic_guardrails:
      - "老胡严禁同意花钱请铜匠，必须用省钱歪理忽悠阿噗"
      - "林胡椒本拍内绝对不能得知阀门已经断成两截，反而误以为两人在偷懒或藏私房钱"
    min_turns: 4
    max_turns: 7

  # beat_03 ~ beat_05 完整定义见 worlds/lighthouse-bistro/episodes/ep01/episode.yaml

budget:
  max_total_turns: 32
  max_llm_requests: 65
  max_total_tokens: 160000
  lorebook_max_tokens: 600
  request_timeout_ms: 45000
```

---

### 1.5 可选跨集记忆胶囊：`memories/<ep-id>.recap.yaml`（M3 启用）

仅当创作者认可某集产出的梗希望带入后续特定剧集时生成，独立于 `SOUL.md`：

```yaml
schema_version: "0.2"
source_episode: "ep01"
summary_public: "上次『金船锚乌龙暗访』后，传声铜管里至今还偶尔飘出淡淡的海鲜浓汤味。"
character_echoes:
  chef_lin: "一看到穿灰雨衣拿公文包的陌生人手就发抖，总想先确认对方是不是卖海事保险的。"
  apu: "坚信自己的双筒打气筒只差一个止回阀就能完美驱动蒸汽锅炉。"
```

---

## 2. 运行时结构化 I/O 契约（LLM Structured Outputs）

内核与大模型交互统一采用严格 JSON Schema 校验。

### 2.1 总导演规划输出：`DirectorPlan`

```typescript
export interface DirectorPlan {
  director_reasoning: string;          // 私有调度思考（仅入账本调试轨）
  beat_action: "continue" | "advance_beat" | "wrap_episode";
  next_beat_id?: string;               // beat_action === "advance_beat" 时必填
  ambient_event?: {                    // 可选抛出的环境/关卡变数
    location_id: string;
    public_narration: string;
    state_patches?: WorldStatePatch[];
  } | null;
  micro_beat_queue: Array<{            // 1..3 步微拍行动队列
    actor_id: string;
    director_cue: string;              // 仅该角色本步可见的潜台词/错位引导耳语
  }>;
}
```

### 2.2 角色单步表演输出：`CharacterPerformance`

```typescript
export interface CharacterPerformance {
  inner_thought: string;               // [private] 真实心理活动与小算盘，严禁泄露给他人
  emotion:
    | "calm" | "scheming" | "panicked" | "furious"
    | "smug" | "enthusiastic" | "awkward" | "shocked";
  action: string;                      // 镜头感动作/神态（若 intent!=null，必须写「尝试动作」而非结果！）
  dialogue: string;                    // 台词文本（无台词纯动作可为空字符串 ""）
  visibility:
    | { scope: "scene" }
    | { scope: "whisper"; targets: string[]; public_mask: string }
    | { scope: "soliloquy" };
  intent: {                            // 纯对话/表情反应填 null；改变世界状态/触发规则时填写
    type: "move" | "interact_prop" | "contest" | "trigger_mechanism" | "custom";
    target_id?: string;                // 目标地点 ID / 道具 ID / 角色 ID
    summary: string;                   // 意图简述，供 RuleArbiter 裁决
  } | null;
}
```

### 2.3 规则裁判裁决输出：`ArbiterVerdict`

```typescript
export interface ArbiterVerdict {
  arbiter_reasoning: string;           // 私有裁决推理
  matched_rule_ids: string[];          // 命中的 world.yaml 铁律 ID（无特定铁律可为空）
  outcome: "success" | "partial" | "backfire" | "blocked";
  public_narration: string;            // 公开落盘的动作结果与环境反馈描写
  secondary_scene_echo?: {             // 可选跨场回响（如传声铜管传到塔顶的失真动静）
    location_id: string;
    public_narration: string;
  } | null;
  state_patches: WorldStatePatch[];    // 确定性更新位置、道具状态或全局 tags
}

export type WorldStatePatch =
  | { op: "move_actor"; actor_id: string; to_location: string }
  | { op: "update_prop"; prop_id: string; location?: string; holder?: string | null; state?: string }
  | { op: "add_tag"; tag: string }
  | { op: "remove_tag"; tag: string };
```

---

## 3. 事件账本（`ledger.jsonl`）与标准剧本中间表示（`Script IR v0.2`）

### 3.1 事件账本行格式（`LedgerEventEnvelope`）

`runs/<run-id>/ledger.jsonl` 每行一条不可变 JSON 记录：

```typescript
export interface LedgerEventEnvelope {
  run_id: string;
  take_id: string;                     // 如 "take-root" | "take-02"
  seq: number;                         // 当前 Take 路径上的严格连续序号 1, 2, 3...
  timestamp: string;                   // ISO-8601
  beat_id: string;
  location_id: string;
  event_kind:
    | "beat_started"
    | "ambient_event"
    | "director_plan"
    | "actor_performance"
    | "arbiter_verdict"
    | "creator_cut_note";
  visibility: {
    scope: "scene" | "whisper" | "soliloquy" | "private";
    owner_or_speaker?: string;
    participants?: string[];           // whisper 必填
    public_mask?: string;              // whisper 供同场非参与者观看的掩码描述
  };
  payload: unknown;                    // 对应 event_kind 的结构化载荷
  state_rev: number;                   // 提交后的 WorldState 版本号
  world_state_snapshot: WorldState;    // 轻量状态快照（单元剧状态极小，直接快照确保 O(1) 任意序号分叉重拍与 UI 拖动回放！）
  diagnostics?: {
    slot_id?: string;
    model_ref?: string;                // 如 "stepfun/step_plan/step-3.7-flash"（绝不含密钥）
    activated_lore_ids?: string[];
    prompt_hashes?: { s: string; h: string; d: string };
    usage?: { prompt_tokens: number; completion_tokens: number; cached_tokens?: number };
  };
}
```

> **工程亮点**：因为单元剧只有 3～4 个角色和十几个关键道具，单次 `WorldState` JSON 仅约 `500~900 Bytes`。每条 `seq` 直接携带 `world_state_snapshot`，使得**从任意历史回合喊“卡”分叉重拍（Fork Take）和剧场页滚动实时回放状态都变成 `O(1)` 零重放误差操作**！

---

### 3.2 标准剧本中间表示（`Script IR` · `script.ir.json`）

所有下游导出器（Markdown、静态剧场 HTML、Storyboard 分镜包）唯一消费的标准格式：

```typescript
export interface ScriptIR {
  ir_version: "0.2";
  world: {
    id: string;
    name: string;
    visual_style: WorldVisualStyle;
    locations: Record<string, LocationMeta>;
    cast: Record<string, CastPublicMeta>;
  };
  episode: {
    id: string;
    title: string;
    premise: string;
    run_id: string;
    take_id: string;
    parent_take_id: string | null;
    fork_seq: number | null;
  };
  scenes: Array<{
    scene_id: string;                  // 稳定 ID，如 "sc_01_bistro_hall"
    scene_number: number;
    location_id: string;
    location_name: string;
    time_of_day: string;
    beats: Array<{
      beat_id: string;
      beat_title: string;
      goal: string;
      entries: ScriptEntry[];
    }>;
  }>;
  stats: {
    total_turns: number;
    total_tokens: number;
    cache_hit_ratio?: number | null;
  };
}

export interface ScriptEntry {
  entry_id: string;                    // 稳定语义 ID，如 "ep01_seq005"（跨 Take 共享未分叉前缀）
  seq: number;
  kind: "ambient" | "dialogue_turn" | "attempt_turn" | "verdict_outcome";
  location_id: string;
  present_cast: string[];              // 当刻在场角色列表（支撑单角色视野滤镜与分镜同框计算）
  speaker_id?: string;
  emotion?: string;
  visibility: {
    scope: "scene" | "whisper" | "soliloquy";
    targets?: string[];
    public_mask?: string;
  };
  action?: string;
  dialogue?: string;
  verdict?: {
    outcome: "success" | "partial" | "backfire" | "blocked";
    matched_rule_ids: string[];
  };
  world_state: WorldState;             // 供剧场页右侧仪表盘 O(1) 同步展示
  xray?: {                             // 供导演透视模式开关（公开纯净导出时可一键剥离）
    inner_thought?: string;
    director_cue?: string;
    activated_lore_ids?: string[];
    intent_summary?: string;
    arbiter_reasoning?: string;
  };
}
```

完整且可直接校验的 `Script IR` 真实示例见 [`../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json`](../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json)。
