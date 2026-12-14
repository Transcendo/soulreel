// 点子阶段的提示词。从 POC 原样移植。
import type { Premise } from '../contracts/index.ts';

export interface Seed {
  flaw_of: string;
  engine_ids: string[];
}

export function premiseGeneratePrompt(n: number, seeds: Seed[], used: string[]): string {
  return `为本剧构思 ${n} 个互不相同的单集点子。每个点子对应下面一个出题种子（主要由谁的缺陷惹祸 × 用到的喜剧引擎）：
${seeds.map((s, i) => `${i + 1}. flaw_of=${s.flaw_of}，engines=${s.engine_ids.join('+')}`).join('\n')}

要求：
- 每个点子都必须是只可能发生在这个世界、这几个角色身上的事，一句话就让人想看。
- 触发事件要小而具体（一件坏掉的东西、一句随口的话、一个走进来的人），不要宏大。
- 冲突至少升级两次，结尾荒诞，并且复位。
- 最多 1 个单集客串角色；地点只能用设定里已有的。
- 不许与下面这些已经用过的点子雷同：
${used.map((u) => `  · ${u}`).join('\n') || '  （暂无）'}

只输出 JSON 数组，每项格式：
{"id":"p01","seed":{"flaw_of":"","engine_ids":[]},"logline":"一句话点子","trigger":"今天出了什么小事","wants":{"角色id":"他这集想要什么"},"escalation":"冲突怎么一步步升级","ending":"怎么荒诞收场并复位","guests":[{"id":"","name":"","persona":"","secret":""}]}`;
}

export function premiseRankPrompt(premises: Array<Omit<Premise, 'schema_version'>>): string {
  return `下面是 ${premises.length} 个候选点子。逐个打分（1～5）并排序。

打分维度：fresh（新鲜、有意外）、world_fit（只可能发生在这个世界和这几个人身上）、escalation（有没有清楚的两次以上升级空间）、funny（画面想象出来好不好笑）。

${JSON.stringify(premises, null, 1)}

只输出 JSON：{"ranking":[{"id":"","fresh":0,"world_fit":0,"escalation":0,"funny":0,"note":"一句话理由"}],"best_id":""}
ranking 按从好到差排列。`;
}
