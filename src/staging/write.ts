// staged / mixed 写法：逐场演出并由书记整理，产出 draft-1.md。
//   staged：每场都由角色扮演演出；
//   mixed：大纲里标了 strategy: staged 的场用角色扮演，其余（含未标记的）按 writer 写。
// 续跑以"场"为单位：每演完一场就落盘 scenes/sNN.events.jsonl、scenes/sNN.md、staging.yaml、audit.json；
// 中途失败时已完成的场戏保留，重跑从下一场接上，正演到一半的那场重演。
import type { Bible } from '../bible/types.ts';
import { StageEventSchema, StagingProgressSchema, type AuditFile, type Outline, type SceneAudit, type StageEvent, type StagingProgress } from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { perSceneBudget } from '../prompts/write.ts';
import { sceneHeader } from '../prompts/common.ts';
import { cachedText } from '../store/cached.ts';
import type { RunStore } from '../store/types.ts';
import { DRAFT_FILE, assembleDraft, normalizeScene, sceneFile, writeOneScene } from '../stages/write.ts';
import { runStagedScene } from './scene.ts';

export const STAGING_FILE = 'staging.yaml';
export const AUDIT_FILE = 'audit.json';
export const eventsFile = (sceneId: string) => `scenes/${sceneId}.events.jsonl`;

export interface StagedWriteInput {
  llm: LlmClient;
  store: RunStore;
  bible: Bible;
  outline: Outline;
  mode: 'staged' | 'mixed';
  maxTurns: number;
  tag?: string;
}

export interface StagedWriteResult {
  draft: string;
  audit: AuditFile;
}

export function auditFile(audits: SceneAudit[]): AuditFile {
  const sum = (f: (a: SceneAudit) => number) => audits.reduce((n, a) => n + f(a), 0);
  return {
    scenes: audits,
    totals: { turns: sum((a) => a.turns), checks: sum((a) => a.checks), leaks: sum((a) => a.leaks.length), warnings: sum((a) => a.warnings.length) },
  };
}

/** 这一场用哪种写法。 */
export const sceneMode = (mode: 'staged' | 'mixed', strategy: 'writer' | 'staged' | undefined) =>
  mode === 'staged' ? 'staged' : strategy === 'staged' ? 'staged' : 'writer';

export async function writeStaged(input: StagedWriteInput): Promise<StagedWriteResult> {
  const { llm, store, bible, outline, mode, maxTurns, tag = 'write' } = input;
  const budget = perSceneBudget(bible, outline.scenes.length);
  const saved = store.readYaml(STAGING_FILE, StagingProgressSchema);
  const progress: StagingProgress = saved ?? {
    completed: [],
    state: { positions: { ...outline.initial_state.positions }, props: structuredClone(outline.initial_state.props), facts: structuredClone(outline.initial_state.facts) },
    audits: [],
  };
  // 角色的记忆只来自已演完的场戏的事件；mixed 里按 writer 写的场没有事件。
  const episodeEvents: StageEvent[] = progress.completed.flatMap((id) => store.readJsonl(eventsFile(id), StageEventSchema));

  const draft = await cachedText(store, DRAFT_FILE, async () => {
    const scenes: string[] = [];
    for (let i = 0; i < outline.scenes.length; i++) {
      const scene = outline.scenes[i]!;
      if (sceneMode(mode, scene.strategy) === 'writer') {
        scenes.push(await writeOneScene({ llm, store, bible, outline, idx: i, written: [...scenes], tag }));
        continue;
      }
      if (progress.completed.includes(scene.id)) {
        const text = store.readText(sceneFile(scene.id));
        if (text === undefined) throw new Error(`${store.describe(STAGING_FILE)} 记录 ${scene.id} 已演完，但找不到 ${store.describe(sceneFile(scene.id))}`);
        scenes.push(text.trim());
        continue;
      }
      const r = await runStagedScene({ llm, bible, outline, scene, idx: i, state: progress.state, episodeEvents, written: [...scenes], budget, maxTurns, tag });
      const text = normalizeScene(r.script, sceneHeader(bible, scene, i));
      store.writeText(eventsFile(scene.id), r.events.map((e) => JSON.stringify(e)).join('\n') + (r.events.length ? '\n' : ''));
      store.writeText(sceneFile(scene.id), text + '\n');
      episodeEvents.push(...r.events);
      progress.state = r.state;
      progress.audits = [...progress.audits.filter((a) => a.scene_id !== scene.id), r.audit];
      progress.completed.push(scene.id);
      store.writeYaml(STAGING_FILE, progress);
      store.writeJson(AUDIT_FILE, auditFile(progress.audits));
      scenes.push(text);
    }
    return assembleDraft(outline.title, scenes);
  });
  const audit = auditFile(progress.audits);
  if (!store.exists(AUDIT_FILE)) store.writeJson(AUDIT_FILE, audit);
  return { draft, audit };
}
