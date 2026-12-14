// 场戏引擎（staged / mixed 写法）。
// 第一部分是知情不变量：纯函数，不调用模型，直接对 characterContext 拼出的上下文做断言。不得删除或放宽。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import {
  AuditFileSchema,
  OFFSTAGE,
  OutlineSchema,
  StageEventSchema,
  StagingProgressSchema,
  type Outline,
  type StageEvent,
  type WorldState,
} from '../src/contracts/index.ts';
import { SCRIBE_CUT_RULE, SM_PROTOCOL, SPLIT_MOVE_ATTEMPT_NOTE, describeEvent, smSystem } from '../src/prompts/staging.ts';
import {
  AUDIT_FILE,
  STAGING_FILE,
  StagingStepError,
  applyChanges,
  auditContext,
  characterContext,
  eventsFile,
  forbiddenFor,
  runStagedScene,
  stageNames,
  viewFor,
  writeStaged,
} from '../src/staging/index.ts';
import { DRAFT_FILE, sceneFile } from '../src/stages/write.ts';
import { perSceneBudget } from '../src/prompts/write.ts';
import { createMemoryStore } from '../src/store/index.ts';
import { REPO, cli, tempRoot } from './helpers/io.ts';
import { mockClient } from './helpers/llm.ts';
import { poc, pocLlm } from './helpers/poc.ts';

const PILOT = path.join(REPO, 'worlds/lighthouse-bistro');
const bible = loadBible(PILOT);
const HALL = 'bistro_hall';
const KITCHEN = 'galley_kitchen';
const DECK = 'lantern_deck';

// ---------------------------------------------------------------------------
// 知情不变量
// ---------------------------------------------------------------------------

const guests = [{ id: 'xiao_mei', name: '小梅', persona: '路过的邮差', secret: '她其实是来收账的' }];
const invOutline: Outline = OutlineSchema.parse({
  schema_version: '0.4',
  episode_id: 'ep09',
  title: '知情测试',
  premise_id: 'p1',
  guests,
  initial_state: { positions: {} },
  scenes: [{ id: 's01', structure_id: 'setup', location: HALL, time: '傍晚', positions: {}, purpose: 'p', change: 'c' }],
  ending: { payoff: 'p', reset: 'r' },
});
const names = stageNames(bible, guests);

// 事件发生时的位置快照：老周离开大厅之前 / 之后。
const P1 = { captain_hu: HALL, apu: HALL, old_zhou: HALL, chef_lin: KITCHEN, xiao_mei: OFFSTAGE };
const P2 = { ...P1, old_zhou: DECK };

const T = {
  huThought: '老胡心里盘算着把灯油汤卖出天价',
  huCue: '场务提示：逼老胡当众夸下海口',
  huLine1: '今天的特价是灯油汤谁喝谁长寿',
  huLine2: '老周一走我就把他那桌的账翻倍',
  apuThought: '阿噗心想汤勺藏好了就不用洗碗',
  apuCue: '场务提示：阿噗偷偷交代汤勺的下落',
  apuAction: '阿噗踮着脚凑到老胡耳边',
  whisper: '老板我把所有汤勺都藏进灯罩里了',
  cover: '阿噗凑到老胡耳边嘀嘀咕咕',
  linThought: '林胡椒心想这锅炉今天非炸不可',
  linCue: '场务提示：让林胡椒对锅炉动手',
  linAction: '林胡椒用锅铲一下下猛敲压力表',
  linLine: '后厨的锅炉压力表又在乱跳了',
  truth: '阀门被抹布堵死导致锅炉过压喷汽',
  seenKitchen: '锅炉轰地喷出一大团白汽压力表指针乱转',
  seenHall: '地板下面传来一声闷响汤碗都跳了一下',
  zhouThought: '老周心想再不走就要被拉去洗碗了',
  zhouLine: '我上去透透气顺便看看灯塔',
  seenDeck: `传声筒里传来林胡椒的喊声：“后厨的锅炉压力表又在乱跳了”`,
  seenOffstage: '外面的人听见了所有秘密消息',
  injectTruth: '传声筒把后厨的声音传上了灯塔平台',
  factMoney: '账上只剩三枚银币这件事只有老胡知道',
  factSpoon: '汤勺全藏在灯罩里这件事',
};

let seq = 0;
const ev = (e: Omit<StageEvent, 'seq' | 'scene_id'>): StageEvent => StageEventSchema.parse({ ...e, seq: ++seq, scene_id: 's01' });
const events: StageEvent[] = [
  ev({ kind: 'line', actor_id: 'captain_hu', location: HALL, positions: P1, thought: T.huThought, action: '老胡拍着柜台站起来', dialogue: T.huLine1, audience: 'present', cover: '', cue: T.huCue, attempt: null }),
  ev({ kind: 'line', actor_id: 'apu', location: HALL, positions: P1, thought: T.apuThought, action: T.apuAction, dialogue: T.whisper, audience: ['captain_hu'], cover: T.cover, cue: T.apuCue, attempt: null }),
  ev({ kind: 'line', actor_id: 'chef_lin', location: KITCHEN, positions: P1, thought: T.linThought, action: T.linAction, dialogue: T.linLine, audience: 'present', cover: '', cue: T.linCue, attempt: null }),
  ev({ kind: 'attempt', actor_id: 'chef_lin', location: KITCHEN, positions: P1, thought: '堵上了就再也不会漏气了吧', action: '林胡椒把一团抹布塞进阀门', dialogue: '堵上就不漏了谁也别管', audience: 'present', cover: '', cue: '场务提示：林胡椒动手堵阀门', attempt: { summary: '往阀门里塞抹布' } }),
  ev({ kind: 'outcome', actor_id: 'chef_lin', location: KITCHEN, positions: P1, verdict: 'backfire', rule_ids: ['rule_boiler_temper'], truth: T.truth, perceived: { [KITCHEN]: T.seenKitchen, [HALL]: T.seenHall } }),
  ev({ kind: 'line', actor_id: 'old_zhou', location: HALL, positions: P1, thought: T.zhouThought, action: '老周拄着拐杖往楼梯走', dialogue: T.zhouLine, audience: 'present', cover: '', cue: '场务提示：老周找借口开溜', move: { from: HALL, to: DECK }, attempt: null }),
  ev({ kind: 'line', actor_id: 'captain_hu', location: HALL, positions: P2, thought: '老周走远了正好动手脚', action: '老胡翻开账本', dialogue: T.huLine2, audience: 'present', cover: '', cue: '场务提示：老胡趁人不在使坏', attempt: null }),
  ev({ kind: 'inject', location: DECK, positions: P2, truth: T.injectTruth, perceived: { [DECK]: T.seenDeck, [OFFSTAGE]: T.seenOffstage } }),
];
const state: WorldState = {
  positions: { ...P2 },
  props: { lamp: { name: '灯罩', at: HALL, holder: null, state: '塞满了汤勺' } },
  facts: [
    { id: 'f_money', text: T.factMoney, known_by: ['captain_hu'] },
    { id: 'f_spoon', text: T.factSpoon, known_by: ['apu', 'captain_hu'] },
  ],
};
const VIEWERS = ['captain_hu', 'apu', 'old_zhou', 'chef_lin', 'xiao_mei'];
const cueFor = (v: string) => `本回合场务只给${v}的提示`;
const ctx = (v: string) =>
  characterContext({ bible, outline: invOutline, scene: invOutline.scenes[0]!, state, episodeEvents: events, actorId: v, cue: cueFor(v), names });

describe('知情不变量（纯函数）', () => {
  it('1. 别人的心里话不出现在任何其他角色的上下文里', () => {
    for (const e of events.filter((x) => x.thought)) {
      for (const v of VIEWERS) {
        if (v === e.actor_id) expect(ctx(v)).toContain(e.thought!);
        else expect(ctx(v), `${v} 看到了 ${e.actor_id} 的心里话`).not.toContain(e.thought!);
      }
    }
  });

  it('2. 场务给 A 的提示不出现在 B 的上下文里', () => {
    for (const e of events.filter((x) => x.cue)) {
      for (const v of VIEWERS) if (v !== e.actor_id) expect(ctx(v)).not.toContain(e.cue!);
    }
    for (const v of VIEWERS) {
      expect(ctx(v)).toContain(cueFor(v));
      for (const w of VIEWERS) if (w !== v) expect(ctx(v)).not.toContain(cueFor(w));
    }
  });

  it('3. 悄悄话的原文只给说话人和指定听者，同屋其他人只拿到外观描述', () => {
    expect(ctx('apu')).toContain(T.whisper);
    expect(ctx('captain_hu')).toContain(T.whisper);
    expect(ctx('captain_hu')).toContain('压低声音，只让你听见');
    for (const v of ['old_zhou', 'chef_lin', 'xiao_mei']) {
      expect(ctx(v)).not.toContain(T.whisper);
      expect(ctx(v)).not.toContain(T.apuAction);
    }
    expect(ctx('old_zhou')).toContain(T.cover); // 同屋的旁人
    expect(ctx('chef_lin')).not.toContain(T.cover); // 不在同一地点的人连外观也看不到
  });

  it('4. 不同地点的人拿不到对方地点的台词和动作', () => {
    for (const v of ['captain_hu', 'apu', 'old_zhou']) {
      expect(ctx(v)).not.toContain(T.linAction);
      for (const e of events.filter((x) => x.location === KITCHEN && x.kind !== 'outcome')) expect(viewFor(v, e, names)).toBeNull();
    }
    // 老周后来经由传声筒听到了林胡椒那句话（见不变量 9），大厅里的两人没有。
    for (const v of ['captain_hu', 'apu']) expect(ctx(v)).not.toContain(T.linLine);
    expect(ctx('chef_lin')).not.toContain(T.huLine1);
    expect(ctx('chef_lin')).not.toContain(T.huLine2);
    expect(ctx('chef_lin')).not.toContain(T.zhouLine);
  });

  it('5. 跨地点的后果：每人只拿到自己所在地点的那段描述，truth 不给任何角色', () => {
    expect(ctx('chef_lin')).toContain(T.seenKitchen);
    expect(ctx('chef_lin')).not.toContain(T.seenHall);
    for (const v of ['captain_hu', 'apu', 'old_zhou']) {
      expect(ctx(v)).toContain(T.seenHall);
      expect(ctx(v)).not.toContain(T.seenKitchen);
    }
    for (const v of VIEWERS) {
      expect(ctx(v)).not.toContain(T.truth);
      expect(ctx(v)).not.toContain(T.injectTruth);
    }
  });

  it('6. 不在知情名单上的事实不出现', () => {
    expect(ctx('captain_hu')).toContain(T.factMoney);
    expect(ctx('captain_hu')).toContain(T.factSpoon);
    expect(ctx('apu')).toContain(T.factSpoon);
    expect(ctx('apu')).not.toContain(T.factMoney);
    for (const v of ['old_zhou', 'chef_lin', 'xiao_mei']) {
      expect(ctx(v)).not.toContain(T.factMoney);
      expect(ctx(v)).not.toContain(T.factSpoon);
    }
  });

  it('7. 移动后：离开之前在原地点发生的事仍可见，离开之后的不可见', () => {
    const zhou = ctx('old_zhou');
    expect(zhou).toContain(T.huLine1);
    expect(zhou).toContain(T.seenHall);
    expect(zhou).toContain(`然后你去了${bible.locName(DECK)}`);
    expect(zhou).not.toContain(T.huLine2);
    expect(zhou).toContain(`你在：${bible.locName(DECK)}（${DECK}）`);
    expect(zhou).not.toContain('灯罩：塞满了汤勺'); // 灯罩在大厅，他已经不在那里
    expect(ctx('captain_hu')).toContain(`老周离开，去了${bible.locName(DECK)}`);
    expect(ctx('captain_hu')).toContain(T.huLine2);
  });

  it('8. offstage 的角色什么都看不到', () => {
    const mei = ctx('xiao_mei');
    expect(mei).toContain('（刚开场）');
    for (const e of events) {
      for (const text of [e.thought, e.action, e.dialogue, e.cover, e.truth, ...Object.values(e.perceived ?? {})]) {
        if (text) expect(mei).not.toContain(text);
      }
    }
    for (const e of events) expect(viewFor('xiao_mei', e, names)).toBeNull();
    expect(mei).toContain('和你在同一处的人：没有别人');
  });

  it('9. 场务写给某地点的"所见"对当时在该地点的人可见，即使其中引用了别处的台词；审计不算泄露', () => {
    const zhou = ctx('old_zhou');
    expect(zhou).toContain(T.seenDeck);
    // 老周当时不在后厨，林胡椒那句台词按规则是他"不该看到的原文"……
    expect(forbiddenFor('old_zhou', events, state.facts)).toContainEqual({ kind: 'dialogue', text: T.linLine, seq: 3 });
    expect(zhou).toContain(T.linLine);
    // ……但它是经由场务写给灯塔平台的所见合法到达的，审计不计为泄露〔经验 3〕。
    expect(auditContext('old_zhou', zhou, events, state.facts).leaks).toEqual([]);
    expect(ctx('chef_lin')).not.toContain(T.seenDeck);
  });

  it('按规则拼出的上下文对每个人都通过泄露审计；把完整记录直接塞给角色则会被审计抓到', () => {
    for (const v of VIEWERS) {
      const a = auditContext(v, ctx(v), events, state.facts);
      expect(a.checks, v).toBeGreaterThan(0);
      expect(a.leaks, v).toEqual([]);
    }
    const dump = events.map((e) => describeEvent(e, names)).join('\n');
    const leaks = auditContext('chef_lin', dump, events, state.facts).leaks;
    expect(leaks.map((l) => l.kind)).toEqual(expect.arrayContaining(['thought', 'dialogue', 'action', 'truth', 'perceived_elsewhere']));
  });

  it('状态更新是纯函数：不改动传入的状态；道具只合并写到的字段；事实的知情名单只增不减', () => {
    const before = structuredClone(state);
    const s2 = applyChanges(state, {
      positions: { apu: KITCHEN },
      props: { lamp: { state: '被砸扁了' } },
      facts_new: [{ id: 'f_new', text: '新事实', known_by: ['apu'] }, { id: 'f_money', text: '重复的事实不覆盖', known_by: [] }],
      facts_learned: [{ fact_id: 'f_money', by: ['apu', 'captain_hu'] }],
    });
    expect(state).toEqual(before);
    expect(s2.positions.apu).toBe(KITCHEN);
    expect(s2.props.lamp).toEqual({ name: '灯罩', at: HALL, holder: null, state: '被砸扁了' });
    expect(s2.facts.find((f) => f.id === 'f_money')).toEqual({ id: 'f_money', text: T.factMoney, known_by: ['captain_hu', 'apu'] });
    expect(s2.facts.find((f) => f.id === 'f_new')!.known_by).toEqual(['apu']);
    expect(applyChanges(state, undefined)).toEqual(state);
  });
});

// ---------------------------------------------------------------------------
// 演出循环（假模型）
// ---------------------------------------------------------------------------

const runOutline = (over: { s01?: object; s02?: object } = {}): Outline =>
  OutlineSchema.parse({
    schema_version: '0.4',
    episode_id: 'ep09',
    title: '灯罩风波',
    premise_id: 'p1',
    guests: [],
    initial_state: {
      positions: { apu: HALL, captain_hu: HALL, chef_lin: KITCHEN, old_zhou: OFFSTAGE },
      props: { lamp: { name: '灯罩', at: HALL, holder: null, state: '好好的' } },
      facts: [{ id: 'f_secret', text: '灯罩里藏着老胡的私房钱', known_by: ['captain_hu'] }],
    },
    scenes: [
      { id: 's01', structure_id: 'setup', location: HALL, time: '傍晚', positions: { apu: HALL, captain_hu: HALL, chef_lin: KITCHEN }, purpose: '阿噗盯上灯罩', change: '灯罩出事', ...over.s01 },
      { id: 's02', structure_id: 'escalate', location: KITCHEN, time: '夜', positions: { apu: KITCHEN, chef_lin: KITCHEN, captain_hu: HALL }, purpose: '后厨乱成一团', change: '真相大白', ...over.s02 },
    ],
    ending: { payoff: '灯罩复原', reset: '一切照旧' },
  });

const sceneInput = (outline: Outline, llm: ReturnType<typeof mockClient>) => ({
  llm,
  bible,
  outline,
  scene: outline.scenes[0]!,
  idx: 0,
  state: { positions: { ...outline.initial_state.positions }, props: structuredClone(outline.initial_state.props), facts: structuredClone(outline.initial_state.facts) },
  episodeEvents: [],
  written: [],
  budget: perSceneBudget(bible, outline.scenes.length),
  maxTurns: 14,
  tag: 'write',
});

const turn = (over: object = {}) => ({ thought: '心里话', action: '动作', dialogue: '台词', audience: 'present', cover: '', move_to: null, attempt: null, ...over });
const BOTH = turn({ action: '阿噗抱着灯罩往后厨冲', move_to: KITCHEN, attempt: { summary: '把灯罩塞进锅炉' } });
const cueOnly = (actor: string) => ({ do: 'cue', queue: [{ actor_id: actor, cue: `给${actor}的提示` }] });
const tags = (llm: ReturnType<typeof mockClient>) => llm.backend.calls.map((c) => c.tag);

describe('演出循环', () => {
  it('--mock 下一场能演完：事件、审计、书记成稿齐全，泄露为 0', async () => {
    const llm = mockClient();
    const r = await runStagedScene(sceneInput(runOutline(), llm));
    expect(r.audit).toMatchObject({ scene_id: 's01', turns: 4, leaks: [], warnings: [] });
    expect(r.audit.checks).toBeGreaterThan(0);
    expect(r.events.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(r.script).toMatch(/^## 第 1 场/);
    expect(tags(llm).at(-1)).toBe('write/s01/scribe');
    expect(llm.backend.calls.find((c) => c.role === 'scribe')!.prompt).toContain(SCRIBE_CUT_RULE);
  });

  it('同一步既移动又尝试：带原因重出一次，仍如此则只保留移动、丢弃尝试并记警告〔经验 2〕', async () => {
    const llm = mockClient({ 'write/s01/sm-1': cueOnly('apu'), 'write/s01/char-apu-1': { responses: [BOTH, BOTH] } });
    const r = await runStagedScene(sceneInput(runOutline(), llm));
    expect(tags(llm).slice(0, 3)).toEqual(['write/s01/sm-1', 'write/s01/char-apu-1', 'write/s01/char-apu-1#split']);
    expect(llm.backend.calls[2]!.prompt.endsWith(SPLIT_MOVE_ATTEMPT_NOTE)).toBe(true);
    expect(tags(llm).some((t) => t.includes('/rule-'))).toBe(false);
    expect(r.events[0]).toMatchObject({ kind: 'line', attempt: null, move: { from: HALL, to: KITCHEN } });
    expect(r.audit.warnings).toEqual([expect.stringContaining('apu 同一步既移动又尝试')]);
    expect(r.state.positions.apu).toBe(KITCHEN);
  });

  it('重出后只剩尝试：交给场务判定，按地点写所见，并打断已排好的队列', async () => {
    const ATTEMPT = turn({ action: '阿噗踮脚去够灯罩', attempt: { summary: '把灯罩摘下来' } });
    const llm = mockClient({
      'write/s01/sm-1': { do: 'cue', queue: [{ actor_id: 'apu', cue: 'a' }, { actor_id: 'captain_hu', cue: 'b' }] },
      'write/s01/char-apu-1': { responses: [BOTH, ATTEMPT] },
    });
    const r = await runStagedScene(sceneInput(runOutline(), llm));
    expect(tags(llm).slice(0, 5)).toEqual(['write/s01/sm-1', 'write/s01/char-apu-1', 'write/s01/char-apu-1#split', 'write/s01/rule-1', 'write/s01/sm-2']);
    expect(r.events.slice(0, 2).map((e) => e.kind)).toEqual(['attempt', 'outcome']);
    expect(r.events[1]!.perceived).toEqual({ [HALL]: '这里的人看到一阵白烟冒起来又散了' });
    expect(r.audit.warnings).toEqual([]);
  });

  it('移动只能去相邻地点：非法移动被拒绝并记入警告，位置不变', async () => {
    const llm = mockClient({ 'write/s01/sm-1': cueOnly('chef_lin'), 'write/s01/char-chef_lin-1': turn({ move_to: DECK }) });
    const r = await runStagedScene(sceneInput(runOutline(), llm));
    expect(r.audit.warnings).toEqual([expect.stringContaining(`非法移动 chef_lin: ${KITCHEN}→${DECK}`)]);
    expect(r.events[0]!.move).toBeUndefined();
    expect(r.state.positions.chef_lin).toBe(KITCHEN);
  });

  it('合法移动：从后厨上到大厅，大厅的人看到他进来', async () => {
    const llm = mockClient({
      'write/s01/sm-1': { do: 'cue', queue: [{ actor_id: 'chef_lin', cue: 'x' }, { actor_id: 'apu', cue: 'y' }] },
      'write/s01/char-chef_lin-1': turn({ move_to: HALL }),
    });
    const r = await runStagedScene(sceneInput(runOutline(), llm));
    expect(r.events[0]!.move).toEqual({ from: KITCHEN, to: HALL });
    expect(llm.backend.calls[2]!.prompt).toContain(`林胡椒从${bible.locName(KITCHEN)}进来了。`);
  });

  it('输出在修复重试后仍不合格：再请求一次，成功就接着演〔经验 11〕', async () => {
    const llm = mockClient({ 'write/s01/sm-1': { responses: ['不是 JSON', '还是不行', cueOnly('apu')] } });
    const r = await runStagedScene(sceneInput(runOutline(), llm));
    expect(tags(llm).slice(0, 4)).toEqual(['write/s01/sm-1', 'write/s01/sm-1#repair', 'write/s01/sm-1#again', 'write/s01/char-apu-1']);
    expect(r.audit.turns).toBeGreaterThanOrEqual(4);
    expect(r.audit.leaks).toEqual([]);
  });

  it('再请求一次仍失败：保留已完成的场戏、写明卡在哪一步；重跑从断点接上，角色记得前一场', async () => {
    const store = createMemoryStore();
    const outline = runOutline();
    const bad = mockClient({ 'write/s02/sm-1': '坏输出' });
    const err = await writeStaged({ llm: bad, store, bible, outline, mode: 'staged', maxTurns: 14 }).catch((e) => e);
    expect(err).toBeInstanceOf(StagingStepError);
    expect(err.message).toContain('场戏 s02 卡在 write/s02/sm-1');
    expect(err.message).toContain('从 s02 接着演');
    expect(tags(bad).filter((t) => t.startsWith('write/s02/'))).toEqual(['write/s02/sm-1', 'write/s02/sm-1#repair', 'write/s02/sm-1#again', 'write/s02/sm-1#again#repair']);
    expect(store.exists(sceneFile('s01'))).toBe(true);
    expect(store.exists(eventsFile('s01'))).toBe(true);
    expect(store.exists(sceneFile('s02'))).toBe(false);
    expect(store.exists(DRAFT_FILE)).toBe(false);
    expect(store.readYaml(STAGING_FILE, StagingProgressSchema)!.completed).toEqual(['s01']);
    expect(store.readJson(AUDIT_FILE, AuditFileSchema)!.scenes.map((a) => a.scene_id)).toEqual(['s01']);

    const good = mockClient();
    const r = await writeStaged({ llm: good, store, bible, outline, mode: 'staged', maxTurns: 14 });
    expect(tags(good).some((t) => t.startsWith('write/s01/'))).toBe(false);
    expect(store.readYaml(STAGING_FILE, StagingProgressSchema)!.completed).toEqual(['s01', 's02']);
    const s01 = store.readJsonl(eventsFile('s01'), StageEventSchema);
    const s02 = store.readJsonl(eventsFile('s02'), StageEventSchema);
    expect(s02[0]!.seq).toBe(s01.at(-1)!.seq + 1);
    // 阿噗在第一场亲历的事，续跑后的第二场仍在他的上下文里。
    const apuS02 = good.backend.calls.find((c) => c.tag.startsWith('write/s02/char-apu-'))!;
    expect(apuS02.prompt).toContain('〔傍晚〕');
    expect(apuS02.prompt).toContain('阿噗在s01的第');
    expect(r.audit.totals.leaks).toBe(0);
    expect(r.draft).toBe(store.readText(DRAFT_FILE));
    expect(r.draft).toMatch(/## 第 1 场[\s\S]*## 第 2 场/);
  });

  it('mixed：只有标了 strategy: staged 的场用角色扮演，其余按 writer 写', async () => {
    const store = createMemoryStore();
    const llm = mockClient();
    await writeStaged({ llm, store, bible, outline: runOutline({ s02: { strategy: 'staged' } }), mode: 'mixed', maxTurns: 14 });
    expect(tags(llm)[0]).toBe('write/s01');
    expect(llm.backend.calls[0]!.role).toBe('writer');
    expect(tags(llm).slice(1).every((t) => t.startsWith('write/s02/'))).toBe(true);
    expect(store.exists(eventsFile('s01'))).toBe(false);
    expect(store.exists(eventsFile('s02'))).toBe(true);
    expect(store.readYaml(STAGING_FILE, StagingProgressSchema)!.completed).toEqual(['s02']);
  });

  it('场务的系统提示把完整设定放在最前〔经验 7〕；角色的系统提示里没有铁律和别人的档案', async () => {
    expect(smSystem(bible).startsWith(bible.full)).toBe(true);
    expect(smSystem(bible).endsWith(SM_PROTOCOL)).toBe(true);
    const llm = mockClient();
    await runStagedScene(sceneInput(runOutline(), llm));
    const apu = llm.backend.calls.find((c) => c.role === 'character' && c.tag.includes('char-apu-'))!;
    for (const r of bible.world.rules) expect(apu.system).not.toContain(r.then);
    expect(apu.system).not.toContain(bible.castFile(bible.cast.captain_hu!));
    expect(apu.system).toContain(bible.castFile(bible.cast.apu!));
  });
});

describe('与 POC 的场戏引擎对照', () => {
  it('同样的模型输出下：角色与判定的提示词逐字一致，场务只调换了系统提示的顺序，书记只多一条规则；事件与审计一致', async () => {
    const outline = runOutline();
    const outputs = [
      { do: 'cue', queue: [{ actor_id: 'apu', cue: '阿噗，去把灯罩擦亮' }, { actor_id: 'captain_hu', cue: '老胡，盯着阿噗别让他碰钱' }] },
      turn({ thought: '擦灯罩好累啊', action: '阿噗拿抹布擦灯罩', dialogue: '亮了亮了' }),
      turn({ thought: '要省灯油', action: '老胡伸手去拧灯芯', dialogue: '调小一点省油', audience: ['apu'], cover: '老胡和阿噗凑在一起', attempt: { summary: '把灯芯拧到最小', target: '灯' } }),
      { verdict: 'backfire', rule_ids: ['rule_boiler_temper'], truth: '灯芯拧断了', perceived: { [HALL]: '灯一下子灭了，大厅一片黑' }, changes: { props: { lamp: { state: '黑了' } }, facts_new: [{ id: 'f_dark', text: '灯芯被老胡拧断了', known_by: ['captain_hu'] }] } },
      { do: 'inject', location: KITCHEN, truth: '后厨也断了电', perceived: { [KITCHEN]: '后厨的灯也跟着闪了两下' }, changes: {} },
      { do: 'cue', queue: [{ actor_id: 'chef_lin', cue: '林胡椒，冲上楼骂人' }] },
      turn({ thought: '谁又动我的灯', action: '林胡椒拎着锅铲往楼梯冲', dialogue: '谁把灯弄灭了', move_to: HALL }),
      { do: 'end_scene', reason: '够了' },
      '## 第 1 场　一楼灯塔餐吧大厅　傍晚\n\n**阿噗**：亮了亮了',
    ];
    // POC
    const pb = (await poc('bible')).loadBible(PILOT);
    // POC 的世界状态直接克隆 initial_state；本实现的状态按契约只有 positions、props、facts。
    const { time: _time, ...pocInitial } = outline.initial_state;
    const pocOutline = { ...structuredClone(outline), initial_state: structuredClone(pocInitial) };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-poc-staged-'));
    const { llm: pl, seen } = pocLlm(outputs);
    const pr = await (await poc('pipeline')).writeStaged({ llm: pl, bible: pb, outline: pocOutline, dir, tag: 'x', maxTurns: 14, onlyScenes: 1 });
    // 本实现
    const fixtures: Record<string, unknown> = {};
    const ourTags = ['sm-1', 'char-apu-1', 'char-captain_hu-2', 'rule-2', 'sm-2', 'sm-3', 'char-chef_lin-3', 'sm-4', 'scribe'];
    ourTags.forEach((t, i) => (fixtures[`write/s01/${t}`] = outputs[i]));
    const llm = mockClient(fixtures);
    const r = await runStagedScene(sceneInput(outline, llm));

    const ours = llm.backend.calls;
    expect(ours.map((c) => c.tag)).toEqual(ourTags.map((t) => `write/s01/${t}`));
    expect(ours.map((c) => c.role)).toEqual(seen.map((c) => c.role));
    ours.forEach((c, i) => {
      const p = seen[i]!;
      if (c.role === 'stage_manager') {
        expect(p.system).toBe(`${SM_PROTOCOL}\n\n${pb.full}`);
        expect(c.system).toBe(`${bible.full}\n\n${SM_PROTOCOL}`);
        expect(c.prompt).toBe(p.prompt);
      } else if (c.role === 'scribe') {
        expect(c.system).toBe(p.system);
        const anchor = '- 悄悄话要让观众听到，并写明旁人没听见。\n';
        expect(c.prompt).toBe(p.prompt.replace(anchor, `${anchor}${SCRIBE_CUT_RULE}\n`));
      } else {
        expect([c.system, c.prompt]).toEqual([p.system, p.prompt]);
      }
    });
    const pocEvents = JSON.parse(fs.readFileSync(path.join(dir, 'scenes/s01.events.json'), 'utf8'));
    expect(r.events).toEqual(pocEvents);
    const { scene_id: _s, ...ourAudit } = r.audit;
    const { scene_id: _p, ...pocAudit } = pr.audits[0];
    expect(ourAudit).toEqual(pocAudit);
  });
});

describe('write --strategy staged 命令', () => {
  const W = ['--world', 'mini', '--mock'];
  const runDir = (root: string) => path.join(root, 'worlds/mini/episodes/ep01/runs/r1');
  const prepare = async (root: string) => {
    await cli(root, ['premise', ...W, '--auto']);
    await cli(root, ['outline', ...W, '--approve']);
  };

  it('--mock 下跑通一集：每场有演出记录，audit.json 泄露数为 0', async () => {
    const root = tempRoot();
    await prepare(root);
    const r = await cli(root, ['write', ...W, '--strategy', 'staged']);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('staged 是实验性写法');
    expect(r.out).toContain('泄露 0 处');
    const audit = AuditFileSchema.parse(JSON.parse(fs.readFileSync(path.join(runDir(root), 'audit.json'), 'utf8')));
    expect(audit.totals.leaks).toBe(0);
    expect(audit.totals.checks).toBeGreaterThan(0);
    const outline = OutlineSchema.parse(YAML.parse(fs.readFileSync(path.join(runDir(root), 'outline.yaml'), 'utf8')));
    for (const s of outline.scenes) {
      const lines = fs.readFileSync(path.join(runDir(root), `scenes/${s.id}.events.jsonl`), 'utf8').trim().split('\n');
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) StageEventSchema.parse(JSON.parse(l));
    }
    expect(fs.existsSync(path.join(runDir(root), 'draft-1.md'))).toBe(true);
    const p = await cli(root, ['polish', ...W]);
    expect(p.code, p.err).toBe(0);
  });

  it('某场卡住时以非零码退出并说明卡在哪一步；重跑从断点接上，已演完的场不再调用模型', async () => {
    const root = tempRoot();
    await prepare(root);
    const fx = path.join(root, 'fixtures.yaml');
    fs.writeFileSync(fx, YAML.stringify({ 'write/s02/sm-1': '坏输出' }));
    const r = await cli(root, ['write', ...W, '--strategy', 'staged'], { SOULREEL_MOCK_FIXTURES: fx });
    expect(r.code).toBe(1);
    expect(r.err).toContain('卡在 write/s02/sm-1');
    const callsFile = path.join(runDir(root), 'calls.jsonl');
    const before = fs.readFileSync(callsFile, 'utf8').trim().split('\n').length;
    const again = await cli(root, ['write', ...W, '--strategy', 'staged']);
    expect(again.code, again.err).toBe(0);
    const after = fs.readFileSync(callsFile, 'utf8').trim().split('\n').slice(before).map((l) => JSON.parse(l).tag as string);
    expect(after.length).toBeGreaterThan(0);
    expect(after.some((t) => t.startsWith('write/s01/'))).toBe(false);
    expect(after[0]).toBe('write/s02/sm-1');
  });
});
