// 评测：评分表、两两对比（正反一致才计胜负）、盲评包、对照实验与汇总报告。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import { PremiseSchema, RubricSchema, RunManifestSchema, type JudgeRecord } from '../src/contracts/index.ts';
import { blindPack, judgeFile, judgePair, pairsOf, scoreBlind, seededShuffle, tallyJudges, type ExperimentReport } from '../src/eval/index.ts';
import { REPO, cli, listFiles, tempRoot } from './helpers/io.ts';
import { mockClient } from './helpers/llm.ts';
import { poc, pocLlm } from './helpers/poc.ts';

const PILOT = path.join(REPO, 'worlds/lighthouse-bistro');

describe('评分表 eval/rubric.yaml', () => {
  const raw = YAML.parse(fs.readFileSync(path.join(REPO, 'eval/rubric.yaml'), 'utf8'));
  const rubric = RubricSchema.parse(raw);

  it('覆盖架构里的七个维度，每个维度的 1、3、5 三档描述都写全了', () => {
    expect(rubric.dimensions.map((d) => d.id)).toEqual(['premise', 'character', 'escalation', 'funny', 'ending', 'continuity', 'producible']);
    for (const d of rubric.dimensions) {
      for (const k of ['1', '3', '5'] as const) expect(d.anchors[k].trim().length, `${d.id} 的 ${k} 档`).toBeGreaterThan(5);
      expect(new Set([d.anchors['1'], d.anchors['3'], d.anchors['5']]).size).toBe(3);
    }
    expect(rubric.scale).toEqual([1, 5]);
  });

  it('不设过线分数', () => {
    const text = fs.readFileSync(path.join(REPO, 'eval/rubric.yaml'), 'utf8');
    expect(text).not.toMatch(/^\s*(pass|threshold|min_score|passing)\s*:/m);
    expect(Object.keys(raw)).toEqual(expect.not.arrayContaining(['pass', 'threshold']));
  });

  it('少了任何一档描述的评分表不合格', () => {
    const bad = structuredClone(raw);
    delete bad.dimensions[0].anchors['3'];
    expect(RubricSchema.safeParse(bad).success).toBe(false);
  });
});

const rec = (jia: string, yi: string, overall: '甲' | '乙', dims: Partial<Record<string, '甲' | '乙' | '平'>> = {}): JudgeRecord => ({
  jia,
  yi,
  premise: '平',
  character: '平',
  escalation: '平',
  funny: '平',
  ending: '平',
  continuity: '平',
  ...dims,
  overall,
  margin: 'slight',
  reason: 'r',
});

describe('两两对比：每对正反各比一次，只把正反一致的结论计为胜负〔经验 4〕', () => {
  it('成对与文件名', () => {
    expect(pairsOf(['C', 'A', 'B'])).toEqual([['A', 'B'], ['A', 'C'], ['B', 'C']]);
    expect(pairsOf(['A', 'C'])).toEqual([['A', 'C']]);
    expect(judgeFile('A', 'B', 1)).toBe('judge/AB-1.yaml');
  });

  it('总是排在前面的赢（位置偏好）时计为平局；原始胜场照样列出', () => {
    const t = tallyJudges(['A', 'B', 'C'], {
      // AB：正着比甲（A）赢，反着比甲（B）赢 —— 位置偏好，不一致
      [judgeFile('A', 'B', 1)]: rec('A', 'B', '甲', { funny: '甲' }),
      [judgeFile('A', 'B', 2)]: rec('B', 'A', '甲', { funny: '乙' }),
      // AC：两次都是 C 赢 —— 一致
      [judgeFile('A', 'C', 1)]: rec('A', 'C', '乙', { funny: '乙' }),
      [judgeFile('A', 'C', 2)]: rec('C', 'A', '甲', { funny: '甲' }),
      // BC：两次都是 B 赢
      [judgeFile('B', 'C', 1)]: rec('B', 'C', '甲'),
      [judgeFile('B', 'C', 2)]: rec('C', 'B', '乙'),
    });
    expect(t.raw_wins).toEqual({ A: 1, B: 3, C: 2, 平: 0 });
    expect(t.consistent_wins).toEqual({ A: 0, B: 1, C: 1, 平: 1 });
    expect(t.pairs).toEqual([
      { pair: 'AB', forward: 'A', backward: 'B', winner: '平', consistent: false },
      { pair: 'AC', forward: 'C', backward: 'C', winner: 'C', consistent: true },
      { pair: 'BC', forward: 'B', backward: 'B', winner: 'B', consistent: true },
    ]);
    expect(t.dimension_wins.funny).toEqual({ A: 2, B: 0, C: 2, 平: 2 });
    expect(t.dimension_consistent_wins.funny).toEqual({ A: 1, B: 0, C: 1, 平: 1 });
    expect(t.verdicts).toHaveLength(6);
  });

  it('缺了反着比的那一次，这一对不计入一致结论', () => {
    const t = tallyJudges(['A', 'B'], { [judgeFile('A', 'B', 1)]: rec('A', 'B', '甲') });
    expect(t.raw_wins.A).toBe(1);
    expect(t.pairs).toEqual([]);
    expect(t.consistent_wins).toEqual({ A: 0, B: 0, 平: 0 });
  });

  it('评审提示词与 POC 原样一致', async () => {
    const bible = loadBible(PILOT);
    const pb = (await poc('bible')).loadBible(PILOT);
    const premise = PremiseSchema.parse(YAML.parse(fs.readFileSync(path.join(PILOT, 'episodes/ep01/premise.yaml'), 'utf8')));
    const out = { premise: '甲', character: '乙', escalation: '平', funny: '甲', ending: '甲', continuity: '平', overall: '甲', margin: 'clear', reason: '甲更紧' };
    const { llm, seen } = pocLlm([out]);
    const { schema_version: _v, ...p } = premise;
    await (await poc('pipeline')).judgePair({ llm, bible: pb, premise: p, a: '甲稿正文', b: '乙稿正文', tag: 'x' });
    const ours = mockClient({ 'p1/judge/AB-1': out });
    const v = await judgePair({ llm: ours, bible, premise, a: '甲稿正文', b: '乙稿正文', tag: 'p1/judge/AB-1' });
    expect(v.overall).toBe('甲');
    expect(ours.backend.calls.map((c) => [c.role, c.system, c.prompt])).toEqual(seen.map((c) => [c.role, c.system, c.prompt]));
  });
});

describe('盲评包', () => {
  it('固定种子乱序：同一种子结果相同，不同种子会给出不同顺序', () => {
    const xs = ['A', 'B', 'C'];
    expect(seededShuffle(xs, 'r1/p1')).toEqual(seededShuffle(xs, 'r1/p1'));
    expect(seededShuffle(xs, 'r1/p1').sort()).toEqual(xs);
    const orders = new Set(Array.from({ length: 12 }, (_, i) => seededShuffle(xs, `r1/p${i}`).join('')));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('匿名：文件名不带线名，答案单独给出', () => {
    const pack = blindPack({ A: '甲稿', B: '乙稿', C: '丙稿' }, 'r1/p1');
    expect(pack.files.map((f) => f.anon)).toEqual(['剧本-1', '剧本-2', '剧本-3']);
    expect(Object.values(pack.key).sort()).toEqual(['A', 'B', 'C']);
    for (const f of pack.files) expect(f.text).toBe({ A: '甲稿', B: '乙稿', C: '丙稿' }[pack.key[f.anon]!]);
  });

  const key = { p1: { '剧本-1': 'C', '剧本-2': 'A', '剧本-3': 'B' }, p2: { '剧本-1': 'B', '剧本-2': 'C', '剧本-3': 'A' } };

  it('对照答案：名次、第一名次数、两两偏好、与模型评审的一致程度', () => {
    const r = scoreBlind(
      key,
      { p1: { ranking: ['剧本-2', '剧本-1.md', '剧本-3'], notes: 'A 最好笑' }, p2: { ranking: ['剧本-2', '剧本-3', '剧本-1'] } },
      {
        p1: [
          { pair: 'AB', forward: 'A', backward: 'A', winner: 'A', consistent: true },
          { pair: 'AC', forward: 'A', backward: 'C', winner: '平', consistent: false },
          { pair: 'BC', forward: 'B', backward: 'B', winner: 'B', consistent: true },
        ],
      },
    );
    expect(r.premises).toEqual({ p1: { order: ['A', 'C', 'B'], notes: 'A 最好笑' }, p2: { order: ['C', 'A', 'B'], notes: '' } });
    expect(r.unranked).toEqual([]);
    expect(r.first_place).toEqual({ A: 1, B: 0, C: 1 });
    expect(r.mean_rank).toEqual({ A: 1.5, B: 3, C: 1.5 });
    expect(r.pairwise.AB).toEqual({ x: 'A', y: 'B', x_ahead: 2, y_ahead: 0 });
    expect(r.pairwise.AC).toEqual({ x: 'A', y: 'C', x_ahead: 1, y_ahead: 1 });
    // 模型只有 AB、BC 两个一致结论：AB 与人一致（A），BC 与人相反（人把 C 排在 B 前面）。
    expect(r.agreement).toMatchObject({ compared: 2, agreed: 1, rate: 0.5 });
  });

  it('排序写错时说明原因；没填的点子单独列出', () => {
    expect(() => scoreBlind(key, { p1: { ranking: ['剧本-1', '剧本-9', '剧本-3'] } })).toThrow('不存在的文件：剧本-9');
    expect(() => scoreBlind(key, { p1: { ranking: ['剧本-1', '剧本-1', '剧本-3'] } })).toThrow('重复');
    expect(() => scoreBlind(key, { p1: { ranking: ['剧本-1', '剧本-3'] } })).toThrow('缺少：剧本-2');
    expect(() => scoreBlind(key, { p9: { ranking: [] } })).toThrow('p9 不在本次实验里');
    expect(scoreBlind(key, { p1: { ranking: [] } }).unranked).toEqual(['p1', 'p2']);
  });
});

describe('soulreel experiment / eval', () => {
  const W = ['--world', 'mini', '--mock'];
  const expDir = (root: string, run = 'r1') => path.join(root, 'experiments/runs', run);
  const calls = (root: string, run = 'r1') => fs.readFileSync(path.join(expDir(root, run), 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { tag: string });

  it('过关：--mock 下 experiment --premises 2 --auto 跑通并生成报告；重跑不再调用模型', async () => {
    const root = tempRoot();
    const r = await cli(root, ['experiment', ...W, '--premises', '2', '--auto']);
    expect(r.code, r.err).toBe(0);
    const dir = expDir(root);
    const report = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')) as ExperimentReport;
    expect(Object.keys(report.premises)).toEqual(['p1', 'p2']);
    expect(report.lines).toEqual(['A', 'B', 'C']);
    for (const p of Object.values(report.premises)) {
      expect(p.judge.verdicts).toHaveLength(6);
      expect(p.judge.pairs.map((x) => x.pair)).toEqual(['AB', 'AC', 'BC']);
      for (const l of ['A', 'B', 'C'] as const) expect(p.lines[l]!.script_chars).toBeGreaterThan(0);
      expect(p.staging!.leaks).toBe(0);
      expect(p.staging!.leak_checks).toBeGreaterThan(0);
    }
    const md = fs.readFileSync(path.join(dir, 'report.md'), 'utf8');
    expect(md).toContain('只计正反一致的结论');
    expect(md).toContain('原始胜场');
    expect(md).toContain('分维度胜场');
    expect(md).toContain('泄露 0 条');
    // 三条线共用同一轮打磨：每条线都有且只有一轮批评与改写。
    const tags = calls(root).map((c) => c.tag);
    for (const pid of ['p1', 'p2'])
      for (const l of ['A', 'B', 'C']) expect(tags.filter((t) => t.startsWith(`${pid}/${l}/polish/`))).toEqual([`${pid}/${l}/polish/critique-1`, `${pid}/${l}/polish/rewrite-1`]);
    expect(tags.every((t) => /^(premise\/|p[12]\/)/.test(t))).toBe(true);
    const manifest = RunManifestSchema.parse(YAML.parse(fs.readFileSync(path.join(dir, 'run.yaml'), 'utf8')));
    expect(manifest.kind).toBe('experiment');
    expect(manifest.auto_skipped).toEqual(['premise_pick', 'outline_approve']);
    // 盲评包：匿名稿在 blind/，答案在 blind/ 之外
    const blindFiles = listFiles(path.join(dir, 'blind'));
    expect(blindFiles.filter((f) => f.endsWith('.md')).sort()).toEqual(['p1/剧本-1.md', 'p1/剧本-2.md', 'p1/剧本-3.md', 'p2/剧本-1.md', 'p2/剧本-2.md', 'p2/剧本-3.md'].map((f) => f.split('/').join(path.sep)));
    for (const f of blindFiles) expect(fs.readFileSync(path.join(dir, 'blind', f), 'utf8')).not.toMatch(/剧本-\d+:\s*[ABC]\b/);
    const key = YAML.parse(fs.readFileSync(path.join(dir, 'blind-key.yaml'), 'utf8'));
    expect(Object.values(key.p1).sort()).toEqual(['A', 'B', 'C']);

    const n = calls(root).length;
    const again = await cli(root, ['experiment', ...W, '--premises', '2', '--auto']);
    expect(again.code, again.err).toBe(0);
    expect(calls(root).length).toBe(n);
    expect(YAML.parse(fs.readFileSync(path.join(dir, 'blind-key.yaml'), 'utf8'))).toEqual(key);

    // eval report 从产物重新汇总，结果与实验结束时一致
    const rep = await cli(root, ['eval', 'report', '--run', 'r1']);
    expect(rep.code, rep.err).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'))).toEqual(report);
  });

  it('评审正反不一致时报告记为平局', async () => {
    const root = tempRoot();
    const fx = path.join(root, 'fixtures.yaml');
    const j = (overall: string) => ({ premise: '甲', character: '甲', escalation: '甲', funny: '甲', ending: '甲', continuity: '平', overall, margin: 'slight', reason: '前面那版好' });
    fs.writeFileSync(fx, YAML.stringify({ 'p1/judge/AB-1': j('甲'), 'p1/judge/AB-2': j('甲') }));
    const r = await cli(root, ['experiment', ...W, '--premises', '1', '--lines', 'A,B', '--auto'], { SOULREEL_MOCK_FIXTURES: fx });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('AB 正反不一致');
    const report = JSON.parse(fs.readFileSync(path.join(expDir(root), 'report.json'), 'utf8')) as ExperimentReport;
    expect(report.totals.raw_wins).toEqual({ A: 1, B: 1, 平: 0 });
    expect(report.totals.consistent_wins).toEqual({ A: 0, B: 0, 平: 1 });
    expect(fs.readFileSync(path.join(expDir(root), 'report.md'), 'utf8')).toContain('平（正反不一致）');
  });

  it('不加 --auto：数字形式的 --premises 只出候选并停下；指定点子文件后停在大纲确认，加 --auto 才继续', async () => {
    const root = tempRoot();
    const r = await cli(root, ['experiment', ...W, '--premises', '1', '--lines', 'A,B']);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('--premises <文件>');
    expect(fs.existsSync(path.join(expDir(root), 'p1'))).toBe(false);

    const cands = YAML.parse(fs.readFileSync(path.join(expDir(root), 'premises.yaml'), 'utf8'));
    const list = Array.isArray(cands) ? cands : cands.candidates;
    const { score: _s, scores: _sc, critic_note: _n, duplicate_of: _d, ...p } = list[1];
    const file = path.join(root, 'picked.yaml');
    fs.writeFileSync(file, YAML.stringify([p]));
    const r2 = await cli(root, ['experiment', ...W, '--premises', 'picked.yaml', '--lines', 'A,B', '--run', 'r2']);
    expect(r2.code, r2.err).toBe(0);
    expect(r2.out).toContain('加 --auto 重跑');
    expect(fs.existsSync(path.join(expDir(root, 'r2'), 'p1/outline.yaml'))).toBe(true);
    expect(fs.existsSync(path.join(expDir(root, 'r2'), 'p1/A'))).toBe(false);
    const r3 = await cli(root, ['experiment', ...W, '--premises', 'picked.yaml', '--lines', 'A,B', '--run', 'r2', '--auto']);
    expect(r3.code, r3.err).toBe(0);
    const m = RunManifestSchema.parse(YAML.parse(fs.readFileSync(path.join(expDir(root, 'r2'), 'run.yaml'), 'utf8')));
    expect(m.checkpoints.premise_pick).toMatchObject({ mode: 'human', value: 'picked.yaml' });
    expect(m.auto_skipped).toEqual(['outline_approve']);
    expect(YAML.parse(fs.readFileSync(path.join(expDir(root, 'r2'), 'p1/premise.yaml'), 'utf8')).id).toBe(p.id);
  });

  it('参数检查：--lines 只能由 A、B、C 组成；换线要另开运行', async () => {
    const root = tempRoot();
    expect((await cli(root, ['experiment', ...W, '--lines', 'A,D'])).code).toBe(2);
    await cli(root, ['experiment', ...W, '--premises', '1', '--lines', 'A,B', '--auto']);
    const r = await cli(root, ['experiment', ...W, '--premises', '1', '--lines', 'A,C', '--auto']);
    expect(r.code).toBe(2);
    expect(r.err).toContain('另开一个 --run');
  });

  it('请求与 token 上限按"点子数 × 线数"放大，单集的上限放不下的实验也能跑完', async () => {
    const root = tempRoot();
    const cfg = YAML.parse(fs.readFileSync(path.join(REPO, 'soulreel.config.example.yaml'), 'utf8'));
    cfg.budget.max_requests_per_run = 40; // 一集够用；1 个点子 × 3 条线约 70 次请求
    fs.writeFileSync(path.join(root, 'soulreel.config.yaml'), YAML.stringify(cfg));
    const r = await cli(root, ['experiment', ...W, '--premises', '1', '--auto']);
    expect(r.code, r.err).toBe(0);
    expect(calls(root).length).toBeGreaterThan(40);
  });

  it('eval blind：没填排序时提示；填好后对照答案出结果；--file 可指定别的排序文件；写错时以非零码退出', async () => {
    const root = tempRoot();
    await cli(root, ['experiment', ...W, '--premises', '1', '--lines', 'A,B', '--auto']);
    const dir = expDir(root);
    const empty = await cli(root, ['eval', 'blind', '--run', 'r1']);
    expect(empty.code).toBe(1);
    expect(empty.out).toContain('还没有填任何排序');

    const key = YAML.parse(fs.readFileSync(path.join(dir, 'blind-key.yaml'), 'utf8')).p1 as Record<string, string>;
    const anonOf = (line: string) => Object.keys(key).find((k) => key[k] === line)!;
    fs.writeFileSync(path.join(dir, 'blind/ranking.yaml'), YAML.stringify({ p1: { ranking: [anonOf('B'), anonOf('A')], notes: 'B 更紧' } }));
    const ok = await cli(root, ['eval', 'blind', '--run', 'r1']);
    expect(ok.code, ok.err).toBe(0);
    expect(ok.out).toContain('p1：B > A');
    expect(ok.out).toMatch(/一致程度：\d\/1/);
    expect(YAML.parse(fs.readFileSync(path.join(dir, 'blind-result.yaml'), 'utf8')).first_place).toEqual({ A: 0, B: 1 });

    const other = path.join(root, 'mine.yaml');
    fs.writeFileSync(other, YAML.stringify({ p1: { ranking: [anonOf('A'), anonOf('B')] } }));
    const viaFile = await cli(root, ['eval', 'blind', '--run', 'r1', '--file', 'mine.yaml']);
    expect(viaFile.code, viaFile.err).toBe(0);
    expect(viaFile.out).toContain('p1：A > B');

    fs.writeFileSync(other, YAML.stringify({ p1: { ranking: ['剧本-7'] } }));
    const bad = await cli(root, ['eval', 'blind', '--run', 'r1', '--file', 'mine.yaml']);
    expect(bad.code).toBe(1);
    expect(bad.err).toContain('不存在的文件：剧本-7');

    expect((await cli(root, ['eval', 'report', '--run', 'nope'])).code).toBe(2);
  });
});
