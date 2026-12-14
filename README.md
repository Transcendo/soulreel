# SoulReel

> **一条单元剧剧本生产线：先把世界和角色定死，再让 AI 一集一集写出好看的剧本，之后拿剧本去做视频。**

[![Status: v0.4 MVP, mock-verified](https://img.shields.io/badge/status-v0.4_MVP_(mock--verified)-d98a2b)](#当前状态)
[![License: MIT](https://img.shields.io/badge/code_license-MIT-1e3a5f)](LICENSE)
[![Pilot World: CC--BY--4.0](https://img.shields.io/badge/pilot_world-CC--BY--4.0-2b8cbe)](worlds/lighthouse-bistro/world.yaml)

---

## 当前状态

**设计 `v0.4`、小型验证（POC）和正式代码的第一版（P1 生产线 MVP）都已完成。**

| 项目 | 状态 |
| --- | --- |
| 命令行全部十个命令（见下文） | 代码已实现 |
| 自动化测试（离线假模型，不联网） | 假模型验证通过：`npm run verify` |
| 正式代码接真实模型 | **未运行**（POC 用真实模型跑通过，见 [`experiments/poc/REPORT.md`](experiments/poc/REPORT.md)） |
| 人工盲评 | **未进行**：哪种写法更好，目前只有 POC 的模型评审作参考 |

- `v0.3` 以"多机位切视角"为核心的方案已作废；`v0.4` 改为以"稳定产出高质量单元剧剧本"为核心。
- 构建过程、偏差记录和完成报告见 [`docs/build-plan.md`](docs/build-plan.md)。

## 安装

需要 Node.js 24 或更高版本（直接运行 TypeScript，没有构建步骤）。

```bash
npm install
npm run verify        # 类型检查 + 全部测试，最后一行应是 VERIFY OK
```

运行命令行的三种方式，任选其一：

```bash
npm run soulreel -- validate
node src/cli/main.ts validate
npm link && soulreel validate     # 装成全局命令
```

## 配置模型

```bash
cp soulreel.config.example.yaml soulreel.config.yaml
```

- 每个**连接**单独写明协议、地址和密钥所在的**环境变量名**。配置文件里绝不写密钥本身，`soulreel.config.yaml` 也不进 Git。
- 示例配置用本机的 `claude` 命令行（`claude-cli` 协议），不需要密钥。也可以接任何兼容 `/chat/completions` 的服务（`openai-compatible` 协议），密钥放在 `api_key_env` 指定的环境变量里。
- 每个**角色**（showrunner、writer、critic、judge、stage_manager、scribe、character）指定用哪个连接和模型。连接之间不会自动回退。
- `budget` 限制每次运行的请求数、token 数、单次超时、每场戏的回合数和打磨轮数，触顶即停并写明原因。
- 任何命令加 `--mock` 都改用离线假模型，不读配置里的连接，适合先熟悉流程。

## 一集从头到尾

下面以示范世界为例（默认 `--world lighthouse-bistro`）。不写 `--episode` 时自动取下一个空着的集号（示范世界是 `ep02`），不写 `--run` 时用 `r1`。每一步都会打印下一条该运行的命令。

```bash
soulreel validate                      # 校验设定
soulreel premise                       # 出 8 个候选点子，代码按分数排序并标出与已播雷同的；停下等你挑
soulreel premise --pick p03            # 选定一个（也可先手改 premises.yaml 里的文字）
soulreel outline                       # 展开成分场大纲并审一轮；停下等你审
soulreel outline --approve             # 审完（可以直接手改 outline.yaml）后批准
soulreel write                         # 写初稿；默认 writer 写法：按大纲逐场写
soulreel polish                        # 连续性检查 → 按评分表批评 → 定向改写 → 字数检查，产出 script.md 与 script.json
soulreel accept --episode ep02 --run r1   # 读完定稿后由人签收：复制到集目录，追加已播记录
```

也可以一条命令跑到定稿，再由人签收（`run` 永远停在签收之前）：

```bash
soulreel run            # 在每个人工确认点停下
soulreel run --auto     # 自动跳过确认点，并记在 run.yaml 里
```

全部过程产物在 `worlds/<世界>/episodes/<集>/runs/<运行>/`：`premises.yaml`、`premise.yaml`、`outline.yaml`、`scenes/`、`draft-*.md`、`critique-*.yaml`、`script.md`、`script.json`，以及 `run.yaml`（写法、各角色的"连接名/模型名"、预算、哪些确认点被自动跳过）和 `calls.jsonl`（每次模型调用）。已有的产物不会重做，中断后重跑同一条命令即可接着来。设定文件在运行期只读，只有 `accept` 会写集目录和已播记录。

### 其他写法（`write --strategy`）

| 写法 | 做法 | 状态 |
| --- | --- | --- |
| `writer` | 按大纲逐场写 | 默认 |
| `direct` | 不要大纲，设定 + 点子一次写完 | 可选 |
| `staged` | 角色各演各的：场务排戏、角色只知道自己该知道的事、场务按铁律判后果、书记整理成稿 | **实验性，默认关闭**；POC 实测成本约为 `writer` 的 4 倍，质量优势未被证明 |
| `mixed` | 大纲里标了 `strategy: staged` 的场用角色扮演，其余按 `writer` 写 | **实验性** |

`staged` 会另外写出每场的演出记录 `scenes/sNN.events.jsonl`、续跑断点 `staging.yaml` 和知情审计 `audit.json`。

### 对照实验与盲评

```bash
soulreel experiment --premises 2 --auto    # 同一批点子跑 A 直写 / B 编剧室 / C 角色扮演，共用同一轮打磨，再两两评审
soulreel eval report --run r1              # 重新汇总报告
soulreel eval blind --run r1               # 读你填好的 blind/ranking.yaml，对照答案出结果
```

产物在 `experiments/runs/<运行>/`（不进 Git）。模型评审每对正反各比一次，**只把正反一致的结论计为胜负**，原始胜场一并列出；它只作参考，结论以人工盲评为准。盲评包是 `blind/<点子>/剧本-N.md`，答案在 `blind/` 之外的 `blind-key.yaml`，读稿前不要打开。

## 思路

借鉴"世界模型"的设计思想来写故事：世界、角色、规则固定不变，每一集都从同一份设定出发。参考对象是约 11 分钟一集的动画单元剧——两三个主角、一个荒诞点子、结尾一切复位。

整体分四层：

1. **设定层**：世界、角色、节目配方，全部是只读文件。
2. **编剧室层**：批量出点子，人挑一个；展开成分场大纲，人审一遍。这层保证每集有戏核、有升级、有收尾。
3. **场戏层**：逐场写出台词。可以由一个写手直接写，也可以让每个角色的 Agent 各演各的——每个角色只知道自己该知道的事，误会由此产生。
4. **打磨层**：查穿帮、按评分表挑毛病、加包袱，最后人签收。

哪几层真的有用，由对照实验和人工盲评决定，而不是预先假设。

## 文档

- [`PLAN.md`](PLAN.md)：目标、需求、总体架构、技术选型与路线图
- [`docs/architecture.md`](docs/architecture.md)：各阶段细节、场戏引擎、评测、代码模块
- [`docs/data-contracts.md`](docs/data-contracts.md)：各类文件的格式
- [`docs/build-plan.md`](docs/build-plan.md)：给编码模型的分里程碑构建计划与 `/goal` 条件
- [`experiments/poc/REPORT.md`](experiments/poc/REPORT.md)：小型验证的做法、数据与结论
- [`AGENTS.md`](AGENTS.md)：工程协作约定与红线

## 示范世界：《雾港7号灯塔餐吧》

[`worlds/lighthouse-bistro/`](worlds/lighthouse-bistro/) 是原创的示范世界：一座破旧灯塔里的小餐吧，死要面子又抠门的前船长老胡、暴躁的完美主义主厨林胡椒、字面执行命令的改装狂学徒阿噗，以及把一切意外都当成宗师秘术的老食客老周。

设定文件已迁移到 `v0.4` 格式：`world.yaml`、`cast/*.md`、`playbook.yaml`、`canon/episode-log.yaml`。

## 协议

- 代码采用 [MIT License](LICENSE)。
- `worlds/lighthouse-bistro/` 下的原创示范世界采用 CC-BY-4.0。
