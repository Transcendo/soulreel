// 打磨阶段的提示词。批评与改写从 POC 原样移植，只有两处按构建计划修改：
//   1. 批评的维度改为从 eval/rubric.yaml 生成（M6：按评分表批评）；POC 原有的六个维度沿用原话。
//   2. 新增"只压缩、不改事实"的压缩提示词（经验 1）。
import type { Bible } from '../bible/types.ts';
import type { Rubric } from '../contracts/index.ts';
import { formatSpec } from './common.ts';

/** POC 批评提示词里六个维度的原话。 */
const POC_DIM_TEXT: Record<string, string> = {
  premise: '点子用得好不好',
  character: '角色像不像',
  escalation: '冲突升级',
  funny: '好不好笑',
  ending: '结尾与复位',
  continuity: '有没有穿帮，包括角色说出了他不该知道的事',
};

export function critiquePrompt(rubric: Rubric, logline: string, draft: string): string {
  const dims = rubric.dimensions.map((d) => `${d.id}（${POC_DIM_TEXT[d.id] ?? d.name}）`).join('、');
  const scores = `{${rubric.dimensions.map((d) => `"${d.id}":0`).join(',')}}`;
  return `审这一集剧本。逐维度打分（1～5），并指出最该改的地方。

维度：${dims}。

【点子】${logline}

【剧本】\n${draft}

只输出 JSON：{"scores":${scores},"continuity_errors":[{"scene":"第几场","issue":""}],"notes":[{"scene":"第几场","issue":"","suggest":""}]}
notes 最多 8 条，按重要程度排列，要具体到哪一场哪几句。`;
}

export interface RewriteFeedback {
  continuity_errors: Array<{ scene: string; issue: string }>;
  notes: Array<{ scene: string; issue: string; suggest: string }>;
}

export function rewritePrompt(bible: Bible, draft: string, feedback: RewriteFeedback): string {
  return `下面是一集剧本的初稿和编审意见。请改出定稿。

改法：
- 逐条解决编审意见和穿帮问题，只改被点名的地方及其前后衔接。
- 顺手做一遍加包袱和删废话：解释性的台词换成动作，前面出现过的梗在后面接回来。
- 不改变场次结构和已经发生的事实。

【初稿】\n${draft}

【编审意见】\n${JSON.stringify({ continuity_errors: feedback.continuity_errors, notes: feedback.notes }, null, 1)}

${formatSpec(bible)}

只输出完整的定稿剧本正文，不要任何说明。`;
}

/** 超出字数上限时追加的一次压缩：只删减合并，不改事实（经验 1）。 */
export function compressPrompt(bible: Bible, draft: string, chars: number, target: number): string {
  return `下面这一集剧本超出了字数上限：现在 ${chars} 字，要压缩到 ${target} 字以内（不计空白）。

压缩方法：
- 只删减与合并：删掉重复的回合、解释性的台词和多余的动作描写，把啰嗦的句子改短。
- 不改变任何已经发生的事实、场次结构、人物出场和结尾，不添加任何新内容。
- 好台词和固定梗尽量保留。

【剧本】\n${draft}

${formatSpec(bible)}

只输出压缩后的完整剧本正文，不要任何说明。`;
}
