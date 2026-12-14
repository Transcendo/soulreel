// 模型两两评审与计分。每对正反各比一次，只把正反一致的结论计为胜负，不一致的计为平局〔经验 4〕。
// 计分是纯函数；评审本身只通过 LlmClient 调用模型。
import type { Bible } from '../bible/types.ts';
import { JUDGE_DIMS, JudgeOutputSchema, LINES, type JudgeOutput, type JudgeRecord, type Line, type Premise } from '../contracts/index.ts';
import type { LlmClient } from '../llm/types.ts';
import { judgePrompt, judgeSystem } from '../prompts/judge.ts';
import { countChars } from '../stages/script-format.ts';

export async function judgePair(input: { llm: LlmClient; bible: Bible; premise: Premise; a: string; b: string; tag: string }): Promise<JudgeOutput> {
  const { llm, bible, premise, a, b, tag } = input;
  return llm.generate({
    role: 'judge',
    tag,
    system: judgeSystem(bible),
    prompt: judgePrompt(premise.logline, a, b),
    schema: JudgeOutputSchema,
    hint: { kind: 'judge', aChars: countChars(a), bChars: countChars(b) },
  });
}

/** 参与比较的线两两成对（按 A、B、C 的顺序）。 */
export function pairsOf(lines: readonly Line[]): Array<[Line, Line]> {
  const ordered = LINES.filter((l) => lines.includes(l));
  const out: Array<[Line, Line]> = [];
  for (let i = 0; i < ordered.length; i++) for (let j = i + 1; j < ordered.length; j++) out.push([ordered[i]!, ordered[j]!]);
  return out;
}

/** 一对线的两次比较：k=1 时 x 为甲，k=2 时 y 为甲（反过来比）。 */
export const judgeFile = (x: Line, y: Line, k: 1 | 2) => `judge/${x}${y}-${k}.yaml`;
export const judgeOrder = (x: Line, y: Line, k: 1 | 2): [Line, Line] => (k === 1 ? [x, y] : [y, x]);

type Choice = '甲' | '乙' | '平';
const who = (r: { jia: string; yi: string }, v: Choice): string => (v === '甲' ? r.jia : v === '乙' ? r.yi : '平');

export type Tally = Record<string, number>;
const emptyTally = (lines: readonly Line[]): Tally => Object.fromEntries([...lines, '平'].map((k) => [k, 0]));

export interface PairVerdict {
  pair: string;
  /** 正着比（x 为甲）和反着比（y 为甲）各自的胜者。 */
  forward: string;
  backward: string;
  /** 两次一致才算胜负，否则为平。 */
  winner: string;
  consistent: boolean;
}

export interface JudgeTally {
  /** 原始胜场：每次比较都算，含位置偏好的影响。 */
  raw_wins: Tally;
  /** 只计正反一致的结论；不一致的计为平局。 */
  consistent_wins: Tally;
  pairs: PairVerdict[];
  /** 分维度的原始胜场（与 POC 报告同口径）。 */
  dimension_wins: Record<string, Tally>;
  /** 分维度、只计正反一致的胜场。 */
  dimension_consistent_wins: Record<string, Tally>;
  verdicts: Array<{ file: string; jia: string; yi: string; winner: string; margin: string; reason: string }>;
}

/** 汇总一个点子下的全部评审记录。records 的键是 judgeFile 给出的文件名。 */
export function tallyJudges(lines: readonly Line[], records: Record<string, JudgeRecord>): JudgeTally {
  const t: JudgeTally = {
    raw_wins: emptyTally(lines),
    consistent_wins: emptyTally(lines),
    pairs: [],
    dimension_wins: Object.fromEntries(JUDGE_DIMS.map((d) => [d, emptyTally(lines)])),
    dimension_consistent_wins: Object.fromEntries(JUDGE_DIMS.map((d) => [d, emptyTally(lines)])),
    verdicts: [],
  };
  for (const file of Object.keys(records).sort()) {
    const r = records[file]!;
    const w = who(r, r.overall);
    t.raw_wins[w] = (t.raw_wins[w] ?? 0) + 1;
    for (const d of JUDGE_DIMS) {
      const dw = who(r, r[d]);
      t.dimension_wins[d]![dw] = (t.dimension_wins[d]![dw] ?? 0) + 1;
    }
    t.verdicts.push({ file, jia: r.jia, yi: r.yi, winner: w, margin: r.margin, reason: r.reason });
  }
  for (const [x, y] of pairsOf(lines)) {
    const f = records[judgeFile(x, y, 1)];
    const b = records[judgeFile(x, y, 2)];
    if (!f || !b) continue;
    const forward = who(f, f.overall);
    const backward = who(b, b.overall);
    const consistent = forward === backward;
    const winner = consistent ? forward : '平';
    t.pairs.push({ pair: `${x}${y}`, forward, backward, winner, consistent });
    t.consistent_wins[winner] = (t.consistent_wins[winner] ?? 0) + 1;
    for (const d of JUDGE_DIMS) {
      const df = who(f, f[d]);
      const db = who(b, b[d]);
      const dw = df === db ? df : '平';
      t.dimension_consistent_wins[d]![dw] = (t.dimension_consistent_wins[d]![dw] ?? 0) + 1;
    }
  }
  return t;
}

/** 把多个点子的计分加总。 */
export function sumTallies(lines: readonly Line[], ts: JudgeTally[]): Pick<JudgeTally, 'raw_wins' | 'consistent_wins' | 'dimension_wins' | 'dimension_consistent_wins'> {
  const add = (into: Tally, from: Tally) => {
    for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v;
  };
  const out = {
    raw_wins: emptyTally(lines),
    consistent_wins: emptyTally(lines),
    dimension_wins: Object.fromEntries(JUDGE_DIMS.map((d) => [d, emptyTally(lines)])) as Record<string, Tally>,
    dimension_consistent_wins: Object.fromEntries(JUDGE_DIMS.map((d) => [d, emptyTally(lines)])) as Record<string, Tally>,
  };
  for (const t of ts) {
    add(out.raw_wins, t.raw_wins);
    add(out.consistent_wins, t.consistent_wins);
    for (const d of JUDGE_DIMS) {
      add(out.dimension_wins[d]!, t.dimension_wins[d]!);
      add(out.dimension_consistent_wins[d]!, t.dimension_consistent_wins[d]!);
    }
  }
  return out;
}
