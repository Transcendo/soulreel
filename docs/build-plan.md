# SoulReel 构建计划（Build Plan）

> **给谁看**：负责写代码的模型（Opus 5.5）和审阅的人。
> **用法**：在仓库根目录开一个 Claude Code 会话，粘贴本文第 9 节的 `/goal` 条件即可开始。
> **前置状态**：架构设计稿 `v0.4` 与小型验证（POC）已完成，结论见 [`../experiments/poc/REPORT.md`](../experiments/poc/REPORT.md)。

---

## 1. 开工前必读

按顺序读完再动手：

1. [`../AGENTS.md`](../AGENTS.md)：红线，全程遵守。
2. [`../PLAN.md`](../PLAN.md)：目标与四层架构。
3. [`architecture.md`](architecture.md)：各阶段、场戏引擎、评测、模块边界。
4. [`data-contracts.md`](data-contracts.md)：所有文件格式。
5. [`../experiments/poc/REPORT.md`](../experiments/poc/REPORT.md) 和 `experiments/poc/lib/*.mjs`：POC 的结论和可运行的参考实现。**提示词已经过真实模型验证，移植时原样搬入，只做报告第 6 节要求的修改，不要重写。** 报告第 6 节的十条工程经验已分配到下面各里程碑，标记为〔经验 n〕。

## 2. 要建成什么

一个命令行工具 `soulreel`：读取 `worlds/<id>/` 下的设定，经"点子 → 大纲 → 场戏 → 打磨 → 签收"产出一集剧本，并自带评测与对照实验能力。POC 已证明流程可行；本计划把它做成结构清晰、有测试、可续跑的正式代码。

POC 定下的取舍（详见报告第 5 节）：

- 默认写法是 `writer`（按大纲逐场写）；`direct`（不要大纲，一次写完）作为可选写法。
- `staged`（角色扮演）和 `mixed` 是**实验性**写法：必须实现并有完整测试，但默认关闭，文档和帮助信息里标明"实验性"。
- 打磨是必经步骤，默认一轮。

**`experiments/poc/` 是证据和参考，不要修改或删除其中任何文件。**

**不在本次范围**：网页界面、视频与分镜、多机位视角、外部角色卡导入、第二个示范世界。

## 3. 固定的技术决定

| 项目 | 决定 |
| --- | --- |
| 运行时 | Node.js 24 及以上，直接运行 `.ts`（原生类型剥离），不设构建步骤。因此不使用 `enum`、参数属性、`namespace` 这类需要转译的语法 |
| 语言 | TypeScript `strict`，ESM，导入路径带 `.ts` 后缀；`tsconfig` 开启 `noEmit`、`allowImportingTsExtensions`、`erasableSyntaxOnly`、`verbatimModuleSyntax` |
| 包管理 | `npm`，单包（不建 monorepo） |
| 依赖 | 运行时只允许 `zod`、`yaml`；开发依赖只允许 `typescript`、`vitest`、`@types/node`。需要新增依赖时先在本文件"偏差记录"里写明理由 |
| 入口 | `package.json` 的 `bin.soulreel` 指向 `src/cli/main.ts`；同时提供 `npm run soulreel -- <args>` |
| 参数解析 | 用 `node:util` 的 `parseArgs`，不引入命令行框架 |
| 文件格式 | 设定与过程产物用 YAML/Markdown/JSONL，字段以 `data-contracts.md` 为准 |

## 4. 目录与模块边界

```text
src/
├── contracts/   全部 zod 校验器与类型（唯一的类型真源）
├── bible/       读取并校验设定，拼出给各角色看的文本
├── llm/         LlmClient 接口；mock、claude-cli、openai-compatible 三个适配器；预算；调用日志
├── store/       运行目录读写、阶段产物缓存、单写锁、accept
├── prompts/     全部提示词（从 POC 原样移植）
├── stages/      premise、outline、write、polish
├── staging/     场戏引擎：知情过滤、状态更新、循环、书记
├── eval/        评分表、两两对比、盲评包、实验运行器、报告
└── cli/         命令行
tests/           单元测试、不变量测试、全流程测试与测试夹具
```

硬性边界（用测试守住，见里程碑 M1）：

- `contracts`、`prompts`、`stages`、`staging`、`eval` 不得导入 `node:fs`、`node:child_process`、`node:http(s)`，也不得使用全局 `fetch`。它们只通过参数拿到 `LlmClient` 和 `Store` 接口。
- 只有 `llm/` 的适配器可以发起模型调用；只有 `store/` 和 `bible/` 的加载器可以碰文件系统；`cli/` 负责把它们装配起来。
- `staging/` 里的知情过滤与状态更新是纯函数，不调用模型。

## 5. 命令行规格

所有命令都接受 `--world <id>`（默认 `lighthouse-bistro`）、`--config <path>`（默认 `soulreel.config.yaml`）、`--mock`（强制所有角色使用假模型，不读配置里的连接）。

| 命令 | 作用 | 关键参数 |
| --- | --- | --- |
| `soulreel validate` | 校验设定文件及其内部引用 | `--world` |
| `soulreel premise` | 出点子、去重、评分；选定一个 | `--episode`、`--run`、`--n 8`、`--pick <id>` 或 `--auto` |
| `soulreel outline` | 把选中的点子展开成大纲并审一轮 | `--episode`、`--run`、`--approve` |
| `soulreel write` | 写出初稿 | `--strategy writer\|direct\|staged\|mixed`，默认 `writer`；后两种标注为实验性 |
| `soulreel polish` | 连续性检查、批评、改写，产出 `script.md` 与 `script.json` | `--max-rounds` |
| `soulreel accept` | 签收：复制定稿到集目录，追加已播记录 | `--episode`、`--run` |
| `soulreel run` | 依次执行以上各阶段；遇到人工确认点停下并提示下一条命令 | `--auto` 跳过确认点 |
| `soulreel experiment` | 同一批点子跑 A/B/C 三条线并做模型两两评审，生成盲评包 | `--premises <n\|file>`、`--lines A,B,C`、`--run` |
| `soulreel eval blind` | 读取人填好的盲评排序，对照答案出结果 | `--run` |
| `soulreel eval report` | 汇总一次实验的胜场、成本、泄露审计 | `--run` |

人工确认点有三个：选点子（`--pick`）、批准大纲（`--approve`）、签收（`accept`）。`--auto` 用评审的首选代替人工选择，并在 `run.yaml` 里记下"确认点被自动跳过"。每个阶段开始前检查产物是否已存在，存在则跳过。

## 6. 里程碑

每个里程碑完成后：勾掉本节对应的复选框，运行 `npm run verify`，在本地提交一次（提交信息用中文，写明里程碑编号）。**不推送，不开 PR。**

### M0 脚手架

- [x] `package.json`、`tsconfig.json`（`noEmit`、`strict`、`allowImportingTsExtensions`）、`vitest` 配置、`.gitignore` 补充。
- [x] `npm run typecheck`、`npm test`、`npm run verify` 三个脚本。`verify` 依次执行类型检查、全部测试，全部通过后打印一行 `VERIFY OK`，任一步失败则以非零码退出且不打印该行。
- [x] `soulreel --help` 列出第 5 节的全部命令。

**过关**：`npm run verify` 打印 `VERIFY OK`；`node src/cli/main.ts --help` 正常输出。

### M1 契约与设定加载

- [x] `src/contracts/` 覆盖 `data-contracts.md` 的全部结构：world、cast 档案头、playbook、episode-log、premise、outline、StageEvent、WorldState、CharacterTurn、StageManagerStep、AttemptRuling、critique、Script、rubric、config。
- [x] `src/bible/`：加载设定，检查引用完整性（地点相邻关系互相存在、角色关系指向存在的角色、固定梗与引擎 id 唯一）。
- [x] `soulreel validate` 对 `worlds/lighthouse-bistro` 通过；对 `tests/fixtures/bad-worlds/` 下至少 5 种坏设定各报出明确的错误信息。
- [x] 一条"模块边界"测试：扫描第 4 节列出的目录，断言没有被禁止的导入。

**过关**：上述测试通过；`soulreel validate` 输出包含 `OK`。

### M2 模型层

- [x] `LlmClient` 接口：`generate`（结构化输出，带 zod 校验与一次修复重试）和 `text`（自由文本）。入参含 `role`、`tag`、`system`、`prompt`。
- [x] `mock` 适配器：完全确定性、不联网。为每个角色提供一个生成器，能对任意合法请求返回通过校验的输出（例如角色回合轮流产出带编号的台词，场务在固定回合数后收场）。同时支持用夹具文件按 `tag` 精确指定输出，供不变量测试构造悄悄话、跨地点后果等场景。
- [x] `claude-cli` 适配器：从 `experiments/poc/lib/llm.mjs` 移植，包括中性工作目录、关闭工具与 MCP、超时、重试〔经验 10〕。子进程的启动通过可注入的函数完成，测试里用假的替身，不真的启动 `claude`。
- [x] `openai-compatible` 适配器：用 `fetch` 调 `/chat/completions`；密钥只从配置指定的环境变量读取。用测试内启动的本地假 HTTP 服务验证请求格式与错误处理。
- [x] 预算守卫：请求数、总 token、单次超时、每场回合数；触顶抛出带明确原因的错误。
- [x] 调用日志 `calls.jsonl`：角色、tag、"连接名/模型名"、token、耗时。日志和任何产物里都不得出现密钥；写一条测试，用假密钥跑一次后在运行目录全文搜索该字符串，断言找不到。
- [x] 配置加载：`soulreel.config.yaml` 与仓库内的 `soulreel.config.example.yaml`。连接之间不自动回退。

**过关**：上述测试通过，全程无真实网络请求。

### M3 存储与续跑

- [x] `Store` 接口与文件实现：运行目录布局按 `architecture.md` 第 6 节；阶段产物"存在即跳过"；`run.yaml` 记录策略、各角色所用模型标识、预算、确认点是否被自动跳过。
- [x] 单写锁：同一运行目录第二个进程写入时报错退出。
- [x] 设定只读：除 `accept` 外，任何命令都不得在 `worlds/<id>/` 下写入 `runs/` 以外的位置。用测试守住。

**过关**：续跑测试（在某阶段后中断，重跑不重复调用模型，调用计数不变）与只读测试通过。

### M4 编剧室：点子与大纲

- [x] 点子：出题种子（角色缺陷 × 喜剧引擎的确定性组合）、生成、与已播记录去重、评分、`--pick` / `--auto`。排序和"首选"由代码按各项分数之和计算，不采用模型自己填的首选〔经验 6〕。
- [x] 大纲：生成、结构校验（场数范围、id 合法、每场有 `change`）、批评、**最多一次修订**〔经验 9〕、`--approve`。
- [x] 提示词从 `experiments/poc/lib/pipeline.mjs` 原样移植到 `src/prompts/`。

**过关**：`--mock` 下 `premise --auto` 与 `outline --approve` 产出通过校验的 `premise.yaml`、`outline.yaml`。

### M5 场戏（`writer` 策略）与成稿格式

- [x] 逐场写作：每场拿到设定、完整大纲、前面已写的场戏，以及按"全集目标字数 ÷ 场数"算出的本场字数预算〔经验 1〕。
- [x] 剧本格式：`script.md` 的固定写法，以及 `script.md` ↔ `script.json` 的解析与生成；往返测试（md → json → md 内容等价）。
- [x] `direct` 写法：设定 + 点子，一次写完整集，不需要大纲。
- [x] 字数统计函数（不计空白）与字数检查：成稿超过 `playbook.format.script_chars` 上限乘以 `(1 + script_chars_tolerance)` 时判为不合格〔经验 1〕。

**过关**：`--mock` 下 `write --strategy writer` 产出各场文件与初稿；往返测试通过。

### M6 打磨

- [x] 代码连续性检查：说话的人必须是本集的角色或客串；每场的地点必须存在；出场的人必须出现在该场大纲的 `positions` 里。
- [x] 批评（按评分表输出分数与逐条意见）与定向改写；轮数由 `max_polish_rounds` 决定，默认 1；分数只留档，不作为停止条件〔经验 5〕；每轮草稿与批评留档。
- [x] 改写后做字数检查；超限则追加一次"只压缩、不改事实"的改写，仍超限就如实报告〔经验 1〕。
- [x] 产出 `script.md` 与 `script.json`，`meta` 里只写"连接名/模型名"。

**过关**：`--mock` 下 `polish` 产出合法的成稿；用夹具构造一份超长稿，断言会触发压缩，压缩后仍超长时命令以非零码退出并说明原因。

### M7 场戏引擎（`staged` 策略，实验性）

- [x] 从 `experiments/poc/lib/staging.mjs` 移植：`viewFor`（知情过滤）、`applyChanges`（状态更新）、场务排队、角色回合、尝试与判定、书记整理、`mixed` 策略（按大纲里每场的标记选择写法）。
- [x] **知情不变量测试**（纯函数，不调用模型），至少覆盖：
  1. 别人的心里话不出现在任何其他角色的上下文里；
  2. 场务给 A 的提示不出现在 B 的上下文里；
  3. 悄悄话的原文只出现在说话人和指定听者的上下文里，同屋其他人只拿到外观描述；
  4. 不同地点的人拿不到对方地点的台词和动作；
  5. 跨地点的后果：每个人只拿到自己所在地点的那段描述，`truth` 不给任何角色；
  6. 事实表里不在知情名单上的事实不出现；
  7. 角色移动后，离开之前在原地点发生的事仍然可见，离开之后的不可见；
  8. `offstage` 的角色什么都看不到；
  9. 场务在"某地点所见"里写给该地点的内容，对当时在该地点的人可见，即使其中引用了别处说的台词。
- [x] 运行时泄露审计：每次给角色拼上下文时，检查"他不该看到的原文片段"是否出现，结果写入 `audit.json`。场务写给该角色所在地点的"所见"算合法可见，不计入泄露〔经验 3〕。
- [x] 移动合法性：相邻才可移动；非法移动被拒绝并记入警告。
- [x] 同一步里既有 `move_to` 又有 `attempt` 的角色回合不合格：带着原因重新请求一次，仍不合格则只保留移动、丢弃尝试并记入警告〔经验 2〕。
- [x] 场务或角色某一步的输出在修复重试后仍不合法时，再请求一次；仍失败则保留已完成的场戏、以非零码退出并说明卡在哪一步，重跑从断点接上〔经验 11〕。
- [x] 书记的提示词增加一条：同一地点的连续动作合并书写，一场戏内切换地点不超过三次〔经验 8〕。
- [x] 场务的系统提示把完整设定放在最前、每回合变化的内容放在最后，以便走 API 时命中前缀缓存〔经验 7〕。

**过关**：不变量测试全部通过；`--mock` 下 `write --strategy staged` 跑通一集，`audit.json` 中泄露数为 0。

### M8 评测与实验

- [x] 新建 `eval/rubric.yaml`，写全每个维度的 1、3、5 三档描述（不设过线分数）。
- [x] 两两对比：每对正反各比一次；**只把正反一致的结论计为胜负，不一致的计为平局**，报告里同时列出原始胜场〔经验 4〕。
- [x] 盲评包：成稿匿名、乱序写入 `blind/`，答案单独存放；`soulreel eval blind` 读取人填的排序文件并对照答案。
- [x] `soulreel experiment`：复现 POC 的 A/B/C 对照，三条线共用同一轮打磨；`soulreel eval report` 输出与 POC 报告同口径的汇总。

**过关**：`--mock` 下 `experiment --premises 2 --auto` 跑通并生成报告。

### M9 归档、全流程与文档

- [x] `accept`：复制定稿到 `episodes/epXX/`，向 `canon/episode-log.yaml` 追加一条。
- [x] 全流程测试：`--mock` 下从 `premise` 到 `accept` 一次跑通，断言每个阶段的产物存在且通过校验，且第二次运行不再调用模型。
- [x] 更新 `README.md`（安装、配置、一集从头到尾的命令示例）和 `PLAN.md` 的状态行。
- [x] 在本文件末尾填写"完成报告"：逐里程碑写明状态（代码已实现 / 假模型验证通过 / 真实模型验证通过或未运行）。

**过关**：`npm run verify` 打印 `VERIFY OK`；`git status` 干净。

## 7. 真实模型的使用

- 本计划的全部过关标准都只依赖假模型。**构建过程中不要主动发起真实模型调用。**
- 唯一的例外：如果环境变量 `SOULREEL_LIVE=1` 已由用户设置，可以在 M9 之后用 `claude-cli` 适配器对一场戏做一次真实冒烟（预算上限 30 次请求），并把结果记入完成报告。未设置时，完成报告里写"真实模型验证：未运行"。

## 8. 遇到问题时

- 设计文档与实际需要冲突时，以"能通过过关标准的最简单实现"为准，并在下面的"偏差记录"里写一行：改了什么、为什么。不要为此停下来等人。
- 不要扩大范围：第 2 节列为"不在本次范围"的东西一律不做。
- 不要为了让测试通过而削弱不变量测试或删除断言。

### 偏差记录

每条写明：改了什么、为什么。均按"能通过过关标准的最简单实现"处理，没有因此停工。

1. **`script.json` 的台词元素多一个可选的 `name` 字段。** 稿子里的称呼对不上任何角色 id 时（例如客串角色的简称），保留原文称呼，避免解析时丢信息；契约里原本只有 `speaker`。
2. **称呼解析放宽。** 精确对不上时取"唯一一个互相包含"的称呼（排除"X 的…"这种说别人的情况）；"三人""众人"等群体台词不算未知角色。POC 的 12 份成稿里都出现了这类写法。
3. **场景标题的时间允许带半角空格**（如"傍晚 7 点"）。按全角空格分隔地点与时间，没有全角空格时才按第一个半角空格分。
4. **批评的维度从 `eval/rubric.yaml` 生成**，而不是写死在提示词里；评分表新增"可拍性"（producible）。评分表只取 POC 的六个维度时，批评与改写提示词与 POC 逐字一致（有测试）。
5. **"只压缩、不改事实"的改写提示词是新写的**（POC 没有这一步）。压缩后仍超限时，压缩稿留在 `compress.md` 并以非零码退出；人手改 `compress.md` 后重跑即可完成。
6. **`polish` 输出的 `script.md` 由 `script.json` 规范渲染**，不直接用改写稿原文，保证两者一致、可以往返。
7. **代码连续性检查的"出场的人必须在该场 `positions` 里"按"有这个键"判断**：`positions` 里也会写不在本场地点的人，按地点严格比对会误报。
8. **对照实验的目录放在 `experiments/runs/<运行>/`**（已加入 `.gitignore`），与 POC 的 `experiments/poc/runs/` 分开。盲评答案存在 `blind/` 之外的 `blind-key.yaml`；`blind/ranking.yaml` 是给人填的空表；结果写入 `blind-result.yaml`。
9. **预算按"每次命令进程"计**：每条命令新建一个预算守卫，不跨进程累计（续跑时已有产物不再调用模型，所以总量仍受控）。对照实验一次要跑"点子数 × 线数"集，所以请求数与 token 上限按这个倍数放大；每场回合上限和单次超时不变。
10. **默认集号**取第一个"不在已播记录里、集目录下也没有任何定稿文件"的 `epNN`。示范世界的 `ep01` 已有人写的参考 `premise.yaml`，所以默认是 `ep02`。
11. **`accept` 必须显式写明 `--episode` 和 `--run`**，不取默认值；集目录里已有任何一个定稿文件就拒绝、不覆盖；`direct` 写法没有大纲，只复制三个文件。已播记录的 `core_gag` 取大纲结尾的包袱（`premise` 里没有这个字段），`guests` 记客串的名字。
12. **大纲提示词沿用 POC 原文，不含 `strategy` 字段。** `mixed` 写法靠人在 `outline.yaml` 里给场次标 `strategy: staged`，没标的按 `writer` 写。
13. **`mixed` 写法里按 `writer` 写的场不产生演出事件**，因此不进入角色的记忆：角色扮演的场里，角色只记得自己在其他角色扮演场里亲历的事。
14. **道具的部分更新单独定义了 `PropChangeSchema`**（字段全可选、不填默认值）。契约写的是 `Partial<PropState>`，但直接用 zod 的 `.partial()` 会把没写的 `holder` 填成 `null`，判定只改道具状态时会把"谁拿着"冲掉。
15. **知情过滤比 POC 多一条：不在任何地点（`offstage`）的人拿不到任何"所见"**，即使场务给 `offstage` 写了一段；审计也把这种文本算作他不该看到的。
16. **场戏引擎重新请求时的调用标签**：修复重试后仍不合格的"再请求一次"加后缀 `#again`，"同一步既移动又尝试"的重出加后缀 `#split`，便于在 `calls.jsonl` 里区分。
17. **`experiment` 不加 `--auto` 时**：数字形式的 `--premises` 只出候选并停下，要求用点子文件指定或加 `--auto`；大纲生成后停下，人审完加 `--auto` 重跑继续（没有单独的 `--approve` 参数，自动跳过记入 `run.yaml`）。点子文件里写的点子记为人工选定。
18. **签收的读写放在 `store/accept.ts`**，`cli/` 只做装配，并补了一条测试守住"`cli/` 自身不直接碰文件系统"；`stages/accept.ts` 只负责生成已播记录的那一条（纯函数）。

### 完成报告

**日期**：2026-12-14　**分支**：`claude/stoic-kepler-14384a`（各里程碑分别提交；经用户确认后合并到 `main` 并推送到远端）

状态的四种说法见 `AGENTS.md` 第 6 节：设计待确认 / 代码已实现 / 假模型验证通过 / 真实模型验证通过。

| 里程碑 | 内容 | 状态 | 提交 |
| --- | --- | --- | --- |
| M0 | 脚手架、`verify` 脚本、`--help` | 代码已实现；假模型验证通过 | `265924b` |
| M1 | 全部 zod 契约、设定加载与引用检查、`validate`、模块边界测试 | 代码已实现；假模型验证通过 | `4ca10cc` |
| M2 | LlmClient、三个适配器、预算、调用日志、密钥零落盘 | 代码已实现；假模型验证通过（`openai-compatible` 用本机 127.0.0.1 上的假服务验证，`claude-cli` 用注入的假子进程验证） | `d0a7a02` |
| M3 | 运行目录、存在即跳过、`run.yaml`、单写锁、续跑 | 代码已实现；假模型验证通过 | `eada9fe` |
| M4 | 点子与大纲，提示词与 POC 逐字核对 | 代码已实现；假模型验证通过 | `866954b` |
| M5 | `writer` / `direct` 写法、成稿格式与往返 | 代码已实现；假模型验证通过 | `3ff7f29` |
| M6 | 打磨：连续性检查、批评、改写、压缩 | 代码已实现；假模型验证通过 | `aa606ab` |
| M7 | 场戏引擎（`staged` / `mixed`，实验性） | 代码已实现；假模型验证通过（9 条知情不变量、运行时审计泄露 0、与 POC 同输出对照一致） | `fb47fa8` |
| M8 | 评分表、两两评审、盲评包、`experiment` 与 `eval` | 代码已实现；假模型验证通过 | `64745d7` |
| M9 | `accept`、`run`、全流程测试、文档 | 代码已实现；假模型验证通过 | 本文件所在的 M9 提交 |

- **自动化测试**：21 个测试文件、153 项，全部只用离线假模型，测试进程里的网络请求只放行本机地址。`npm run verify` 通过。
- **真实模型验证：未运行。** 构建期间没有设置 `SOULREEL_LIVE=1`，没有发起任何真实模型调用。正式代码接真实模型的表现（JSON 合格率、耗时、成本、字数控制）尚未验证；POC 的真实模型数据见 `experiments/poc/REPORT.md`。
- **人工盲评：未进行。** 三种写法谁更好、打磨层是否真的有用，目前只有 POC 的模型评审作参考，不能当结论。
- **与 POC 的提示词一致性**：设定拼接、点子、大纲（起草、批评、修订）、`writer` 逐场、`direct`、批评与改写（六维度时）、角色与判定、场务用户提示、评审，均有测试逐字比对；有意的改动只有本计划要求的几处（场务系统提示的顺序、书记的跳切规则、压缩改写、评分表维度），都在测试里写明。
- **已知局限**：
  1. 假模型只验证流程、结构和知情隔离，不验证剧本写得好不好。
  2. 场务写给角色的提示和"各地点所见"出自知道全部真相的模型，代码只能按原文片段审计，语义层面的泄露查不到（见 `architecture.md` 3.3）。
  3. `staged` 在 POC 里每集约 127 次调用；正式代码的预算默认值（每次运行 200 次请求）够跑一集，但真实成本尚未在正式代码上测过。
- **下一步建议**（需要人决定）：设置好 `soulreel.config.yaml` 后，先用 `soulreel run --world lighthouse-bistro` 跑一集真实模型并读稿；再按 PLAN 的 P2 用 `soulreel experiment` 做足样本并完成人工盲评。

## 9. `/goal` 条件

把下面这段原样粘贴到 Claude Code（评估器只看对话内容，所以条件写成"对话里出现了什么输出"）：

```text
/goal 按 docs/build-plan.md 完成 SoulReel 的构建。完成的判据是以下三条同时在对话中出现：(1) 在仓库根目录运行 `npm run verify` 的完整输出，以一行 `VERIFY OK` 结尾且退出码为 0；(2) 运行 `grep -c '^- \[ \]' docs/build-plan.md` 的输出为 0，表示 M0 到 M9 的所有复选框都已勾掉；(3) 运行 `git status --short` 的输出为空，且 `git log --oneline` 显示每个里程碑至少一次提交。约束：遵守 AGENTS.md；测试全程不联网、不调用真实模型；不得删除或放宽 M7 的知情不变量测试；不推送、不开 PR；不做 build-plan 第 2 节列为范围外的内容。如果连续 3 次尝试都无法让某个里程碑过关，在 docs/build-plan.md 的偏差记录里写明卡点后停止。
```
