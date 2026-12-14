import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import { CritiqueSchema, OutlineSchema, PremiseSchema, RubricSchema, ScriptSchema, type Rubric } from '../src/contracts/index.ts';
import { continuityCheck } from '../src/stages/continuity.ts';
import { LengthError, polishStage } from '../src/stages/polish.ts';
import { countChars, nameBook, parseScriptMd } from '../src/stages/script-format.ts';
import { createMemoryStore } from '../src/store/index.ts';
import { REPO, FIXTURES, cli, tempRoot } from './helpers/io.ts';
import { mockClient } from './helpers/llm.ts';
import { poc, pocLlm } from './helpers/poc.ts';

const PILOT = path.join(REPO, 'worlds/lighthouse-bistro');
const pilot = loadBible(PILOT);
const mini = loadBible(path.join(FIXTURES, 'worlds/mini'));
const rubric: Rubric = RubricSchema.parse(YAML.parse(fs.readFileSync(path.join(REPO, 'eval/rubric.yaml'), 'utf8')));
const premise = PremiseSchema.parse(YAML.parse(fs.readFileSync(path.join(PILOT, 'episodes/ep01/premise.yaml'), 'utf8')));
const miniPremise = PremiseSchema.parse({ ...premise, seed: { flaw_of: 'aa', engine_ids: ['snowball_secret'] }, guests: [] });
const META = { worldId: 'w', episodeId: 'ep01', runId: 'r1' };

const miniDraft = (extra = '') => `# 小屋的钟

## 第 1 场　小屋　清晨

钟停了。

**甲哥**：小乙，去把钟修好。

**阿乙**（立正）：遵命！${extra}

## 第 2 场　院子　中午

**阿乙**：钟在井里洗澡。

## 第 3 场　小屋　傍晚

钟又响了。
`;

describe('代码连续性检查', () => {
  const names = nameBook(mini, []);
  it('合法的稿子没有错误', () => {
    expect(continuityCheck(parseScriptMd(miniDraft(), names), names, mini, [])).toEqual([]);
  });
  it('未知的说话人、不存在的地点、大纲里没安排出场的人', () => {
    const md = miniDraft().replace('## 第 2 场　院子', '## 第 2 场　月球').replace('**阿乙**：钟在井里', '**路人**：钟在井里') + '\n**三人**：齐声叹气。\n';
    const outline = OutlineSchema.parse({
      schema_version: '0.4',
      episode_id: 'ep01',
      title: 't',
      premise_id: 'p1',
      initial_state: { positions: {} },
      scenes: ['s01', 's02', 's03'].map((id) => ({ id, structure_id: 'setup', location: 'room', positions: { aa: 'room' }, purpose: 'p', change: 'c' })),
      ending: { payoff: 'p', reset: 'r' },
    });
    const errs = continuityCheck(parseScriptMd(md, names), names, mini, [], outline);
    expect(errs).toEqual([
      { scene_id: 's01', issue: '第 1 场：阿乙说了话，但大纲里这一场没有安排他出场' },
      { scene_id: 's02', issue: '第 2 场的地点"月球"不在设定里' },
      { scene_id: 's02', issue: '第 2 场：说话的人"路人"不是本集的角色或客串' },
    ]);
    const short = { ...outline, scenes: outline.scenes.slice(0, 2) };
    expect(continuityCheck(parseScriptMd(miniDraft(), names), names, mini, [], short)[0]!.issue).toContain('场次对不上');
  });
});

describe('打磨', () => {
  it('批评与改写的提示词与 POC 原样一致（评分表取 POC 的六个维度时）', async () => {
    const pb = (await poc('bible')).loadBible(PILOT);
    const draft = fs.readFileSync(path.join(REPO, 'experiments/poc/runs/poc1/p1/A/draft.md'), 'utf8');
    const crit = { scores: { premise: 3, character: 3, escalation: 3, funny: 3, ending: 3, continuity: 3 }, continuity_errors: [{ scene: '第2场', issue: 'x' }], notes: [{ scene: '第1场', issue: 'y', suggest: 'z' }] };
    const { llm, seen } = pocLlm([crit, '# 定稿\n\n## 第 1 场　一楼灯塔餐吧大厅　夜\n\n**老胡**：好。']);
    const { schema_version: _v, ...p } = premise;
    await (await poc('pipeline')).polish({ llm, bible: pb, premise: p, draft, tag: 'x' });
    const six = { ...rubric, dimensions: rubric.dimensions.filter((d) => d.id !== 'producible') };
    const ours = mockClient({ 'polish/critique-1': crit, 'polish/rewrite-1': '# 定稿\n\n## 第 1 场　一楼灯塔餐吧大厅　夜\n\n**老胡**：好。' });
    const store = createMemoryStore();
    store.writeText('draft-1.md', draft);
    await polishStage({ llm: ours, store, bible: pilot, rubric: six, premise, strategy: 'direct', maxRounds: 1, tolerance: 0.1, meta: META });
    expect(ours.backend.calls.map((c) => [c.role, c.system, c.prompt])).toEqual(seen.map((c) => [c.role, c.system, c.prompt]));
  });

  it('按完整评分表批评；产出合法的 script.md 与 script.json，meta 只写"连接名/模型名"；重跑不再调用模型', async () => {
    const store = createMemoryStore();
    store.writeText('draft-1.md', miniDraft());
    const llm = mockClient();
    const r = await polishStage({ llm, store, bible: mini, rubric, premise: miniPremise, strategy: 'direct', maxRounds: 1, tolerance: 0.1, meta: META });
    expect(llm.backend.calls.map((c) => c.tag)).toEqual(['polish/critique-1', 'polish/rewrite-1']);
    expect(llm.backend.calls[0]!.prompt).toContain('producible（可拍性）');
    const critique = CritiqueSchema.parse(YAML.parse(store.readText('critique-1.yaml')!));
    expect(Object.keys(critique.scores)).toEqual(rubric.dimensions.map((d) => d.id));
    const script = ScriptSchema.parse(JSON.parse(store.readText('script.json')!));
    expect(script.meta).toEqual({ run_id: 'r1', scene_strategy: 'direct', models: Object.fromEntries(Object.keys(llm.models()).map((k) => [k, 'mock/mock'])) });
    expect(script.scenes.map((s) => s.location)).toEqual(['room', 'yard', 'room']);
    expect(r.markdown).toBe(store.readText('script.md'));
    expect(r.compressed).toBe(false);
    const again = mockClient();
    await polishStage({ llm: again, store, bible: mini, rubric, premise: miniPremise, strategy: 'direct', maxRounds: 1, tolerance: 0.1, meta: META });
    expect(again.backend.calls).toHaveLength(0);
  });

  it('轮数由配置决定；每轮的草稿与批评都留档；分数不作为停止条件', async () => {
    const store = createMemoryStore();
    store.writeText('draft-1.md', miniDraft());
    const allFives = { scores: Object.fromEntries(rubric.dimensions.map((d) => [d.id, 5])), continuity_errors: [], notes: [] };
    const llm = mockClient({ 'polish/critique-1': allFives, 'polish/critique-2': allFives });
    await polishStage({ llm, store, bible: mini, rubric, premise: miniPremise, strategy: 'direct', maxRounds: 2, tolerance: 0.1, meta: META });
    expect(llm.backend.calls.map((c) => c.tag)).toEqual(['polish/critique-1', 'polish/rewrite-1', 'polish/critique-2', 'polish/rewrite-2']);
    for (const f of ['critique-1.yaml', 'draft-2.md', 'critique-2.yaml', 'draft-3.md']) expect(store.exists(f)).toBe(true);
    expect(CritiqueSchema.parse(YAML.parse(store.readText('critique-1.yaml')!)).verdict).toBe('pass');
  });

  it('代码查出的穿帮写进批评并交给改写', async () => {
    const store = createMemoryStore();
    store.writeText('draft-1.md', miniDraft().replace('**阿乙**：钟在井里', '**路人**：钟在井里'));
    const llm = mockClient();
    await polishStage({ llm, store, bible: mini, rubric, premise: miniPremise, strategy: 'direct', maxRounds: 1, tolerance: 0.1, meta: META });
    const c = CritiqueSchema.parse(YAML.parse(store.readText('critique-1.yaml')!));
    expect(c.continuity_errors[0]).toMatchObject({ source: 'code', scene_id: 's02' });
    expect(llm.backend.calls[1]!.prompt).toContain('说话的人\\"路人\\"不是本集的角色或客串');
  });

  it('改写后超出字数上限：追加一次只压缩不改事实的改写，压缩成功则正常产出', async () => {
    const long = miniDraft('。'.repeat(1) + '这句台词拖得很长'.repeat(200));
    const store = createMemoryStore();
    store.writeText('draft-1.md', miniDraft());
    const llm = mockClient({ 'polish/rewrite-1': long });
    const r = await polishStage({ llm, store, bible: mini, rubric, premise: miniPremise, strategy: 'direct', maxRounds: 1, tolerance: 0.1, meta: META });
    expect(llm.backend.calls.map((c) => c.tag)).toEqual(['polish/critique-1', 'polish/rewrite-1', 'polish/compress']);
    expect(llm.backend.calls[2]!.prompt).toContain('不改变任何已经发生的事实');
    expect(r.compressed).toBe(true);
    expect(r.length.ok).toBe(true);
    expect(countChars(store.readText('script.md')!)).toBeLessThanOrEqual(1320);
  });

  it('压缩后仍超长：抛出写明原因的错误，不产出定稿', async () => {
    const long = miniDraft('这句台词拖得很长'.repeat(200));
    const store = createMemoryStore();
    store.writeText('draft-1.md', miniDraft());
    const llm = mockClient({ 'polish/rewrite-1': long, 'polish/compress': long });
    const err = await polishStage({ llm, store, bible: mini, rubric, premise: miniPremise, strategy: 'direct', maxRounds: 1, tolerance: 0.1, meta: META }).catch((e) => e);
    expect(err).toBeInstanceOf(LengthError);
    expect(err.message).toContain('上限 1320');
    expect(err.message).toContain('compress.md');
    expect(store.exists('script.md')).toBe(false);
  });
});

describe('polish 命令', () => {
  const W = ['--world', 'mini', '--mock'];
  const runDir = (root: string) => path.join(root, 'worlds/mini/episodes/ep01/runs/r1');
  const prepare = async (root: string) => {
    await cli(root, ['premise', ...W, '--auto']);
    await cli(root, ['outline', ...W, '--approve']);
    await cli(root, ['write', ...W]);
  };

  it('--mock 下产出合法的成稿并提示签收命令', async () => {
    const root = tempRoot();
    await prepare(root);
    const r = await cli(root, ['polish', ...W]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('soulreel accept --world mini --episode ep01 --run r1');
    const script = ScriptSchema.parse(JSON.parse(fs.readFileSync(path.join(runDir(root), 'script.json'), 'utf8')));
    expect(script.meta.scene_strategy).toBe('writer');
    expect(script.scenes.map((s) => s.id)).toEqual(['s01', 's02', 's03']);
  });

  it('超长稿：压缩后仍超长时以非零码退出并说明原因；手改压缩稿后重跑可以完成', async () => {
    const root = tempRoot();
    await prepare(root);
    const long = '# 长\n\n## 第 1 场　小屋　夜\n\n' + '**阿乙**：这句台词拖得很长。\n\n'.repeat(150);
    const fx = path.join(root, 'fixtures.yaml');
    fs.writeFileSync(fx, YAML.stringify({ 'polish/rewrite-1': long, 'polish/compress': long }));
    const r = await cli(root, ['polish', ...W], { SOULREEL_MOCK_FIXTURES: fx });
    expect(r.code).toBe(1);
    expect(r.err).toContain('定稿超出字数上限');
    expect(r.err).toContain('压缩后仍有');
    expect(fs.existsSync(path.join(runDir(root), 'script.md'))).toBe(false);
    const calls = fs.readFileSync(path.join(runDir(root), 'calls.jsonl'), 'utf8');
    expect(calls).toContain('"polish/compress"');
    fs.writeFileSync(path.join(runDir(root), 'compress.md'), '# 短\n\n## 第 1 场　小屋　夜\n\n**阿乙**：短了。\n');
    const again = await cli(root, ['polish', ...W], { SOULREEL_MOCK_FIXTURES: fx });
    expect(again.code, again.err).toBe(0);
    expect(fs.readFileSync(path.join(runDir(root), 'script.md'), 'utf8')).toContain('短了');
  });
});
