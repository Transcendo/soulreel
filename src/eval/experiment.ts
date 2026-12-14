// 对照实验：同一批点子，A 直写 / B 编剧室逐场写 / C 编剧室 + 角色扮演，三条线共用同一轮打磨，
// 再两两评审（正反各一次）并生成盲评包。复现 experiments/poc/run.mjs 的流程。
// 目录：experiments/runs/<run>/<点子>/{premise.yaml, outline.yaml, A/, B/, C/, judge/}，盲评包在 blind/，答案在 blind-key.yaml。
import type { Bible } from '../bible/types.ts';
import { BlindKeySchema, JudgeRecordSchema, LINE_STRATEGY, PremiseSchema, type JudgeRecord, type Line, type Outline, type Premise, type Rubric } from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { cachedYaml } from '../store/cached.ts';
import type { RunStore } from '../store/types.ts';
import { checkOutline, outlineStage } from '../stages/outline.ts';
import { PREMISE_FILE } from '../stages/premise.ts';
import { SCRIPT_MD, polishStage } from '../stages/polish.ts';
import { writeDirect, writeScenes } from '../stages/write.ts';
import { writeStaged } from '../staging/write.ts';
import { BLIND_KEY_FILE, BLIND_RANKING_FILE, blindPack, blindScriptFile, rankingTemplate } from './blind.ts';
import { judgeFile, judgeOrder, judgePair, pairsOf } from './judge.ts';

export interface ExperimentDeps {
  llm: LlmClient;
  /** 实验运行目录的根。 */
  store: RunStore;
  bible: Bible;
  rubric: Rubric;
  runId: string;
  worldId: string;
  maxTurns: number;
  maxRounds: number;
  tolerance: number;
}

export const needsOutlineFor = (lines: readonly Line[]) => lines.some((l) => l !== 'A');

/** 点子落盘（已存在则沿用已有的，保证重跑时点子不变）。 */
export function fixPremise(store: RunStore, pid: string, premise: Premise): Premise {
  const s = store.sub(pid);
  const existing = s.readYaml(PREMISE_FILE, PremiseSchema);
  if (existing) return existing;
  s.writeYaml(PREMISE_FILE, premise);
  return premise;
}

export async function experimentOutline(deps: ExperimentDeps, pid: string, premise: Premise): Promise<Outline> {
  const { outline } = await outlineStage({ llm: deps.llm, store: deps.store.sub(pid), bible: deps.bible, premise, episodeId: pid, tag: `${pid}/outline` });
  try {
    checkOutline(deps.bible, outline);
  } catch (e) {
    throw new Error(`${deps.store.sub(pid).describe('outline.yaml')} 结构不合格：${(e as Error).message}`);
  }
  return outline;
}

/** 各线写初稿并打磨一轮（同一套打磨），返回各线的定稿 script.md。 */
export async function experimentLines(
  deps: ExperimentDeps,
  pid: string,
  premise: Premise,
  outline: Outline | undefined,
  lines: readonly Line[],
  onLine?: (line: Line, chars: { draft: string; script: string }) => void,
): Promise<Partial<Record<Line, string>>> {
  const { llm, bible } = deps;
  const scripts: Partial<Record<Line, string>> = {};
  for (const line of lines) {
    const store = deps.store.sub(`${pid}/${line}`);
    const tag = `${pid}/${line}`;
    let draft: string;
    if (line === 'A') draft = await writeDirect({ llm, store, bible, premise, tag });
    else if (!outline) throw new Error(`${line} 线需要大纲`);
    else if (line === 'B') draft = await writeScenes({ llm, store, bible, outline, tag });
    else draft = (await writeStaged({ llm, store, bible, outline, mode: 'staged', maxTurns: deps.maxTurns, tag })).draft;
    const r = await polishStage({
      llm,
      store,
      bible,
      rubric: deps.rubric,
      premise,
      outline: line === 'A' ? undefined : outline,
      strategy: LINE_STRATEGY[line],
      maxRounds: deps.maxRounds,
      tolerance: deps.tolerance,
      meta: { worldId: deps.worldId, episodeId: pid, runId: deps.runId },
      tag: `${tag}/polish`,
    });
    scripts[line] = r.markdown;
    onLine?.(line, { draft, script: r.markdown });
  }
  return scripts;
}

/** 两两评审：每对正反各比一次，结果分别留档。 */
export async function experimentJudge(
  deps: ExperimentDeps,
  pid: string,
  premise: Premise,
  scripts: Partial<Record<Line, string>>,
  lines: readonly Line[],
): Promise<Record<string, JudgeRecord>> {
  const store = deps.store.sub(pid);
  const out: Record<string, JudgeRecord> = {};
  for (const [x, y] of pairsOf(lines)) {
    for (const k of [1, 2] as const) {
      const [jia, yi] = judgeOrder(x, y, k);
      const file = judgeFile(x, y, k);
      out[file] = await cachedYaml(store, file, JudgeRecordSchema, async () => {
        const v = await judgePair({ llm: deps.llm, bible: deps.bible, premise, a: scripts[jia]!, b: scripts[yi]!, tag: `${pid}/judge/${x}${y}-${k}` });
        return { jia, yi, ...v };
      });
    }
  }
  return out;
}

/** 把还没进盲评包的点子加进去：匿名、按固定种子乱序；答案写在 blind/ 之外。已打包的点子不重排。 */
export function updateBlindPack(store: RunStore, runId: string, scriptsByPid: Record<string, Partial<Record<Line, string>>>): void {
  const key = store.readYaml(BLIND_KEY_FILE, BlindKeySchema) ?? {};
  let changed = false;
  for (const [pid, scripts] of Object.entries(scriptsByPid)) {
    if (key[pid]) continue;
    const pack = blindPack(scripts, `${runId}/${pid}`);
    for (const f of pack.files) store.writeText(blindScriptFile(pid, f.anon), f.text);
    key[pid] = pack.key;
    changed = true;
  }
  if (changed) store.writeYaml(BLIND_KEY_FILE, key);
  if (!store.exists(BLIND_RANKING_FILE)) store.writeText(BLIND_RANKING_FILE, rankingTemplate(key));
}

/** 读某个点子各线已有的定稿（eval 命令用）。 */
export function readScripts(store: RunStore, pid: string, lines: readonly Line[]): Partial<Record<Line, string>> {
  const out: Partial<Record<Line, string>> = {};
  for (const l of lines) {
    const t = store.sub(`${pid}/${l}`).readText(SCRIPT_MD);
    if (t !== undefined) out[l] = t;
  }
  return out;
}
