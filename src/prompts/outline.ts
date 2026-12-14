// 大纲阶段的提示词。从 POC 原样移植。
import type { Bible } from '../bible/types.ts';
import type { OutlineCritique, OutlineOutput, Premise } from '../contracts/index.ts';
import { sceneCount } from './common.ts';

export const OUTLINE_SCHEMA = `{
 "title": "本集标题",
 "guests": [{"id":"","name":"","persona":"","secret":""}],
 "initial_state": {
   "time": "",
   "positions": {"角色id": "地点id"},
   "props": {"道具id": {"name":"","at":"地点id","holder":"角色id或null","state":""}},
   "facts": [{"id":"f_xxx","text":"一条事实","known_by":["知道这件事的角色id"]}]
 },
 "scenes": [{
   "id": "s01",
   "structure_id": "setup|escalate|collide|payoff|reset",
   "location": "这场戏的主要地点id",
   "time": "",
   "positions": {"本场开场时每个涉及角色的id": "地点id；尚未登场的客串填 offstage"},
   "purpose": "这场戏要完成什么",
   "change": "这场戏结束时什么变了",
   "goals": {"角色id": "他这场想要什么（只给他本人看）"},
   "info_gap": ["谁不知道什么 / 谁误会了什么"],
   "must_happen": ["必须发生的事"],
   "must_not": ["不许发生的事"],
   "gags": ["用到的固定梗id"]
 }],
 "ending": {"payoff": "最后的包袱", "reset": "怎么复位"}
}`;

export function outlineAsk(bible: Bible, premise: Omit<Premise, 'schema_version'>): string {
  const [lo, hi] = sceneCount(bible);
  return `把下面的点子展开成 ${lo}～${hi} 场戏的分场大纲。

【点子】
${JSON.stringify(premise, null, 1)}

要求：
- 按节目配方的骨架走：setup → 至少两次 escalate → collide → payoff → reset。
- 每场戏必须写清楚“结束时什么变了”，没有变化的场戏不要。
- 信息差是这部剧的发动机：每场都要写明谁不知道什么、谁误会了什么，并让误会一场比一场大。
- 前面埋下的东西（道具、谎话、固定梗）后面要用上。
- 一场戏可以同时涉及两个地点（比如有人在后厨动手脚、大厅的人只看到结果），用 positions 写清每个人在哪。
- 所有 id 必须使用设定里的角色 id 和地点 id。

只输出 JSON，格式：
${OUTLINE_SCHEMA}`;
}

export function outlineCritiquePrompt(draft: OutlineOutput): string {
  return `审这份分场大纲的结构。重点看：冲突是否逐场升级、有没有原地踏步的场、信息差有没有越滚越大、前面埋的后面是否用上、结尾是否荒诞且复位、有没有违反禁区。

${JSON.stringify(draft, null, 1)}

只输出 JSON：{"verdict":"pass 或 revise","issues":[{"scene_id":"","issue":"","suggest":""}]}`;
}

export function outlineRevisePrompt(ask: string, draft: OutlineOutput, issues: OutlineCritique['issues']): string {
  return `${ask}\n\n【你的上一版大纲】\n${JSON.stringify(draft, null, 1)}\n\n【编审意见，逐条解决】\n${JSON.stringify(issues, null, 1)}\n\n输出修改后的完整大纲 JSON。`;
}
