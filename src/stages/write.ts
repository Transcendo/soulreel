// 场戏阶段：把大纲（或点子）写成初稿 draft-1.md。
//   writer（默认）：按大纲逐场写，每场一个文件 scenes/sNN.md
//   direct：设定 + 点子，一次写完整集，不需要大纲
//   staged / mixed（实验性）：见 staging/
import type { Bible } from '../bible/types.ts';
import type { Outline, OutlineScene, Premise, Strategy } from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { sceneCount, sceneHeader, writerSystem } from '../prompts/common.ts';
import { directPrompt, perSceneBudget, scenePrompt } from '../prompts/write.ts';
import { cachedText } from '../store/cached.ts';
import type { RunStore } from '../store/types.ts';
import { premiseForPrompt } from './premise.ts';
import { nameBook } from './script-format.ts';

export const DRAFT_FILE = 'draft-1.md';
export const sceneFile = (sceneId: string) => `scenes/${sceneId}.md`;

/** 模型偶尔会把标题行带进单场稿、或漏掉场景标题行；这里只做格式上的修正，不动内容。 */
export function normalizeScene(text: string, header: string): string {
  const lines = text.trim().split('\n');
  while (lines.length && /^#\s/.test(lines[0]!.trim())) lines.shift();
  const body = lines.join('\n').trim();
  return /^##\s*第/.test(body) ? body : `${header}\n\n${body}`;
}

export function assembleDraft(title: string, scenes: string[]): string {
  return `# ${title}\n\n${scenes.map((s) => s.trim()).join('\n\n')}\n`;
}

export interface WriteInput {
  llm: LlmClient;
  store: RunStore;
  bible: Bible;
  outline: Outline;
  tag?: string;
}

/** 写一场（writer 写法），结果缓存在 scenes/sNN.md。mixed 写法也复用它。 */
export async function writeOneScene(input: WriteInput & { idx: number; written: string[] }): Promise<string> {
  const { llm, store, bible, outline, idx, written, tag = 'write' } = input;
  const scene: OutlineScene = outline.scenes[idx]!;
  const budget = perSceneBudget(bible, outline.scenes.length);
  const header = sceneHeader(bible, scene, idx);
  const names = nameBook(bible, outline.guests);
  const text = await cachedText(store, sceneFile(scene.id), async () =>
    normalizeScene(
      await llm.text({
        role: 'writer',
        tag: `${tag}/${scene.id}`,
        system: writerSystem(bible),
        prompt: scenePrompt(bible, outline, written, scene, idx, budget),
        hint: { kind: 'scene', header, speakers: Object.keys(scene.positions).filter((id) => scene.positions[id] !== 'offstage').map((id) => names.speakerName(id)), chars: budget },
      }),
      header,
    ),
  );
  return text.trim();
}

/** writer：按大纲逐场写，每场拿到设定、完整大纲、前面已写的场戏和本场字数预算。 */
export async function writeScenes(input: WriteInput): Promise<string> {
  return cachedText(input.store, DRAFT_FILE, async () => {
    const scenes: string[] = [];
    for (let i = 0; i < input.outline.scenes.length; i++) scenes.push(await writeOneScene({ ...input, idx: i, written: [...scenes] }));
    return assembleDraft(input.outline.title, scenes);
  });
}

/** direct：设定 + 点子，一次写完整集。 */
export async function writeDirect(input: { llm: LlmClient; store: RunStore; bible: Bible; premise: Premise; tag?: string }): Promise<string> {
  const { llm, store, bible, premise, tag = 'write' } = input;
  const names = nameBook(bible, premise.guests);
  const n = sceneCount(bible)[0];
  return cachedText(store, DRAFT_FILE, async () => {
    const text = await llm.text({
      role: 'writer',
      tag: `${tag}/direct`,
      system: writerSystem(bible),
      prompt: directPrompt(bible, premiseForPrompt(premise)),
      hint: {
        kind: 'direct',
        title: premise.logline.slice(0, 16),
        locationNames: Object.values(bible.locations).map((l) => l.name),
        speakers: [...bible.castIds, ...premise.guests.map((g) => g.id)].map((id) => names.speakerName(id)),
        sceneCount: n,
        chars: perSceneBudget(bible, n),
      },
    });
    return text.trim() + '\n';
  });
}

/** 某个写法需要大纲吗？ */
export const needsOutline = (s: Strategy) => s !== 'direct';
