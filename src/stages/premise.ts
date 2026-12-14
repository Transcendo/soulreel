// 点子阶段：出题种子 → 生成 → 与已播记录去重 → 评分 → 由代码排序 → 选定（人挑或 --auto）。
import type { Bible } from '../bible/types.ts';
import {
  PremiseBatchOutputSchema,
  PremiseCandidatesSchema,
  PremiseRankingOutputSchema,
  PremiseSchema,
  SCHEMA_VERSION,
  type Premise,
  type PremiseCandidate,
  type PremiseRankingOutput,
} from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { criticSystem, showrunnerSystem } from '../prompts/common.ts';
import { premiseGeneratePrompt, premiseRankPrompt, type Seed } from '../prompts/premise.ts';
import { cachedYaml } from '../store/cached.ts';
import type { RunStore } from '../store/types.ts';
import { DUPLICATE_THRESHOLD, similarity } from './similarity.ts';

export const PREMISES_FILE = 'premises.yaml';
export const PREMISE_FILE = 'premise.yaml';

/** 出题种子：主角缺陷 × 喜剧引擎的确定性组合（从 POC 原样移植）。 */
export function makeSeeds(bible: Bible, n: number): Seed[] {
  const core = bible.castIds.filter((id) => bible.cast[id]!.tier === 'core');
  const engines = bible.playbook.engines.map((e) => e.id);
  const seeds: Seed[] = [];
  for (let i = 0; i < n; i++) {
    const a = engines[i % engines.length]!;
    const b = engines[(i * 2 + 3) % engines.length]!;
    seeds.push({ flaw_of: core[i % core.length]!, engine_ids: a === b ? [a] : [a, b] });
  }
  return seeds;
}

type PremiseOut = Omit<Premise, 'schema_version'>;

/** 由代码按四项分数之和排序；与已播记录戏核相近的标记出来并排到最后〔经验 6〕。 */
export function rankCandidates(premises: PremiseOut[], ranking: PremiseRankingOutput, bible: Bible): PremiseCandidate[] {
  const aired = bible.log.episodes.map((e) => ({ id: e.id, text: [e.logline, e.core_gag].filter(Boolean).join('；') }));
  const rows = premises.map((p, index) => {
    const r = ranking.ranking.find((x) => x.id === p.id);
    if (!r) throw new Error(`编审没有给点子 ${p.id} 打分`);
    const scores = { fresh: r.fresh, world_fit: r.world_fit, escalation: r.escalation, funny: r.funny };
    const dup = aired.find((e) => similarity(p.logline, e.text) >= DUPLICATE_THRESHOLD || similarity(p.logline, e.text.split('；')[0]!) >= DUPLICATE_THRESHOLD);
    const cand: PremiseCandidate = {
      ...p,
      score: scores.fresh + scores.world_fit + scores.escalation + scores.funny,
      scores,
      critic_note: r.note,
      ...(dup ? { duplicate_of: dup.id } : {}),
    };
    return { cand, index };
  });
  rows.sort((a, b) => Number(!!a.cand.duplicate_of) - Number(!!b.cand.duplicate_of) || b.cand.score - a.cand.score || a.index - b.index);
  return rows.map((r) => r.cand);
}

export interface PremiseStageInput {
  llm: LlmClient;
  store: RunStore;
  bible: Bible;
  n: number;
}

/** 生成并排好序的候选点子（premises.yaml）。已存在则直接读出。 */
export async function generatePremises({ llm, store, bible, n }: PremiseStageInput): Promise<PremiseCandidate[]> {
  return cachedYaml(store, PREMISES_FILE, PremiseCandidatesSchema, async () => {
    const seeds = makeSeeds(bible, n);
    const engineIds = new Set(bible.playbook.engines.map((e) => e.id));
    const premises = await llm.generate({
      role: 'showrunner',
      tag: 'premise/generate',
      system: showrunnerSystem(bible),
      prompt: premiseGeneratePrompt(n, seeds, bible.usedLoglines),
      schema: PremiseBatchOutputSchema,
      hint: { kind: 'premises', seeds, names: Object.fromEntries(bible.castIds.map((id) => [id, bible.cast[id]!.name])) },
      check: (v) => {
        if (v.length < Math.min(n, 3)) throw new Error(`需要至少 ${Math.min(n, 3)} 个点子，只收到 ${v.length} 个`);
        const ids = v.map((p) => p.id);
        if (new Set(ids).size !== ids.length) throw new Error('点子 id 有重复');
        for (const p of v) {
          if (!bible.cast[p.seed.flaw_of]) throw new Error(`${p.id} 的 seed.flaw_of "${p.seed.flaw_of}" 不是设定里的角色 id`);
          for (const e of p.seed.engine_ids) if (!engineIds.has(e)) throw new Error(`${p.id} 的喜剧引擎 "${e}" 不在节目配方里`);
        }
      },
    });
    const ranking = await llm.generate({
      role: 'critic',
      tag: 'premise/rank',
      system: criticSystem(bible),
      prompt: premiseRankPrompt(premises),
      schema: PremiseRankingOutputSchema,
      hint: { kind: 'premise-rank', ids: premises.map((p) => p.id) },
      check: (v) => {
        const missing = premises.filter((p) => !v.ranking.some((r) => r.id === p.id)).map((p) => p.id);
        if (missing.length) throw new Error(`ranking 缺少这些点子的打分：${missing.join('、')}`);
      },
    });
    return rankCandidates(premises, ranking, bible);
  });
}

export interface Selection {
  premise: Premise;
  mode: 'human' | 'auto';
  warning?: string;
}

/** 选定一个点子：--pick 指定 id，或 --auto 取代码排序的第一名（跳过与已播雷同的）。 */
export function selectPremise(candidates: PremiseCandidate[], opts: { pick?: string; auto?: boolean }): Selection | undefined {
  let chosen: PremiseCandidate | undefined;
  let mode: 'human' | 'auto';
  if (opts.pick) {
    chosen = candidates.find((c) => c.id === opts.pick);
    if (!chosen) throw new Error(`没有 id 为 "${opts.pick}" 的候选点子；可选：${candidates.map((c) => c.id).join('、')}`);
    mode = 'human';
  } else if (opts.auto) {
    chosen = candidates.find((c) => !c.duplicate_of);
    if (!chosen) throw new Error('所有候选点子都与已播记录雷同，请用 --pick 人工指定或重新出题');
    mode = 'auto';
  } else {
    return undefined;
  }
  const premise = candidateToPremise(chosen);
  return { premise, mode, ...(chosen.duplicate_of ? { warning: `注意：${chosen.id} 与已播的 ${chosen.duplicate_of} 戏核相近` } : {}) };
}

/** 候选点子去掉评分与雷同标记，成为可落盘的 premise。 */
export function candidateToPremise(c: PremiseCandidate): Premise {
  const { score: _s, scores: _sc, critic_note: _n, duplicate_of: _d, ...rest } = c;
  return PremiseSchema.parse({ schema_version: SCHEMA_VERSION, ...rest });
}

/** 去掉版本号，给提示词用。 */
export function premiseForPrompt(p: Premise): PremiseOut {
  const { schema_version: _v, ...rest } = p;
  return rest;
}
