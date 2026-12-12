# SoulReel 领域数据契约与多视角 Schema 规范（Data Contracts v0.3）

> **状态**：`Design Draft v0.3`（待人工评审与跨模型复核，冻结后映射为 `packages/core/domain` 中的 `zod` 严格校验器）
> **核心原则**：**纯文本人类可读、编剧源码运行期只读、分场景感官显式建模、多机位投影严格溯源**

---

## 1. 静态世界资产契约（Authoring Files · 运行期只读）

存放于 `worlds/<world-id>/`，纯 YAML + Markdown，不含任何运行时动态账本或 API 凭据。

### 1.1 世界圣经：`world.yaml`

定义空间拓扑（含 `connected_to` 连通图供常规移动确定性校验）、喜剧/物理铁律与视觉一致性锚点：

```yaml
schema_version: "0.3"
id: "lighthouse-bistro"
name: "雾港7号灯塔餐吧"
license: "CC-BY-4.0"
logline: "一座半淹没奇幻海港边的破旧灯塔小餐吧里，爱面子又抠门的前船长、暴躁完美主义主厨与热心改装狂学徒，在吃瓜老水手的旁观仰视下，把日常经营折腾成后台鸡飞狗跳、前台高深莫测的灾难喜剧。"

tone:
  genre: ["单元剧情景喜剧", "多视角反差爽剧/喜剧", "奇幻海港日常"]
  comedy_pillars:
    - "前后台视角反差：主角后台狼狈救火，旁观者前台脑补成绝世高人风范"
    - "信息差雪球：每个人都想瞒住自己的小篓子，结果拼成惊天大篓子"
    - "弹性复位：单集里浓汤糊满天花板也只是烟熏爆炸头，下集照常开门迎客"
  dialogue_style: "短促有动作画面感、口癖鲜明、潜台词与表面台词反差强烈"

visual_style:
  art_direction: "温暖手绘绘本水彩肌理融合定格动画微缩模型光影（黄铜蒸汽暖琥珀灯光与迷雾深海蓝高反差）"
  aspect_ratio: "16:9"
  color_palette: ["黄铜暖琥珀 #D98A2B", "迷雾深海蓝 #1E3A5F", "海皇浓汤奶白 #F6EFE2", "警戒珊瑚红 #D94E34"]

locations:
  - id: "bistro_hall"
    name: "一楼灯塔餐吧大厅"
    description: "八角形橡木老吧台、发条点唱机、四张圆桌；立柱旁有直通塔顶并连通暗管的黄铜传声管，双向弹簧门通往后厨。"
    connected_to: ["galley_kitchen", "lantern_deck"]
    visual_anchor: "Octagonal cozy wooden tavern inside vintage lighthouse ground floor, brass speaking tube horn on wooden pillar, warm Edison bulbs, rainy portholes"
  - id: "galley_kitchen"
    name: "半地下蒸汽后厨"
    description: "布满铜管的船舱式隔音后厨，中央蹲着铆钉高压浓汤锅炉，双向弹簧门通往大厅（关门时大厅看不见后厨内部操作）。"
    connected_to: ["bistro_hall"]
    visual_anchor: "Compact steampunk ship-galley kitchen, oversized riveted brass soup boiler with pressure gauge, hanging cast-iron pans"
  - id: "lantern_deck"
    name: "塔顶巨型透镜灯室"
    description: "螺旋铁梯尽头的环海玻璃灯室，手摇水银菲涅尔透镜与传声管顶层扩音喇叭口。"
    connected_to: ["bistro_hall"]
    visual_anchor: "Top of vintage lighthouse glass lantern room at dusk, giant rotating crystal Fresnel lens, brass speaking tube trumpet"

rules:
  - id: "rule_boiler_temper"
    name: "高压锅炉暴脾气定律"
    trigger_hint: "用非正规手段敲击、堵阀或用土制工具向蒸汽锅炉强行灌气增压时"
    consequence: "必定触发 backfire（喜剧反噬）：后厨压力表假性飙升，同时浓汤泡沫顺暗管倒灌喷发。"
  - id: "rule_speaking_tube"
    name: "黄铜传声管跨场喷发与断章取义定律"
    trigger_hint: "传声管未塞软木塞（tube_plugged == false）且发生暗管泡沫倒灌或吧台急促争执时"
    consequence: "在一楼大厅传声管口直接喷出浓汤泡沫云（大厅可见结果但看不见后厨病因），或向塔顶传去漏掉主语的半截话。"
  - id: "rule_stingy_substitute"
    name: "铁公鸡平替必翻车定律"
    trigger_hint: "用不花钱的土法材料替代正规零件承受高压或招待贵客时"
    consequence: "初看凑合，关键展示节点必连环散架（backfire）。"
  - id: "rule_cartoon_resilience"
    name: "单元剧不死金身定律"
    trigger_hint: "任何蒸汽喷发、碰撞或滑倒"
    consequence: "零真实伤亡，一律表现为滑稽烟熏妆或满脸奶白汤沫，擦把脸继续嘴硬。"
```

---

### 1.2 角色与旁观者灵魂档案：`cast/<character-id>.soul.md`

`v0.3` 新增 **`tier: "core" | "foil"`** 与 **`lens_bias`（主观视角认知滤镜）**，使每个人物既是世界里的实体，又是一台带独特性格色彩的“叙事摄影机”：

- `tier: "core"`：核心主役，参与微拍主动轮转并可发起 `intent`。
- `tier: "foil"`：在场旁观/烘托席角色，占据真实空间位置，仅在高潮点按需触发轻量反应脉冲，并为 `bystander_witness` 爽感视角提供极具反差感的认知滤镜。

```markdown
---
schema_version: "0.3"
id: "old_zhou"
name: "老周（4号桌退休舵手）"
tier: "foil"
role: "bystander_witness"
default_location: "bistro_hall"
model_slot: "foil:default"
color_theme: "#6A8D73"
visual_anchor: "Weathered old harbor sailor in oilskin vest sitting at corner wooden table with a tin mug, wide awestruck eyes, thick white eyebrows"
lens_bias: "狂热迷信『传奇老船长必有深海秘术』的吃瓜捧哏王。看不见后厨的狼狈，习惯把胡船长一切心虚的小动作和意外事故脑补成深不可测的大师级仪式感与厨道绝活。"
relationships:
  captain_hu:
    attitude: "把老胡当年吹过的风暴角牛皮奉为神明传说，对他的一举一动充满敬畏"
    address_as: "胡老船长"
---

# 旁观者性格与烘托定位（Foil Persona & Awe Filter）
在雾港跑了四十年驳船的退休老水手，暴雨天最爱缩在灯塔餐吧靠窗4号桌蹭暖气。他完全不知道餐吧快破产了，反而坚信胡铁锚隐居在此开小馆是为了锤炼传说中的“航海古法厨艺”。

# 标志性旁观反应与口癖（Habits & Reaction Voice）
- 看到任何离奇意外都会倒吸一口凉气、手里的锡酒杯啪嗒抖一下。
- 口癖：“嘶——神乎其技啊！”、“外行看热闹，老夫当年在远洋船上听说过这招……”
```

---

### 1.3 世界书词条：`lorebook/*.yaml`

保持 `constant`（进入 `Zone S` 静态缓存前缀）与 `triggered`（进入 `Zone D` 瞬态尾部）双模式，并采用按**已提交演员逻辑回合**计数的确定性 `delay / sticky / cooldown` 时间语义：

```yaml
schema_version: "0.3"
entries:
  - id: "lore_gold_anchor_guide"
    title: "《雾港美食指南》金船锚星级暗访"
    enabled: true
    mode: "triggered"          # constant (进 Zone S) | triggered (进 Zone D)
    priority: 95
    token_weight: 130
    triggers:
      keywords: ["金船锚", "美食指南", "评审", "暗访", "星级"]
      locations: []
      state_tags: ["inspector_rumor_active"]
    timing:
      delay: 0                 # 至少已完成多少逻辑回合后才允许首次激活
      sticky: 3                # 激活后持续生效的演员逻辑回合数（含当轮）
      cooldown: 2              # sticky 结束后冷却抑制回合数
    content: |
      《雾港美食指南》每年派出穿深灰长雨衣、携银壳计时怀表的匿名评审员微服私访。
      获评“金船锚”即可客流翻十倍；若被贴上“生锈铁锚”黑榜，当月就会沦为全港笑柄。
```

---

### 1.4 单集蓝图：`episodes/epXX/episode.yaml`

新增 `foil_cast`（本集在场旁观席）与 **`recommended_lenses`（预设推荐审片/出片机位清单）**：

```yaml
schema_version: "0.3"
id: "ep01"
world_id: "lighthouse-bistro"
title: "金船锚神秘暗访日"
premise: "传闻金船锚毒舌评审今日冒雨暗访，偏偏后厨主锅炉减压阀断裂、浓汤只剩最后一份底料；老胡抠门让阿噗用打气筒土法增压，后台鸡飞狗跳，而在大厅4号桌旁观老水手和走错门的推销员眼里，却演变成一场深不可测的厨神震撼秀。"

core_cast: ["captain_hu", "chef_lin", "apu"]
foil_cast: ["old_zhou"]
inherit_memories: []

recommended_lenses:
  - lens_id: "lens_omniscient"
    label: "上帝全知群像视角"
    lens_type: "omniscient"
  - lens_id: "lens_bystander_zhou"
    label: "旁观者爽感视角（4号桌老水手老周）"
    lens_type: "bystander_witness"
    anchor_actor_id: "old_zhou"
  - lens_id: "lens_1st_captain_hu"
    label: "第一人称求生视角（胡船长）"
    lens_type: "first_person"
    anchor_actor_id: "captain_hu"
  - lens_id: "lens_3rd_chef_lin"
    label: "限知跟拍悬疑视角（林胡椒）"
    lens_type: "third_person_limited"
    anchor_actor_id: "chef_lin"
```

---

## 2. 运行时结构化 I/O 契约（Simulation Structured Outputs）

### 2.1 总导演微拍规划：`DirectorPlan`

```typescript
export interface DirectorPlan {
  director_reasoning: string;          // 私有调度思考（仅入账本调试轨）
  beat_action: "continue" | "advance_beat" | "wrap_episode";
  next_beat_id?: string;
  ambient_event?: {
    location_id: string;
    sensory_by_location: Record<string, string>; // 按房间显式指定感官描写
    state_patches?: WorldStatePatch[];
  } | null;
  micro_beat_queue: Array<{            // 1..3 步主役微拍队列
    actor_id: string;
    director_cue: string;              // 仅该角色本步可见的潜台词/错位指令
  }>;
  pulse_foil_ids?: string[];           // 可选：本微拍或高潮后脉冲唤醒哪些同场 Foil 旁观角色给出一句烘托反应
}
```

### 2.2 核心角色单步表演：`CharacterPerformance`

明确区分**免裁判常规相邻移动（`move_to`）**与**需裁判介入的涉险意图（`intent`）**，并规范自言自语/隐蔽小动作的 `whisper` 掩码语义：

```typescript
export interface CharacterPerformance {
  inner_thought: string;               // [private] 真实心理算盘，严禁泄露给其他任何人
  emotion:
    | "calm" | "scheming" | "panicked" | "furious"
    | "smug" | "enthusiastic" | "awkward" | "shocked";
  move_to: string | null;              // 常规相邻房间移动（如从 bistro_hall 推门进 galley_kitchen）；不移动填 null
  action: string;                      // 镜头感动作神态（若 intent!=null，必须只写「尝试过程」，严禁预设成功结果！）
  dialogue: string;                    // 台词文本（纯动作无台词填 ""）
  visibility:
    | { scope: "scene" }               // 同房间在场全员完整可见可听
    | {
        scope: "whisper";
        targets: string[];             // 同场耳语接收者列表；若填 [] 表示背身隐蔽小动作/自言自语，同场所有人均只见 public_mask！
        public_mask: string;           // 同房间非目标人物（含旁观者）实际看到的外部肢体掩码，不含任何泄密台词
      }
    | { scope: "soliloquy" };          // 面向观众的内心独白画外音，同场他人在世界内不可听见
  intent: {                            // 纯对话/常规相邻移动填 null；涉险/争夺/违规操作机关时填写并触发 RuleArbiter
    type: "interact_prop" | "contest" | "trigger_mechanism" | "blocked_move" | "custom";
    target_id?: string;
    summary: string;
  } | null;
}
```

### 2.3 在场旁观席轻量反应脉冲：`FoilReaction`

仅在高潮/反噬节点按需唤醒，不发起 `intent`、不打断主线：

```typescript
export interface FoilReaction {
  inner_impression: string;            // 旁观者基于自身 lens_bias 对眼前奇观的脑补解读（如迪化仰视或错愕吐槽）
  emotion: "awestruck" | "shocked" | "confused" | "amused" | "impressed";
  action: string;                      // 旁观席外部烘托动作（如手里的酒杯抖落、倒吸凉气拍大腿）
  dialogue: string;                    // 简短旁观感叹台词（可为空 ""）
}
```

### 2.4 规则裁判分场景裁决：`ArbiterVerdict`

```typescript
export interface ArbiterVerdict {
  arbiter_reasoning: string;
  matched_rule_ids: string[];
  outcome: "success" | "partial" | "backfire" | "blocked";
  canonical_truth: string;             // 上帝全知视角下的完整因果事实摘要
  sensory_by_location: Record<string, string>;
  // 关键设计！key 为受波及的 location_id，value 为身处该房间的人唯一能感知到的现象描写。
  // 身在 bistro_hall 的人只收到 sensory_by_location["bistro_hall"]，绝不夹带 galley_kitchen 的未目击病因！
  state_patches: WorldStatePatch[];
}
```

---

## 3. 多机位视角契约（`LensSpec` & `Multi-POV Script IR v0.3`）

### 3.1 叙事机位规格：`LensSpec`

```typescript
export type LensSpec =
  | {
      lens_id: string;
      label: string;
      lens_type: "omniscient";
    }
  | {
      lens_id: string;
      label: string;
      lens_type: "bystander_witness";
      // 既可绑定世界内的 Foil 角色（带性格脑补滤镜），也可事后任意指定某个房间的虚拟路人固定机位！
      anchor:
        | { kind: "actor"; actor_id: string }
        | { kind: "spatial_camera"; location_id: string; observer_archetype: string };
    }
  | {
      lens_id: string;
      label: string;
      lens_type: "first_person" | "third_person_limited";
      anchor_actor_id: string;
    }
  | {
      lens_id: string;
      label: string;
      lens_type: "rashomon_montage";
      segments: Array<{
        segment_title: string;
        seq_from: number;
        seq_to: number;
        sub_lens: Exclude<LensSpec, { lens_type: "rashomon_montage" }>;
      }>;
    };
```

### 3.2 多视角标准剧本中间表示：`Multi-POV Script IR v0.3`（`script.ir.json`）

一份 `Script IR v0.3` 同时承载：
1. **`canonical_ledger_slice`（结构化世界与分场景认知基准流）**：支撑工作台前端离线 `0 Token` 毫秒级任意切视角与双栏真相反差对比；
2. **`lens_projections`（编译好的多视角成稿轨道）**：支撑一键导出特定视角（如「旁观者爽剧版」vs「第一人称求生版」vs「群像舞台版」）的可读剧本与带机位景别（`camera_pov`）的 `Storyboard JSON`。

```typescript
export interface ScriptIRv03 {
  ir_version: "0.3";
  world: {
    id: string;
    name: string;
    visual_style: WorldVisualStyle;
    locations: Record<string, LocationMeta>;
    cast: Record<string, CastPublicMeta>; // 含 tier: "core" | "foil" 与 lens_bias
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
  // 1. 客观与分场景认知基准轨道（供工作台 0ms 确定性实时切任意视角）
  canonical_scenes: Array<{
    scene_id: string;
    scene_number: number;
    time_of_day: string;
    beats: Array<{
      beat_id: string;
      beat_title: string;
      goal: string;
      entries: CanonicalScriptEntry[];
    }>;
  }>;
  // 2. 多机位叙事投影成稿轨道（同一事件链的不同视角讲法与镜头机位）
  lens_projections: Record<string, CompiledLensProjection>;
  stats: {
    total_turns: number;
    total_tokens: number;
    cache_hit_ratio?: number | null;
  };
}

export interface CanonicalScriptEntry {
  entry_id: string;                    // 稳定语义 ID，如 "ep01_seq008"
  seq: number;
  kind: "ambient" | "dialogue_turn" | "attempt_turn" | "verdict_outcome" | "foil_reaction";
  primary_location_id: string;         // 事件发起主场景
  move_transition?: {                  // 若本步发生了合法相邻移动，显式记录起止点，杜绝瞬移歧义
    actor_id: string;
    from_location: string;
    to_location: string;
  } | null;
  speaker_id?: string;
  emotion?: string;
  visibility: {
    scope: "scene" | "whisper" | "soliloquy";
    targets?: string[];
    public_mask?: string;
  };
  action?: string;
  dialogue?: string;
  sensory_by_location: Record<string, string>; // 每个受影响场景的在场者实际看到的表象描写
  verdict?: {
    outcome: "success" | "partial" | "backfire" | "blocked";
    matched_rule_ids: string[];
    canonical_truth: string;
  };
  world_state: WorldState;             // 当步提交后的完整状态快照（含全员精确位置）
  xray?: {
    inner_thought?: string;
    director_cue?: string;
    activated_lore_ids?: string[];
    intent_summary?: string;
    arbiter_reasoning?: string;
  };
}

export interface CompiledLensProjection {
  lens_spec: LensSpec;
  narrative_voice_summary: string;
  blocks: Array<{
    block_id: string;
    source_seq_refs: number[];         // 强制溯源至 canonical entries 的 seq，严禁无源编造！
    camera_pov:
      | "omniscient_stage_wide"
      | "bystander_table_low_angle_awe"
      | "first_person_subjective"
      | "third_person_over_shoulder"
      | "close_up_reaction";
    visible_location_id: string;
    narration: string;                 // 按该机位人称与认知边界渲染的画面/心理叙事
    heard_dialogue?: string | null;    // 该机位实际听见的台词（未听见的耳语在此恒为 null！）
    observer_internal_take?: string;   // 观察者（如“我”或“旁观者老周”）的主观心理反应/爽感烘托
  }>;
}
```

完整且已通过 JSON 语法与认知隔离交叉核验的三视角黄金样片见 [`../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json`](../worlds/lighthouse-bistro/episodes/ep01/golden-sample/beat-02.script.ir.json)。
