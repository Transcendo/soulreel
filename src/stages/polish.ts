// 打磨阶段：代码连续性检查 → 按评分表批评 → 定向改写（轮数由 max_polish_rounds 决定，默认 1）
// → 字数检查，超限追加一次只压缩不改事实的改写 → 产出 script.md 与 script.json。
// 分数只留档，不作为停止条件（经验 5）；每轮的草稿与批评都留档。
import type { Bible } from '../bible/types.ts';
import { CritiqueOutputSchema, CritiqueSchema, ScriptSchema, type Critique, type Outline, type Premise, type Rubric, type Script, type Strategy } from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { criticSystem, scriptChars, writerSystem } from '../prompts/common.ts';
import { compressPrompt, critiquePrompt, rewritePrompt } from '../prompts/polish.ts';
import { cachedText } from '../store/cached.ts';
import type { RunStore } from '../store/types.ts';
import { continuityCheck } from './continuity.ts';
import { checkLength, nameBook, parseScriptMd, renderScriptMd, toScriptJson, type LengthCheck } from './script-format.ts';

export const SCRIPT_MD = 'script.md';
export const SCRIPT_JSON = 'script.json';
export const COMPRESS_FILE = 'compress.md';
export const draftFile = (n: number) => `draft-${n}.md`;
export const critiqueFile = (n: number) => `critique-${n}.yaml`;

/** 定稿超出字数上限且压缩后仍超限。 */
export class LengthError extends Error {}

export interface PolishInput {
  llm: LlmClient;
  store: RunStore;
  bible: Bible;
  rubric: Rubric;
  premise: Premise;
  outline?: Outline;
  strategy: Strategy;
  maxRounds: number;
  tolerance: number;
  meta: { worldId: string; episodeId: string; runId: string };
  tag?: string;
}

export interface PolishResult {
  script: Script;
  markdown: string;
  critiques: Critique[];
  compressed: boolean;
  length: LengthCheck;
}

export async function polishStage(input: PolishInput): Promise<PolishResult> {
  const { llm, store, bible, rubric, premise, outline, maxRounds, tolerance, tag = 'polish' } = input;
  const guests = outline?.guests ?? premise.guests;
  const names = nameBook(bible, guests);
  const first = store.readText(draftFile(1));
  if (first === undefined) throw new Error(`找不到初稿 ${store.describe(draftFile(1))}，请先运行 write`);

  const critiques: Critique[] = [];
  const readCritiques = () => {
    for (let k = 1; k <= maxRounds; k++) {
      const c = store.readYaml(critiqueFile(k), CritiqueSchema);
      if (c) critiques.push(c);
    }
  };
  const existing = store.readJson(SCRIPT_JSON, ScriptSchema);
  const existingMd = store.readText(SCRIPT_MD);
  if (existing && existingMd !== undefined) {
    readCritiques();
    return { script: existing, markdown: existingMd, critiques, compressed: store.exists(COMPRESS_FILE), length: checkLength(existingMd, bible, tolerance) };
  }

  let draft = first;
  for (let k = 1; k <= maxRounds; k++) {
    const current = draft;
    const codeErrors = continuityCheck(parseScriptMd(current, names), names, bible, guests, outline);
    let critique = store.readYaml(critiqueFile(k), CritiqueSchema);
    let feedback: { continuity_errors: Array<{ scene: string; issue: string }>; notes: Array<{ scene: string; issue: string; suggest: string }> };
    if (!critique) {
      const raw = await llm.generate({
        role: 'critic',
        tag: `${tag}/critique-${k}`,
        system: criticSystem(bible),
        prompt: critiquePrompt(rubric, premise.logline, current),
        schema: CritiqueOutputSchema,
        hint: { kind: 'critique', dims: rubric.dimensions.map((d) => d.id) },
      });
      critique = CritiqueSchema.parse({
        round: k,
        scores: raw.scores,
        continuity_errors: [
          ...codeErrors.map((e) => ({ ...e, source: 'code' })),
          ...raw.continuity_errors.map((e) => ({ scene_id: e.scene, issue: e.issue, source: 'critic' })),
        ],
        notes: raw.notes.map((n) => ({ scene_id: n.scene, issue: n.issue, suggest: n.suggest })),
        verdict: raw.notes.length || raw.continuity_errors.length || codeErrors.length ? 'revise' : 'pass',
      });
      store.writeYaml(critiqueFile(k), critique);
    }
    critiques.push(critique);
    feedback = {
      continuity_errors: critique.continuity_errors.map((e) => ({ scene: e.scene_id, issue: e.issue })),
      notes: critique.notes.map((n) => ({ scene: n.scene_id, issue: n.issue, suggest: n.suggest })),
    };
    draft = await cachedText(store, draftFile(k + 1), async () =>
      (
        await llm.text({
          role: 'writer',
          tag: `${tag}/rewrite-${k}`,
          system: writerSystem(bible),
          prompt: rewritePrompt(bible, current, feedback),
          hint: { kind: 'rewrite', draft: current },
        })
      ).trim() + '\n',
    );
  }

  let final = draft;
  let length = checkLength(final, bible, tolerance);
  let compressed = false;
  if (!length.ok) {
    // 超限：追加一次"只压缩、不改事实"的改写（经验 1）。
    const target = scriptChars(bible)[1];
    const over = final;
    const chars = length.chars;
    final = await cachedText(store, COMPRESS_FILE, async () =>
      (
        await llm.text({
          role: 'writer',
          tag: `${tag}/compress`,
          system: writerSystem(bible),
          prompt: compressPrompt(bible, over, chars, target),
          hint: { kind: 'compress', draft: over, limit: target },
        })
      ).trim() + '\n',
    );
    compressed = true;
    length = checkLength(final, bible, tolerance);
    if (!length.ok) {
      throw new LengthError(
        `定稿超出字数上限：压缩后仍有 ${length.chars} 字，上限 ${length.limit} 字（playbook 上限 ${target} ×（1 + ${tolerance}））。` +
          `压缩稿留在 ${store.describe(COMPRESS_FILE)}，可以手动删减后重跑 polish。`,
      );
    }
  }

  const parsed = parseScriptMd(final, names);
  if (parsed.scenes.length === 0) throw new Error('定稿里找不到任何场次（## 第 N 场），无法生成 script.json');
  const script = ScriptSchema.parse(
    toScriptJson(parsed, names, { ...input.meta, strategy: input.strategy, models: llm.models() }, outline),
  );
  const markdown = renderScriptMd(script, names);
  store.writeJson(SCRIPT_JSON, script);
  store.writeText(SCRIPT_MD, markdown);
  return { script, markdown, critiques, compressed, length };
}
