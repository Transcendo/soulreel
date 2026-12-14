// 场戏阶段（writer、direct 写法）的提示词。从 POC 原样移植。
import type { Bible } from '../bible/types.ts';
import type { Outline, OutlineScene, Premise } from '../contracts/index.ts';
import { formatSpec, sceneHeader } from './common.ts';

/** direct：设定 + 点子，一次写完整集。 */
export function directPrompt(bible: Bible, premise: Omit<Premise, 'schema_version'>): string {
  return `根据下面的点子，写出完整的一集剧本。\n\n【点子】\n${JSON.stringify(premise, null, 1)}\n\n${formatSpec(bible)}\n\n只输出剧本正文，不要任何说明。`;
}

/** writer：按大纲逐场写；每场带上本场字数预算〔经验 1〕。 */
export function scenePrompt(bible: Bible, outline: Outline, written: string[], scene: OutlineScene, idx: number, budget: [number, number]): string {
  const [lo, hi] = budget;
  return `【全集大纲】\n${JSON.stringify(outlineForPrompt(outline), null, 1)}\n\n【已经写好的前几场】\n${written.join('\n\n') || '（这是第一场）'}\n\n现在只写第 ${idx + 1} 场（${scene.id}）。以这一行开头：\n${sceneHeader(bible, scene, idx)}\n\n${formatSpec(bible)}\n- 这一场 ${lo}～${hi} 字。\n\n只输出这一场的剧本正文。`;
}

/** 提示词里的大纲沿用 POC 的样子：不含版本号、集号与点子 id 这些簿记字段。 */
export function outlineForPrompt(o: Outline): Omit<Outline, 'schema_version' | 'episode_id' | 'premise_id'> {
  const { schema_version: _v, episode_id: _e, premise_id: _p, ...rest } = o;
  return rest;
}

/** 本场字数预算：全集目标字数 ÷ 场数（从 POC 原样移植）。 */
export function perSceneBudget(bible: Bible, sceneTotal: number): [number, number] {
  const [lo, hi] = bible.playbook.format.script_chars;
  return [Math.round(lo / sceneTotal / 10) * 10, Math.round(hi / sceneTotal / 10) * 10];
}
