// 对照实验的汇总报告，与 experiments/poc/run.mjs 的 summarize() 及 POC 报告第 3 节同口径：
// 调用次数、折算费用、模型耗时、字数、模型评审胜场（原始与只计正反一致）、分维度胜场、知情审计。
import type { Bible } from '../bible/types.ts';
import {
  AuditFileSchema,
  CritiqueSchema,
  JUDGE_DIMS,
  JudgeRecordSchema,
  OutlineSchema,
  PremiseSchema,
  type CallRecord,
  type JudgeRecord,
  type Line,
} from '../contracts/index.ts';
import { scriptChars } from '../prompts/common.ts';
import type { RunStore } from '../store/types.ts';
import { readCalls } from '../store/calls.ts';
import { countChars } from '../stages/script-format.ts';
import { SCRIPT_MD, critiqueFile } from '../stages/polish.ts';
import { DRAFT_FILE } from '../stages/write.ts';
import { AUDIT_FILE } from '../staging/write.ts';
import { sumTallies, tallyJudges, type JudgeTally } from './judge.ts';

export const REPORT_JSON = 'report.json';
export const REPORT_MD = 'report.md';

export interface CostSum {
  calls: number;
  /** 后端报告了费用的调用的合计；都没报告时为 null（如假模型、多数 API）。 */
  cost_usd: number | null;
  model_seconds: number;
  tokens_out: number;
}

export function costOf(calls: CallRecord[], pred: (c: CallRecord) => boolean): CostSum {
  const xs = calls.filter(pred);
  const priced = xs.filter((c) => c.cost_usd !== undefined);
  return {
    calls: xs.length,
    cost_usd: priced.length ? +priced.reduce((s, c) => s + (c.cost_usd ?? 0), 0).toFixed(3) : null,
    model_seconds: Math.round(xs.reduce((s, c) => s + c.ms, 0) / 1000),
    tokens_out: xs.reduce((s, c) => s + c.tokens_out, 0),
  };
}

export interface LineSummary extends CostSum {
  draft_chars: number | null;
  script_chars: number | null;
  draft_self_scores: Record<string, number> | null;
  continuity_errors_in_draft: number | null;
}

export interface PremiseSummary {
  premise_id: string;
  title: string;
  logline: string;
  outline_cost: CostSum;
  judge_cost: CostSum;
  judge: JudgeTally;
  lines: Partial<Record<Line, LineSummary>>;
  staging: { character_turns: number; leak_checks: number; leaks: number; warnings: string[] } | null;
}

export interface ExperimentReport {
  run_id: string;
  world_id: string;
  models: Record<string, string>;
  lines: Line[];
  target_chars: [number, number];
  judge_rule: string;
  total: CostSum;
  premise_stage: CostSum;
  premises: Record<string, PremiseSummary>;
  totals: ReturnType<typeof sumTallies>;
}

export const JUDGE_RULE = '每对正反各比一次；只把正反一致的结论计为胜负，不一致的计为平局；原始胜场一并列出。模型评审只作参考，结论以人工盲评为准。';

function readJudges(store: RunStore): Record<string, JudgeRecord> {
  const out: Record<string, JudgeRecord> = {};
  for (const f of store.list('judge').filter((x) => x.endsWith('.yaml'))) {
    const r = store.readYaml(`judge/${f}`, JudgeRecordSchema);
    if (r) out[`judge/${f}`] = r;
  }
  return out;
}

export function collectReport(input: {
  store: RunStore;
  bible: Bible;
  runId: string;
  worldId: string;
  models: Record<string, string>;
  lines: Line[];
  pids: string[];
}): ExperimentReport {
  const { store, bible, lines, pids } = input;
  const calls = readCalls(store);
  const premises: Record<string, PremiseSummary> = {};
  for (const pid of pids) {
    const ps = store.sub(pid);
    const premise = ps.readYaml('premise.yaml', PremiseSchema);
    const outline = ps.readYaml('outline.yaml', OutlineSchema);
    const lineSummaries: Partial<Record<Line, LineSummary>> = {};
    for (const line of lines) {
      const ls = ps.sub(line);
      const draft = ls.readText(DRAFT_FILE);
      const script = ls.readText(SCRIPT_MD);
      const critique = ls.readYaml(critiqueFile(1), CritiqueSchema);
      lineSummaries[line] = {
        draft_chars: draft === undefined ? null : countChars(draft),
        script_chars: script === undefined ? null : countChars(script),
        draft_self_scores: critique?.scores ?? null,
        continuity_errors_in_draft: critique ? critique.continuity_errors.length : null,
        ...costOf(calls, (c) => c.tag.startsWith(`${pid}/${line}/`)),
      };
    }
    const audit = ps.sub('C').readJson(AUDIT_FILE, AuditFileSchema);
    premises[pid] = {
      premise_id: premise?.id ?? pid,
      title: outline?.title ?? '',
      logline: premise?.logline ?? '',
      outline_cost: costOf(calls, (c) => c.tag.startsWith(`${pid}/outline/`)),
      judge_cost: costOf(calls, (c) => c.tag.startsWith(`${pid}/judge/`)),
      judge: tallyJudges(lines, readJudges(ps)),
      lines: lineSummaries,
      staging: audit
        ? {
            character_turns: audit.totals.turns,
            leak_checks: audit.totals.checks,
            leaks: audit.totals.leaks,
            warnings: audit.scenes.flatMap((s) => s.warnings),
          }
        : null,
    };
  }
  return {
    run_id: input.runId,
    world_id: input.worldId,
    models: input.models,
    lines,
    target_chars: scriptChars(bible),
    judge_rule: JUDGE_RULE,
    total: costOf(calls, () => true),
    premise_stage: costOf(calls, (c) => c.tag.startsWith('premise/')),
    premises,
    totals: sumTallies(lines, Object.values(premises).map((p) => p.judge)),
  };
}

const LINE_NAME: Record<Line, string> = { A: 'A 直写', B: 'B 编剧室', C: 'C 角色扮演' };
const DIM_NAME: Record<string, string> = {
  premise: '点子用得透不透',
  character: '角色像不像',
  escalation: '冲突升级',
  funny: '好不好笑',
  ending: '结尾与复位',
  continuity: '连续性',
};

const row = (cells: Array<string | number>) => `| ${cells.join(' | ')} |`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const range = (xs: number[]) => (xs.length ? (Math.min(...xs) === Math.max(...xs) ? `${xs[0]}` : `${Math.min(...xs)}～${Math.max(...xs)}`) : '—');

export function renderReport(r: ExperimentReport): string {
  const pids = Object.keys(r.premises);
  const L = r.lines;
  const out: string[] = [];
  out.push(`# 对照实验报告：${r.run_id}`, '');
  out.push(`> 世界：\`${r.world_id}\`；点子 ${pids.length} 个；线：${L.map((l) => LINE_NAME[l]).join('、')}；三条线共用同一轮打磨。`);
  out.push(`> 模型：${Object.entries(r.models).map(([k, v]) => `${k} → ${v}`).join('；')}`);
  out.push(`> **评审口径**：${r.judge_rule}`, '');

  out.push('## 1. 模型评审', '', '### 1.1 只计正反一致的结论', '');
  out.push(row(['点子', '对', '正着比的胜者', '反着比的胜者', '结论']), row(['---', '---', '---', '---', '---']));
  for (const pid of pids) for (const p of r.premises[pid]!.judge.pairs) out.push(row([pid, p.pair, p.forward, p.backward, p.consistent ? `${p.winner} 胜` : '平（正反不一致）']));
  out.push('');
  out.push(row(['', ...L.map((l) => LINE_NAME[l]), '平']), row(['---', ...L.map(() => '---'), '---']));
  out.push(row(['一致胜场（合计）', ...L.map((l) => r.totals.consistent_wins[l] ?? 0), r.totals.consistent_wins['平'] ?? 0]));
  for (const pid of pids) out.push(row([`${pid} 一致胜场`, ...L.map((l) => r.premises[pid]!.judge.consistent_wins[l] ?? 0), r.premises[pid]!.judge.consistent_wins['平'] ?? 0]));
  out.push('');

  const rawTotal = Object.values(r.totals.raw_wins).reduce((a, b) => a + b, 0);
  out.push('### 1.2 原始胜场（含位置偏好的影响）', '');
  out.push(row(['', ...L.map((l) => LINE_NAME[l])]), row(['---', ...L.map(() => '---')]));
  out.push(row([`总胜场（共 ${rawTotal} 次比较）`, ...L.map((l) => r.totals.raw_wins[l] ?? 0)]));
  for (const pid of pids) out.push(row([`${pid} 胜场`, ...L.map((l) => r.premises[pid]!.judge.raw_wins[l] ?? 0)]));
  out.push('');

  out.push('### 1.3 分维度胜场（原始，与 POC 报告同口径）', '');
  out.push(row(['维度', ...L, '平', `正反一致（${L.join('/')}/平）`]), row(['---', ...L.map(() => '---'), '---', '---']));
  for (const d of JUDGE_DIMS) {
    const raw = r.totals.dimension_wins[d]!;
    const con = r.totals.dimension_consistent_wins[d]!;
    out.push(row([DIM_NAME[d] ?? d, ...L.map((l) => raw[l] ?? 0), raw['平'] ?? 0, [...L.map((l) => con[l] ?? 0), con['平'] ?? 0].join('/')]));
  }
  out.push('');

  out.push('## 2. 成本与字数（每集平均）', '');
  out.push(row(['', ...L.map((l) => LINE_NAME[l])]), row(['---', ...L.map(() => '---')]));
  const per = (l: Line, f: (s: LineSummary) => number | null) =>
    pids.map((pid) => r.premises[pid]!.lines[l]).filter((s): s is LineSummary => !!s).map(f).filter((x): x is number => x !== null);
  out.push(row(['模型调用次数', ...L.map((l) => +avg(per(l, (s) => s.calls)).toFixed(1))]));
  out.push(row(['折算费用（美元）', ...L.map((l) => (per(l, (s) => s.cost_usd).length ? +avg(per(l, (s) => s.cost_usd)).toFixed(3) : '未报告'))]));
  out.push(row(['模型运行时间（秒）', ...L.map((l) => Math.round(avg(per(l, (s) => s.model_seconds))))]));
  out.push(row(['初稿字数', ...L.map((l) => range(per(l, (s) => s.draft_chars)))]));
  out.push(row([`定稿字数（目标 ${r.target_chars[0]}～${r.target_chars[1]}）`, ...L.map((l) => range(per(l, (s) => s.script_chars)))]));
  out.push('');
  const outlineCalls = pids.reduce((n, pid) => n + r.premises[pid]!.outline_cost.calls, 0);
  const judgeCalls = pids.reduce((n, pid) => n + r.premises[pid]!.judge_cost.calls, 0);
  out.push(`上表不含 B、C 共用的大纲（共 ${outlineCalls} 次调用）、点子阶段（${r.premise_stage.calls} 次）和评审（${judgeCalls} 次）。全部合计 ${r.total.calls} 次调用，模型累计运行 ${r.total.model_seconds} 秒${r.total.cost_usd === null ? '' : `，折算 ${r.total.cost_usd} 美元`}。`, '');

  if (L.includes('C')) {
    const st = pids.map((pid) => r.premises[pid]!.staging).filter((s): s is NonNullable<PremiseSummary['staging']> => !!s);
    out.push('## 3. 知情隔离（C 线）', '');
    out.push(`- 角色回合 ${st.reduce((n, s) => n + s.character_turns, 0)} 个，"不该看到的原文"检查 ${st.reduce((n, s) => n + s.leak_checks, 0)} 项。`);
    out.push(`- 泄露 ${st.reduce((n, s) => n + s.leaks, 0)} 条；警告 ${st.reduce((n, s) => n + s.warnings.length, 0)} 条。`);
    for (const s of st) for (const w of s.warnings) out.push(`  - ${w}`);
    out.push('');
  }

  out.push('## 4. 各点子', '');
  for (const pid of pids) {
    const p = r.premises[pid]!;
    out.push(`### ${pid}（${p.premise_id}）${p.title ? `《${p.title}》` : ''}`, '', `${p.logline}`, '');
    out.push(row(['线', '初稿字数', '定稿字数', '初稿自评（只留档）', '初稿穿帮数', '调用次数']), row(['---', '---', '---', '---', '---', '---']));
    for (const l of L) {
      const s = p.lines[l];
      if (!s) continue;
      const scores = s.draft_self_scores ? Object.entries(s.draft_self_scores).map(([k, v]) => `${k} ${v}`).join('，') : '—';
      out.push(row([LINE_NAME[l], s.draft_chars ?? '—', s.script_chars ?? '—', scores, s.continuity_errors_in_draft ?? '—', s.calls]));
    }
    out.push('');
    for (const v of p.judge.verdicts) out.push(`- ${v.file}：甲=${v.jia}，乙=${v.yi}，${v.winner} 胜（${v.margin || '—'}）。${v.reason}`);
    out.push('');
  }
  return out.join('\n');
}
