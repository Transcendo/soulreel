// 大纲阶段：生成 → 结构校验 → 批评 → 最多一次修订〔经验 9〕。人批准（--approve）由命令行记录。
import type { Bible } from '../bible/types.ts';
import {
  OFFSTAGE,
  OutlineCritiqueSchema,
  OutlineOutputSchema,
  OutlineSchema,
  SCHEMA_VERSION,
  type Outline,
  type OutlineCritique,
  type OutlineOutput,
  type Premise,
} from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { criticSystem, sceneCount, showrunnerSystem } from '../prompts/common.ts';
import { outlineAsk, outlineCritiquePrompt, outlineRevisePrompt } from '../prompts/outline.ts';
import type { RunStore } from '../store/types.ts';
import { premiseForPrompt } from './premise.ts';

export const OUTLINE_FILE = 'outline.yaml';
export const OUTLINE_DRAFT_FILE = 'outline-draft.yaml';
export const OUTLINE_CRITIQUE_FILE = 'outline-critique.yaml';

/** 结构校验：场数范围、各种 id 合法、每场有 change。不合格时抛出写明原因的错误（会触发修复重试）。 */
export function checkOutline(bible: Bible, o: OutlineOutput): void {
  const [lo, hi] = sceneCount(bible);
  if (o.scenes.length < lo || o.scenes.length > hi) throw new Error(`场数必须在 ${lo}～${hi} 之间，现在是 ${o.scenes.length}`);
  const sceneIds = o.scenes.map((s) => s.id);
  if (new Set(sceneIds).size !== sceneIds.length) throw new Error('场次 id 有重复');
  const who = new Set([...bible.castIds, ...o.guests.map((g) => g.id)]);
  const structure = new Set(bible.playbook.structure.map((s) => s.id));
  const locOk = (l: string) => l === OFFSTAGE || !!bible.locations[l];
  for (const [id, loc] of Object.entries(o.initial_state.positions)) {
    if (!who.has(id)) throw new Error(`initial_state.positions 里出现未知角色 id "${id}"`);
    if (!locOk(loc)) throw new Error(`initial_state.positions 里出现未知地点 "${loc}"`);
  }
  for (const s of o.scenes) {
    if (!bible.locations[s.location]) throw new Error(`${s.id} 的 location "${s.location}" 不是设定里的地点 id`);
    if (!structure.has(s.structure_id)) throw new Error(`${s.id} 的 structure_id "${s.structure_id}" 不在节目配方的骨架里`);
    if (!s.change.trim()) throw new Error(`${s.id} 没有写结束时什么变了（change）`);
    for (const [id, loc] of Object.entries(s.positions)) {
      if (!who.has(id)) throw new Error(`${s.id} 的 positions 里出现未知角色 id "${id}"`);
      if (!locOk(loc)) throw new Error(`${s.id} 的 positions 里出现未知地点 "${loc}"`);
    }
    for (const id of Object.keys(s.goals)) if (!who.has(id)) throw new Error(`${s.id} 的 goals 里出现未知角色 id "${id}"`);
  }
}

export interface OutlineStageInput {
  llm: LlmClient;
  store: RunStore;
  bible: Bible;
  premise: Premise;
  episodeId: string;
  /** 标签前缀，对照实验里用 "p1/outline"。 */
  tag?: string;
}

export interface OutlineResult {
  outline: Outline;
  critique: OutlineCritique;
  revised: boolean;
}

export async function outlineStage({ llm, store, bible, premise, episodeId, tag = 'outline' }: OutlineStageInput): Promise<OutlineResult> {
  const ask = outlineAsk(bible, premiseForPrompt(premise));
  const schema = OutlineOutputSchema.transform((o) => ({ ...o, guests: o.guests.length ? o.guests : premise.guests }));
  const hint = (revision: boolean) => ({
    kind: 'outline' as const,
    title: premise.logline.slice(0, 16),
    flawOf: premise.seed.flaw_of,
    guests: premise.guests,
    castIds: bible.castIds,
    locationIds: Object.keys(bible.locations),
    sceneCount: sceneCount(bible)[0],
    structureIds: bible.playbook.structure.map((s) => s.id),
    gagIds: bible.playbook.running_gags.map((g) => g.id),
    revision,
  });

  const done = store.readYaml(OUTLINE_FILE, OutlineSchema);
  if (done) {
    const critique = store.readYaml(OUTLINE_CRITIQUE_FILE, OutlineCritiqueSchema) ?? { verdict: 'pass' as const, issues: [] };
    return { outline: done, critique, revised: store.exists(OUTLINE_DRAFT_FILE) && critique.verdict === 'revise' && critique.issues.length > 0 };
  }
  const draft =
    store.readYaml(OUTLINE_DRAFT_FILE, OutlineOutputSchema) ??
    (await llm.generate({ role: 'showrunner', tag: `${tag}/draft`, system: showrunnerSystem(bible), prompt: ask, schema, check: (v) => checkOutline(bible, v), hint: hint(false) }));
  if (!store.exists(OUTLINE_DRAFT_FILE)) store.writeYaml(OUTLINE_DRAFT_FILE, draft);

  const critique =
    store.readYaml(OUTLINE_CRITIQUE_FILE, OutlineCritiqueSchema) ??
    (await llm.generate({
      role: 'critic',
      tag: `${tag}/critique`,
      system: criticSystem(bible),
      prompt: outlineCritiquePrompt(draft),
      schema: OutlineCritiqueSchema,
      hint: { kind: 'outline-critique', sceneIds: draft.scenes.map((s) => s.id) },
    }));
  if (!store.exists(OUTLINE_CRITIQUE_FILE)) store.writeYaml(OUTLINE_CRITIQUE_FILE, critique);

  const needsRevision = critique.verdict === 'revise' && critique.issues.length > 0;

  // 修订以一次为限：不论修订后编审是否满意，都交给人审〔经验 9〕。
  const final = needsRevision
    ? await llm.generate({
        role: 'showrunner',
        tag: `${tag}/revise`,
        system: showrunnerSystem(bible),
        prompt: outlineRevisePrompt(ask, draft, critique.issues),
        schema,
        check: (v) => checkOutline(bible, v),
        hint: hint(true),
      })
    : draft;
  const outline = OutlineSchema.parse({ schema_version: SCHEMA_VERSION, episode_id: episodeId, premise_id: premise.id, ...final });
  store.writeYaml(OUTLINE_FILE, outline);
  return { outline, critique, revised: needsRevision };
}
