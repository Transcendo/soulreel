# SoulReel 文件格式（Data Contracts v0.4）

> **状态**：`v0.4`。已按 POC 实际用到的结构修订；构建时落成 `zod` 校验器。POC 为省事把过程产物存成了 JSON，正式实现按本文用 YAML。
> **上游**：[`../PLAN.md`](../PLAN.md)　**流程说明**：[`architecture.md`](architecture.md)

所有文件都是人能直接读写的 YAML、Markdown 或 JSON。下面的例子取自示范世界《雾港7号灯塔餐吧》。

| 类别 | 文件 | 谁写 | 运行时 |
| --- | --- | --- | --- |
| 设定 | `world.yaml`、`cast/*.md`、`playbook.yaml` | 人 | 只读 |
| 已播记录 | `canon/episode-log.yaml` | `accept` 命令 | 只追加 |
| 过程产物 | `premise.yaml`、`outline.yaml`、`scenes/*`、`critique-N.yaml` | 流程各阶段，人可手改 | 写入 `runs/<run-id>/` |
| 成稿 | `script.md`、`script.json` | 打磨阶段 | 写入 `runs/<run-id>/`，签收后复制到集目录 |
| 评测与配置 | `eval/rubric.yaml`、`soulreel.config.yaml` | 人 | 只读 |

---

## 1. 设定文件

### 1.1 `world.yaml`：世界

```yaml
schema_version: "0.4"
id: "lighthouse-bistro"
name: "雾港7号灯塔餐吧"
logline: "破旧灯塔小餐吧里，死要面子又抠门的前船长、暴躁完美主义主厨和热心改装狂学徒，每天把日常经营折腾成后台鸡飞狗跳、前台高深莫测的喜剧。"

tone:
  genre: ["单元剧情景喜剧", "奇幻海港日常"]
  dialogue_style: "短促、有动作画面感、口癖鲜明、表面话和心里话反差大"

locations:
  - id: "bistro_hall"
    name: "一楼大厅"
    description: "橡木吧台、点唱机、四张圆桌；立柱旁有黄铜传声管，弹簧门通后厨。"
    connected_to: ["galley_kitchen", "lantern_deck"]
    sees_into: []                # 从这里能直接看到的其他地点；空表示关门后互相看不见
    visual_anchor: "Octagonal cozy wooden tavern inside vintage lighthouse ground floor, brass speaking tube on pillar"
  - id: "galley_kitchen"
    name: "半地下后厨"
    description: "布满铜管的隔音后厨，中央是高压浓汤锅炉。"
    connected_to: ["bistro_hall"]
    sees_into: []
    visual_anchor: "Compact steampunk ship-galley kitchen, oversized riveted brass soup boiler"

rules:                           # 世界铁律：场务判定后果的依据
  - id: "rule_boiler_temper"
    name: "锅炉暴脾气"
    when: "用非正规手段敲击、堵阀或强行给锅炉灌气"
    then: "必定翻车：压力表假性回升，浓汤泡沫顺暗管倒灌喷发。"
  - id: "rule_cartoon_resilience"
    name: "不死金身"
    when: "任何喷发、碰撞、滑倒"
    then: "没有真实伤亡，只有滑稽的烟熏脸或满脸汤沫。"

lore:                            # 常识：全部角色都知道，每次都完整提供
  - "餐吧唯一的招牌是林胡椒的深海皇冠浓汤，其余只有炸小银鱼和硬烤饼。"
  - "《雾港美食指南》每年派匿名评审暗访，评上金船锚身价百倍，评上生锈铁锚沦为笑柄。"

visual_style:                    # 仅供后期视频使用，前期不参与剧本生成
  art_direction: "手绘水彩质感，黄铜暖光与深海蓝对比"
  aspect_ratio: "16:9"
```

### 1.2 `cast/<id>.md`：角色

```markdown
---
schema_version: "0.4"
id: "captain_hu"
name: "胡铁锚（老胡）"
tier: "core"                     # core 主角 | foil 常驻配角（主要负责围观和烘托）
default_location: "bistro_hall"
bias: "破产掌柜的求生滤镜：每一秒都觉得钱在流走、谎话要穿帮，脸上还得保持传奇船长的淡定。"
relationships:
  chef_lin:
    attitude: "靠她的汤撑门面，又怕她罢工或逼自己花钱"
    address_as: "林大厨 / 小林啊"
visual_anchor: "Stout middle-aged retired sea captain, braided salt-and-pepper beard, brass pocket watch"
---

# 欲望
把餐吧吹成雾港名店，赚钱赎回当年赔掉的大帆船；任何时候都不能丢"传奇老船长"的派头。

# 缺陷
极度抠门，死要面子。东西坏了第一反应是藏起来、缠上胶带、编一段航海典故糊弄过去。

# 习惯与口癖
- 一心虚就用拇指弹怀表盖，"咔哒、咔哒"。
- 爱用航海术语包装寒酸现状："这不叫漏雨，这叫全天候甲板浪花氛围！"

# 秘密与底线
- 秘密：账上只剩 3 枚银币零 8 个铜板。
- 底线：暴风雨夜绝不熄塔顶的灯；外人欺负自己人时第一个站出来。

# 台词示例
- 拒绝花钱时："请铜匠？十二枚银币那是抢劫！老水手修阀门只靠智慧、麻绳和一点点勇气！"
```

正文是自由的 Markdown，整篇交给扮演该角色的模型和编剧；建议包含欲望、缺陷、习惯与口癖、秘密与底线、台词示例这几部分。整份档案只有本人（和编剧、场务）能看到，其他角色看不到。

### 1.3 `playbook.yaml`：节目配方

说明"这个节目的一集长什么样"，是点子和大纲阶段的主要依据。

```yaml
schema_version: "0.4"
format:
  target_runtime_min: 11
  scene_count: [6, 8]
  script_chars: [2800, 3800]     # 全集成稿的大致字数（含动作行）
  max_locations: 3
  max_speaking_roles: 5          # 含单集客串
  max_guests: 1

structure:                       # 每集的骨架
  - id: "setup"
    desc: "日常被一件小事打破，主角出于缺陷做了一个省事的错误决定"
  - id: "escalate"
    desc: "为了掩盖上一个篓子捅出更大的篓子，至少升级两次"
  - id: "collide"
    desc: "各人瞒着的事在同一时刻撞在一起"
  - id: "payoff"
    desc: "荒诞的方式收场，结果与主角的努力无关或相反"
  - id: "reset"
    desc: "一切恢复原样，主角没有吸取教训"

engines:                         # 喜剧引擎：点子出题时至少选一个
  - id: "front_back_gap"
    desc: "后台狼狈救火，前台的人看到的却是高深莫测"
  - id: "snowball_secret"
    desc: "每个人都想瞒住自己的小篓子，合起来成了大篓子"
  - id: "literal_order"
    desc: "一句随口的命令被字面执行到底"

running_gags:
  - id: "pocket_watch"
    desc: "老胡心虚就弹怀表盖"
  - id: "zhou_awe"
    desc: "老周把一切意外解读成宗师秘术"

never:                           # 禁区
  - "真实伤亡或永久性的损失"
  - "角色突然变聪明、互相坦白、认真道歉"
  - "把世界状态带到下一集"
```

### 1.4 `canon/episode-log.yaml`：已播记录

只由 `accept` 追加，用于点子去重。

```yaml
schema_version: "0.4"
episodes:
  - id: "ep01"
    title: "金船锚神秘暗访日"
    logline: "评审暗访当天锅炉阀门断了，老胡让阿噗用打气筒顶着。"
    core_gag: "土法增压导致浓汤从传声管喷出，被旁人当成厨艺绝活"
    engine_ids: ["front_back_gap", "snowball_secret"]
    gags_used: ["pocket_watch", "zhou_awe"]
    guests: ["走错门的保险推销员"]
```

---

## 2. 过程产物

### 2.1 `premise.yaml`：点子

候选文件 `premises.yaml` 是同样结构的列表，每项另带 `score` 和 `critic_note`。

```yaml
schema_version: "0.4"
id: "p07"
seed:
  flaw_of: "captain_hu"
  engine_ids: ["front_back_gap"]
logline: "评审暗访当天锅炉阀门断了，老胡舍不得花钱，让阿噗用打气筒顶着。"
trigger: "后厨锅炉的减压阀裂了，而传闻评审今天会来"
wants:
  captain_hu: "一分钱不花把今天混过去，还不能丢面子"
  chef_lin: "用最后一份底料做出完美的汤"
  apu: "证明自己的改装发明有用"
escalation: "土法增压引发泡沫倒灌 → 走错门的推销员被当成评审 → 总喷发"
ending: "推销员被汤的味道震住落荒而逃，三人以为得罪了评审；真评审在窗外留下预约徽章"
guests:
  - id: "raincoat_salesman"
    name: "灰雨衣推销员"
    persona: "一本正经的锅炉保险推销员，满口风险条款"
    secret: "他只是走错了门"
```

### 2.2 `outline.yaml`：大纲

```yaml
schema_version: "0.4"
episode_id: "ep01"
title: "金船锚神秘暗访日"
premise_id: "p07"
guests: [ … 同 premise … ]

initial_state:
  time: "傍晚，暴雨将至"
  positions:
    captain_hu: "bistro_hall"
    apu: "bistro_hall"
    old_zhou: "bistro_hall"
    chef_lin: "galley_kitchen"
  props:
    steam_boiler: { name: "怒海二号锅炉", at: "galley_kitchen", holder: null, state: "减压阀裂开漏气" }
    broken_valve: { name: "半截断阀", at: "bistro_hall", holder: "apu", state: "滚烫，藏在围裙兜里" }
  facts:
    - { id: "f_broke", text: "账上只剩 3 枚银币", known_by: ["captain_hu"] }
    - { id: "f_valve", text: "锅炉减压阀断了", known_by: ["apu"] }
    - { id: "f_last_base", text: "浓汤底料只剩最后一份", known_by: ["chef_lin"] }

scenes:
  - id: "s02"
    structure_id: "escalate"
    location: "bistro_hall"      # 这场戏的主要地点
    time: "傍晚，暴雨"
    positions:                   # 开场时本场涉及的每个人在哪；一场戏可以同时涉及两个地点
      captain_hu: "bistro_hall"
      apu: "bistro_hall"
      old_zhou: "bistro_hall"
      chef_lin: "galley_kitchen"
      raincoat_salesman: "offstage"   # 尚未登场的客串固定写 offstage
    purpose: "老胡拒绝花钱，密令阿噗用打气筒救火"
    change: "阿噗带着打气筒进了后厨；林胡椒误以为两人在算计小费"
    goals:                       # 每条只给对应角色看
      captain_hu: "不花钱，不露怯，尤其当着老周的面"
      apu: "拿到许可去用自己的发明"
      chef_lin: "问清楚气压为什么掉了"
    info_gap:
      - "林胡椒和老周听不到老胡对阿噗说了什么"
      - "老周不知道阀门断了"
    must_happen: ["老胡对阿噗的指令是悄悄话"]
    must_not: ["任何人说出阀门断了的事实"]
    gags: ["pocket_watch"]
    strategy: "writer"           # 可选，仅在 scene_strategy 为 mixed 时生效：writer | staged

ending:
  payoff: "推销员丢下免检回执逃走，三人抱头哀嚎"
  reset: "店里一片狼藉但照常营业，老胡仍然没换阀门"
```

### 2.3 `scenes/sNN.events.jsonl`：演出记录（仅 `staged` 策略）

每行一条事件。这是知情过滤的依据。

```typescript
interface StageEvent {
  seq: number;
  scene_id: string;
  kind: "line" | "attempt" | "outcome" | "inject";
  actor_id?: string;             // inject 由场务产生，没有行动者
  location: string;              // 事件发生的地点（角色移动前所在的地点）
  positions: Record<string, string>;   // 事件发生时所有人的位置快照，知情过滤靠它判断"谁在场"

  // 角色表演（line、attempt）
  thought?: string;              // 心里话：只有本人可见
  action?: string;               // 动作。attempt 时只写尝试过程，不写结果
  dialogue?: string;
  audience?: "present" | string[];   // present 表示同一地点的所有人；数组表示悄悄话的听者，空数组表示背着所有人
  cover?: string;                // audience 为数组时必填：同一地点的其他人看到的外观
  cue?: string;                  // 场务给该角色的提示：只有本人可见
  move?: { from: string; to: string };   // 说完做完之后走到相邻地点；由代码校验是否连通
  attempt?: { summary: string; target?: string } | null;

  // 后果或外部事件（outcome、inject）
  verdict?: "success" | "partial" | "backfire" | "blocked";
  rule_ids?: string[];
  truth?: string;                // 客观上发生了什么：不给任何角色
  perceived?: Record<string, string>;   // 按地点：这里的人看到、听到了什么
  changes?: StateChanges;
}

interface StateChanges {
  positions?: Record<string, string>;
  props?: Record<string, Partial<PropState>>;
  facts_new?: Fact[];
  facts_learned?: Array<{ fact_id: string; by: string[] }>;
}

interface WorldState {
  positions: Record<string, string>;   // 地点 id，或 "offstage"（不在任何场景里）
  props: Record<string, PropState>;
  facts: Fact[];
}
interface PropState { name: string; at: string; holder: string | null; state: string }
interface Fact { id: string; text: string; known_by: string[] }
```

世界状态在每场戏结束时随演出记录一起落盘，续跑以"场"为单位。

### 2.4 角色单步输出与场务输出

```typescript
interface CharacterTurn {
  thought: string;
  action: string;
  dialogue: string;              // 没有台词填 ""
  audience: "present" | string[];
  cover?: string;
  move_to?: string | null;       // 走到相邻地点；由代码校验是否连通。移动和到达后做的事分两步
  attempt?: { summary: string; target?: string } | null;   // 有后果的尝试，交场务判定
}

type StageManagerStep =
  | { do: "cue"; queue: Array<{ actor_id: string; cue: string }> }   // 一次排 1～3 个人依次行动
  | { do: "inject"; location: string; truth: string; perceived: Record<string, string>; changes?: StateChanges }
  | { do: "end_scene"; reason: string };

interface AttemptRuling {
  verdict: "success" | "partial" | "backfire" | "blocked";
  rule_ids: string[];
  truth: string;
  perceived: Record<string, string>;
  changes: StateChanges;
}
```

### 2.5 `critique-N.yaml`：批评

```yaml
round: 1
scores:                          # 维度见 eval/rubric.yaml，1～5 分
  premise: 4
  character: 4
  escalation: 3
  funny: 2
  ending: 4
continuity_errors:
  - { scene_id: "s04", issue: "林胡椒提到了打气筒，但她没看见也没人告诉她" }
notes:
  - { scene_id: "s03", lines: [12, 18], issue: "三句都在重复解释误会，没有新信息", suggest: "删到一句，换成动作" }
verdict: "revise"                # revise | pass
```

---

## 3. 成稿

### 3.1 `script.md`

人读的剧本。场景标题、动作行、角色名加台词，括号内是表演提示。

```markdown
# 金船锚神秘暗访日

## 第 2 场　一楼大厅　傍晚，暴雨

后厨传来一声尖利的漏气哨。弹簧门被撞开，林胡椒提着铜汤勺冲出来。

**林胡椒**（敲勺）：气压怎么掉到红线了？

阿噗趁乱把一截滚烫的断阀塞进老胡手心。老胡手一抖，脸上纹丝不动。

**老胡**（弹怀表盖，咔哒）：那是我特意调的"风暴角间歇式呼吸火候"。
```

### 3.2 `script.json`

给下游用的结构化版本，内容与 `script.md` 一一对应。

```typescript
interface Script {
  schema_version: "0.4";
  world_id: string;
  episode_id: string;
  title: string;
  scenes: Array<{
    id: string;
    location: string;
    time: string;
    present: string[];
    elements: Array<
      | { type: "action"; text: string }
      | { type: "dialogue"; speaker: string; text: string; parenthetical?: string }
    >;
  }>;
  meta: {
    run_id: string;
    scene_strategy: "writer" | "direct" | "staged" | "mixed";
    models: Record<string, string>;   // 角色 → "连接名/模型名"，不含任何密钥
  };
}
```

---

## 4. 评测与配置

### 4.1 `eval/rubric.yaml`：评分表

```yaml
schema_version: "0.4"
scale: [1, 5]
dimensions:
  - id: "premise"
    name: "点子新鲜度"
    anchors:
      1: "老套，一句话就能猜到全集"
      3: "设定合理但没有意外"
      5: "点子本身就让人想看，且只可能发生在这个世界"
  - id: "character"
    name: "角色像不像"
  - id: "escalation"
    name: "冲突升级"
  - id: "funny"
    name: "好不好笑"
  - id: "ending"
    name: "结尾与复位"
  - id: "continuity"
    name: "连续性"
    hard: true                   # 有硬错误直接不过线
  - id: "producible"
    name: "可拍性"
```

每个维度都要写 1、3、5 三档描述；这里只展开了一个作为示例。分数只留档参考，不作为过线条件：POC 里模型打的绝对分几乎没有区分度。

### 4.2 `soulreel.config.yaml`：模型与预算

```yaml
connections:                     # 一个连接 = 一个地址 + 一种协议 + 一个密钥变量
  main:
    protocol: "openai-compatible"
    base_url: "https://example.invalid/v1"
    api_key_env: "SOULREEL_MAIN_API_KEY"     # 只写环境变量名
  local_claude:
    protocol: "claude-cli"       # 调用本机的 claude 命令行，不需要密钥
  mock:
    protocol: "mock"

roles:
  showrunner:    { connection: "main", model: "<强模型>" }
  writer:        { connection: "main", model: "<强模型>" }
  critic:        { connection: "main", model: "<强模型>" }
  judge:         { connection: "main", model: "<强模型>" }
  stage_manager: { connection: "main", model: "<中等模型>" }
  scribe:        { connection: "main", model: "<中等模型>" }
  character:     { connection: "main", model: "<便宜模型>" }

scene_strategy: "writer"         # writer（默认）| direct | staged（实验性）| mixed（实验性）

budget:
  max_turns_per_scene: 14
  max_requests_per_run: 200
  max_tokens_per_run: 600000
  request_timeout_ms: 60000
  max_polish_rounds: 1
  script_chars_tolerance: 0.1     # 成稿字数允许超出 playbook 上限的比例，超过则报错并要求压缩
```

预算数字是初始值，按实测调整（POC 里角色扮演一集约 127 次请求）。连接之间不自动回退。
