// 人工盲评：把同一点子的几版成稿匿名、乱序（固定种子，重跑结果相同）放进 blind/，答案单独存放；
// 人在 blind/ranking.yaml 里从好到差排好后，eval blind 对照答案给出结果，并测它与模型评审的一致程度。
// 全部是纯函数，读写由调用方经 RunStore 完成。
import { LINES, type BlindKey, type BlindRanking, type Line } from '../contracts/index.ts';
import type { PairVerdict } from './judge.ts';

export const BLIND_DIR = 'blind';
export const BLIND_KEY_FILE = 'blind-key.yaml';
export const BLIND_RANKING_FILE = `${BLIND_DIR}/ranking.yaml`;
export const BLIND_RESULT_FILE = 'blind-result.yaml';
export const blindScriptFile = (pid: string, anon: string) => `${BLIND_DIR}/${pid}/${anon}.md`;

/** FNV-1a 32 位哈希，给乱序提供可复现的种子。 */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32：小而确定的伪随机数发生器。 */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const r = rng(hash(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface BlindPack {
  /** 匿名名 → 成稿正文，按匿名编号排列。 */
  files: Array<{ anon: string; text: string }>;
  /** 匿名名 → 线。 */
  key: Record<string, Line>;
}

export function blindPack(scripts: Partial<Record<Line, string>>, seed: string): BlindPack {
  const lines = LINES.filter((l) => scripts[l] !== undefined);
  const order = seededShuffle(lines, seed);
  const files = order.map((line, i) => ({ anon: `剧本-${i + 1}`, text: scripts[line]! }));
  return { files, key: Object.fromEntries(order.map((line, i) => [`剧本-${i + 1}`, line])) };
}

/** 给人填的排序表（不含答案）。 */
export function rankingTemplate(key: BlindKey): string {
  const lines = [
    '# 人工盲评：读完 blind/<点子>/ 下的几版剧本后，把 ranking 填成从好到差的顺序（写文件名，不带 .md），',
    '# notes 可写评语。填好后运行 soulreel eval blind --run <运行 id>。答案不在 blind/ 目录里，读稿前不要打开。',
  ];
  for (const [pid, files] of Object.entries(key)) {
    lines.push(`${pid}:`, `  # 可选：${Object.keys(files).join('、')}`, '  ranking: []', '  notes: ""');
  }
  return lines.join('\n') + '\n';
}

export interface BlindResult {
  /** 每个点子：人排出的线的顺序（从好到差）。 */
  premises: Record<string, { order: string[]; notes: string }>;
  /** 尚未填写排序的点子。 */
  unranked: string[];
  first_place: Record<string, number>;
  /** 平均名次（1 最好）。 */
  mean_rank: Record<string, number>;
  /** 两两偏好：键形如 "AB"，值为人把 x 排在 y 前面的点子数与反过来的点子数。 */
  pairwise: Record<string, { x: string; y: string; x_ahead: number; y_ahead: number }>;
  /** 与模型评审（只计正反一致的结论）的一致程度；没有可比的结论时为 null。 */
  agreement: { compared: number; agreed: number; rate: number | null; details: Array<{ pid: string; pair: string; model: string; human: string }> };
}

/** 对照答案给出盲评结果。排序不完整、写了不存在的文件名或重复时抛出写明原因的错误。 */
export function scoreBlind(key: BlindKey, ranking: BlindRanking, modelPairs: Record<string, PairVerdict[]> = {}): BlindResult {
  for (const pid of Object.keys(ranking)) if (!key[pid]) throw new Error(`排序表里的点子 ${pid} 不在本次实验里（可选：${Object.keys(key).join('、')}）`);
  const premises: BlindResult['premises'] = {};
  const unranked: string[] = [];
  const allLines = new Set<string>();
  for (const [pid, files] of Object.entries(key)) {
    for (const l of Object.values(files)) allLines.add(l);
    const r = ranking[pid];
    if (!r || r.ranking.length === 0) {
      unranked.push(pid);
      continue;
    }
    const names = r.ranking.map((x) => x.replace(/\.md$/, '').trim());
    const expected = Object.keys(files);
    const unknown = names.filter((n) => !expected.includes(n));
    if (unknown.length) throw new Error(`${pid} 的排序里有不存在的文件：${unknown.join('、')}（可选：${expected.join('、')}）`);
    if (new Set(names).size !== names.length) throw new Error(`${pid} 的排序里有重复的文件名`);
    const missing = expected.filter((n) => !names.includes(n));
    if (missing.length) throw new Error(`${pid} 的排序不完整，缺少：${missing.join('、')}`);
    premises[pid] = { order: names.map((n) => files[n]!), notes: r.notes ?? '' };
  }
  const lines = LINES.filter((l) => allLines.has(l));
  const first_place = Object.fromEntries(lines.map((l) => [l, 0]));
  const rankSum = Object.fromEntries(lines.map((l) => [l, 0]));
  const pairwise: BlindResult['pairwise'] = {};
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) pairwise[`${lines[i]}${lines[j]}`] = { x: lines[i]!, y: lines[j]!, x_ahead: 0, y_ahead: 0 };
  const agreement: BlindResult['agreement'] = { compared: 0, agreed: 0, rate: null, details: [] };
  for (const [pid, { order }] of Object.entries(premises)) {
    first_place[order[0]!]! += 1;
    order.forEach((l, i) => (rankSum[l]! += i + 1));
    for (const p of Object.values(pairwise)) {
      const ix = order.indexOf(p.x);
      const iy = order.indexOf(p.y);
      if (ix < 0 || iy < 0) continue;
      if (ix < iy) p.x_ahead++;
      else p.y_ahead++;
    }
    for (const v of modelPairs[pid] ?? []) {
      if (!v.consistent || v.winner === '平') continue;
      const [x, y] = [v.pair[0]!, v.pair[1]!];
      const ix = order.indexOf(x);
      const iy = order.indexOf(y);
      if (ix < 0 || iy < 0) continue;
      const human = ix < iy ? x : y;
      agreement.compared++;
      if (human === v.winner) agreement.agreed++;
      agreement.details.push({ pid, pair: v.pair, model: v.winner, human });
    }
  }
  const n = Object.keys(premises).length;
  const mean_rank = Object.fromEntries(lines.map((l) => [l, n ? +(rankSum[l]! / n).toFixed(2) : 0]));
  agreement.rate = agreement.compared ? +(agreement.agreed / agreement.compared).toFixed(2) : null;
  return { premises, unranked, first_place, mean_rank, pairwise, agreement };
}
