# SoulReel

> **一条单元剧剧本生产线：先把世界和角色定死，再让 AI 一集一集写出好看的剧本，之后拿剧本去做视频。**

[![Status: Design Draft v0.4](https://img.shields.io/badge/status-design_draft_v0.4-d98a2b)](#当前状态)
[![License: MIT](https://img.shields.io/badge/code_license-MIT-1e3a5f)](LICENSE)
[![Pilot World: CC--BY--4.0](https://img.shields.io/badge/pilot_world-CC--BY--4.0-2b8cbe)](worlds/lighthouse-bistro/world.yaml)

---

## 当前状态

**架构设计 `v0.4` 与小型验证（POC）已完成，正式代码尚未开始。**

- `v0.3` 以"多机位切视角"为核心的方案已作废；`v0.4` 改为以"稳定产出高质量单元剧剧本"为核心。
- POC 用真实模型跑通了全流程，代码与结果在 [`experiments/poc/`](experiments/poc/)，结论见 [`experiments/poc/REPORT.md`](experiments/poc/REPORT.md)。
- 正式代码按 [`docs/build-plan.md`](docs/build-plan.md) 构建。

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
