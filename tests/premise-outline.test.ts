import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import { OutlineOutputSchema, PremiseCandidatesSchema, PremiseSchema, type Premise } from '../src/contracts/index.ts';
import { checkOutline, outlineStage } from '../src/stages/outline.ts';
import { generatePremises, makeSeeds, rankCandidates, selectPremise } from '../src/stages/premise.ts';
import { similarity } from '../src/stages/similarity.ts';
import { createMemoryStore } from '../src/store/index.ts';
import { FIXTURES, REPO } from './helpers/io.ts';
import { mockClient } from './helpers/llm.ts';
import { poc, pocLlm } from './helpers/poc.ts';

const PILOT = path.join(REPO, 'worlds/lighthouse-bistro');
const pilot = loadBible(PILOT);
const mini = loadBible(path.join(FIXTURES, 'worlds/mini'));

const REF: Premise = PremiseSchema.parse({
  id: 'p07',
  seed: { flaw_of: 'captain_hu', engine_ids: ['front_back_gap'] },
  logline: '评审暗访当天锅炉阀门断了，老胡舍不得花钱，让阿噗用打气筒顶着。',
  trigger: '减压阀裂了',
  wants: { captain_hu: '不花钱' },
  escalation: '泡沫倒灌 → 推销员被当成评审 → 总喷发',
  ending: '推销员落荒而逃',
  guests: [{ id: 'raincoat_salesman', name: '灰雨衣推销员', persona: '推销员', secret: '走错门' }],
});

describe('设定文本与 POC 一致', () => {
  it('完整设定与角色常识逐字相同', async () => {
    const b = (await poc('bible')).loadBible(PILOT);
    expect(pilot.full).toBe(b.full);
    expect(pilot.worldCommon).toBe(b.worldCommon);
    for (const id of pilot.castIds) expect(pilot.castFile(pilot.cast[id]!)).toBe(b.castFile(b.cast[id]));
  });
});

describe('点子', () => {
  it('出题种子与 POC 的确定性组合相同', async () => {
    const pb = (await poc('bible')).loadBible(PILOT);
    expect(makeSeeds(pilot, 8)).toEqual((await poc('pipeline')).makeSeeds(pb, 8));
  });

  it('提示词与 POC 原样一致', async () => {
    const pb = (await poc('bible')).loadBible(PILOT);
    const seeds = makeSeeds(pilot, 8);
    const fake = seeds.map((s, i) => ({ id: `p0${i + 1}`, seed: s, logline: `点子 ${i}`, trigger: 't', wants: {}, escalation: 'e', ending: 'x', guests: [] }));
    const ranking = { ranking: fake.map((p) => ({ id: p.id, fresh: 3, world_fit: 3, escalation: 3, funny: 3, note: '' })), best_id: 'p01' };
    const { llm, seen } = pocLlm([fake, ranking]);
    await (await poc('pipeline')).premiseStage({ llm, bible: pb, n: 8, used: [] });

    const ours = mockClient({ 'premise/generate': fake, 'premise/rank': ranking });
    await generatePremises({ llm: ours, store: createMemoryStore(), bible: pilot, n: 8 });
    const calls = ours.backend.calls;
    expect(calls.map((c) => [c.role, c.system, c.prompt])).toEqual(seen.map((c) => [c.role, c.system, c.prompt]));
  });

  it('排序由代码按四项分数之和计算，不采用模型自己填的首选；与已播记录雷同的排到最后', () => {
    const ps = ['甲', '乙', '丙'].map((x, i) => ({ ...REF, id: `p${i}`, logline: `${x}：完全不同的第${i}个点子，讲的是别的事情` }));
    ps[2]!.logline = REF.logline;
    const bible = { ...pilot, log: { schema_version: '0.4' as const, episodes: [{ id: 'ep01', title: 't', logline: REF.logline, core_gag: '', engine_ids: [], gags_used: [], guests: [] }] } };
    const ranked = rankCandidates(
      ps,
      {
        ranking: [
          { id: 'p0', fresh: 2, world_fit: 2, escalation: 2, funny: 2, note: 'a' },
          { id: 'p1', fresh: 4, world_fit: 4, escalation: 4, funny: 4, note: 'b' },
          { id: 'p2', fresh: 5, world_fit: 5, escalation: 5, funny: 5, note: 'c' },
        ],
        best_id: 'p0',
      },
      bible,
    );
    expect(ranked.map((c) => [c.id, c.score, c.duplicate_of])).toEqual([
      ['p1', 16, undefined],
      ['p0', 8, undefined],
      ['p2', 20, 'ep01'],
    ]);
    expect(selectPremise(ranked, { auto: true })!.premise.id).toBe('p1');
    expect(selectPremise(ranked, { pick: 'p2' })!.warning).toContain('ep01');
    expect(selectPremise(ranked, {})).toBeUndefined();
    expect(() => selectPremise(ranked, { pick: 'p9' })).toThrow('p1、p0、p2');
    expect(() => selectPremise([ranked[2]!], { auto: true })).toThrow('雷同');
  });

  it('文本相似度：相同为 1，无关文本很低', () => {
    expect(similarity('锅炉阀门断了', '锅炉阀门断了')).toBe(1);
    expect(similarity(REF.logline, '点唱机的发条断在求婚前一小时，老周以为是新曲目')).toBeLessThan(0.2);
  });

  it('假模型下生成合法的 premises.yaml；种子里的角色或引擎不存在时修复重试', async () => {
    const store = createMemoryStore();
    const llm = mockClient();
    const cands = await generatePremises({ llm, store, bible: mini, n: 4 });
    expect(PremiseCandidatesSchema.parse(cands)).toHaveLength(4);
    expect(store.exists('premises.yaml')).toBe(true);
    // 再跑一次不再调用模型
    await generatePremises({ llm, store, bible: mini, n: 4 });
    expect(llm.backend.calls).toHaveLength(2);

    const bad = [{ id: 'p01', seed: { flaw_of: 'nobody', engine_ids: ['snowball_secret'] }, logline: 'l', trigger: 't', escalation: 'e', ending: 'x' }];
    const good = bad.map((p) => ({ ...p, seed: { ...p.seed, flaw_of: 'aa' } }));
    const llm2 = mockClient({ 'premise/generate': { responses: [bad, good] } });
    await generatePremises({ llm: llm2, store: createMemoryStore(), bible: mini, n: 1 });
    expect(llm2.backend.calls.map((c) => c.tag)).toEqual(['premise/generate', 'premise/generate#repair', 'premise/rank']);
    expect(llm2.backend.calls[1]!.prompt).toContain('nobody');
  });
});

describe('大纲', () => {
  const draft = () =>
    OutlineOutputSchema.parse({
      title: 't',
      guests: [],
      initial_state: { positions: { aa: 'room', bb: 'yard' } },
      scenes: ['s01', 's02', 's03'].map((id) => ({ id, structure_id: 'setup', location: 'room', positions: { aa: 'room' }, purpose: 'p', change: 'c' })),
      ending: { payoff: 'p', reset: 'r' },
    });

  it('结构校验：场数范围、地点与角色 id、骨架 id', () => {
    expect(() => checkOutline(mini, draft())).not.toThrow();
    const few = draft();
    few.scenes.pop();
    few.scenes.pop();
    expect(() => checkOutline(mini, few)).toThrow('场数必须在 3～4 之间');
    const loc = draft();
    loc.scenes[1]!.location = 'moon';
    expect(() => checkOutline(mini, loc)).toThrow('s02 的 location "moon"');
    const who = draft();
    who.scenes[0]!.positions.zz = 'room';
    expect(() => checkOutline(mini, who)).toThrow('未知角色 id "zz"');
    const st = draft();
    st.scenes[0]!.structure_id = 'climax';
    expect(() => checkOutline(mini, st)).toThrow('structure_id "climax"');
    const off = draft();
    off.scenes[0]!.positions.aa = 'offstage';
    expect(() => checkOutline(mini, off)).not.toThrow();
  });

  it('提示词与 POC 原样一致（草稿、批评、修订）', async () => {
    const pb = (await poc('bible')).loadBible(PILOT);
    const o = {
      title: 't',
      guests: REF.guests,
      initial_state: { time: '', positions: { captain_hu: 'bistro_hall' }, props: {}, facts: [] },
      scenes: Array.from({ length: 6 }, (_, i) => ({
        id: `s0${i + 1}`,
        structure_id: 'setup',
        location: 'bistro_hall',
        time: '',
        positions: { captain_hu: 'bistro_hall' },
        purpose: 'p',
        change: 'c',
        goals: {},
        info_gap: [],
        must_happen: [],
        must_not: [],
        gags: [],
      })),
      ending: { payoff: 'p', reset: 'r' },
    };
    const crit = { verdict: 'revise', issues: [{ scene_id: 's01', issue: 'i', suggest: 's' }] };
    const { llm, seen } = pocLlm([o, crit, o]);
    const { schema_version: _v, ...premiseNoVersion } = REF;
    await (await poc('pipeline')).outlineStage({ llm, bible: pb, premise: premiseNoVersion, tag: 'x' });
    const ours = mockClient({ 'outline/draft': o, 'outline/critique': crit, 'outline/revise': o });
    await outlineStage({ llm: ours, store: createMemoryStore(), bible: pilot, premise: REF, episodeId: 'ep02' });
    expect(ours.backend.calls.map((c) => [c.role, c.system, c.prompt])).toEqual(seen.map((c) => [c.role, c.system, c.prompt]));
  });

  it('批评判"需要修改"时修订一次且只修订一次；判"通过"时不修订', async () => {
    const premise = PremiseSchema.parse({ ...REF, seed: { flaw_of: 'aa', engine_ids: ['snowball_secret'] }, guests: [] });
    const store = createMemoryStore();
    const llm = mockClient();
    const r = await outlineStage({ llm, store, bible: mini, premise, episodeId: 'ep01' });
    expect(r.revised).toBe(true);
    expect(llm.backend.calls.map((c) => c.tag)).toEqual(['outline/draft', 'outline/critique', 'outline/revise']);
    expect(r.outline).toMatchObject({ schema_version: '0.4', episode_id: 'ep01', premise_id: 'p07' });
    expect(r.outline.title).toContain('修订版');
    for (const f of ['outline-draft.yaml', 'outline-critique.yaml', 'outline.yaml']) expect(store.exists(f)).toBe(true);
    await outlineStage({ llm, store, bible: mini, premise, episodeId: 'ep01' });
    expect(llm.backend.calls).toHaveLength(3);

    const llm2 = mockClient({ 'outline/critique': { verdict: 'pass', issues: [] } });
    const r2 = await outlineStage({ llm: llm2, store: createMemoryStore(), bible: mini, premise, episodeId: 'ep01' });
    expect(r2.revised).toBe(false);
    expect(llm2.backend.calls.map((c) => c.tag)).toEqual(['outline/draft', 'outline/critique']);
  });

  it('大纲没写客串时沿用点子里的客串', async () => {
    const premise = PremiseSchema.parse({ ...REF, seed: { flaw_of: 'aa', engine_ids: ['snowball_secret'] }, guests: [{ id: 'gg', name: '客', persona: '', secret: '' }] });
    const llm = mockClient({ 'outline/critique': { verdict: 'pass', issues: [] } });
    const r = await outlineStage({ llm, store: createMemoryStore(), bible: mini, premise, episodeId: 'ep01' });
    expect(r.outline.guests.map((g) => g.id)).toEqual(['gg']);
  });
});
