// 契约：data-contracts.md 里的每个结构都能用文档里的例子通过校验，并拒绝明显错误的输入。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import * as C from '../src/contracts/index.ts';
import { REPO } from './helpers/io.ts';

const OUTLINE = `
schema_version: "0.4"
episode_id: "ep01"
title: "金船锚神秘暗访日"
premise_id: "p07"
guests:
  - { id: "raincoat_salesman", name: "灰雨衣推销员", persona: "推销员", secret: "走错门" }
initial_state:
  time: "傍晚，暴雨将至"
  positions: { captain_hu: "bistro_hall", apu: "bistro_hall", chef_lin: "galley_kitchen" }
  props:
    steam_boiler: { name: "怒海二号锅炉", at: "galley_kitchen", holder: null, state: "减压阀裂开漏气" }
  facts:
    - { id: "f_broke", text: "账上只剩 3 枚银币", known_by: ["captain_hu"] }
scenes:
  - id: "s02"
    structure_id: "escalate"
    location: "bistro_hall"
    time: "傍晚，暴雨"
    positions: { captain_hu: "bistro_hall", raincoat_salesman: "offstage" }
    purpose: "老胡拒绝花钱"
    change: "阿噗带着打气筒进了后厨"
    goals: { captain_hu: "不花钱" }
    info_gap: ["老周不知道阀门断了"]
    must_happen: ["悄悄话"]
    must_not: ["说出阀门断了"]
    gags: ["pocket_watch"]
    strategy: "writer"
ending: { payoff: "推销员逃走", reset: "照常营业" }
`;

describe('契约', () => {
  it('world / cast / playbook / episode-log：示范世界的文件', () => {
    const w = path.join(REPO, 'worlds/lighthouse-bistro');
    expect(C.WorldSchema.safeParse(YAML.parse(fs.readFileSync(path.join(w, 'world.yaml'), 'utf8'))).success).toBe(true);
    expect(C.PlaybookSchema.safeParse(YAML.parse(fs.readFileSync(path.join(w, 'playbook.yaml'), 'utf8'))).success).toBe(true);
    expect(C.EpisodeLogSchema.parse(YAML.parse(fs.readFileSync(path.join(w, 'canon/episode-log.yaml'), 'utf8'))).episodes).toEqual([]);
    expect(
      C.EpisodeLogSchema.safeParse({
        schema_version: '0.4',
        episodes: [{ id: 'ep01', title: 't', logline: 'l', core_gag: 'g', engine_ids: ['front_back_gap'], gags_used: [], guests: ['推销员'] }],
      }).success,
    ).toBe(true);
    expect(C.EpisodeLogSchema.safeParse({ schema_version: '0.4', episodes: [{ id: 'one', title: 't', logline: 'l' }] }).success).toBe(false);
    const front = { schema_version: '0.4', id: 'captain_hu', name: '老胡', tier: 'core', default_location: 'bistro_hall', bias: 'b' };
    expect(C.CastFrontSchema.safeParse(front).success).toBe(true);
    expect(C.CastFrontSchema.safeParse({ ...front, tier: 'boss' }).success).toBe(false);
    expect(C.CastFrontSchema.safeParse({ ...front, id: 'Captain-Hu' }).success).toBe(false);
  });

  it('premise：参考点子与候选', () => {
    const ref = YAML.parse(fs.readFileSync(path.join(REPO, 'worlds/lighthouse-bistro/episodes/ep01/premise.yaml'), 'utf8'));
    const p = C.PremiseSchema.parse(ref);
    expect(p.guests[0]!.id).toBe('raincoat_salesman');
    // 模型常输出的空客串占位会被滤掉
    expect(C.PremiseSchema.parse({ ...ref, guests: [{ id: '', name: '', persona: '', secret: '' }] }).guests).toEqual([]);
    const cand = { ...p, score: 15, scores: { fresh: 4, world_fit: 4, escalation: 4, funny: 3 }, critic_note: '好' };
    expect(C.PremiseCandidatesSchema.safeParse([cand]).success).toBe(true);
    expect(C.PremiseSchema.safeParse({ ...ref, seed: { flaw_of: 'captain_hu', engine_ids: [] } }).success).toBe(false);
    expect(C.PremiseRankingOutputSchema.safeParse({ ranking: [{ id: 'p01', fresh: 4, world_fit: 5, escalation: 3, funny: 4 }] }).success).toBe(true);
  });

  it('outline：文档里的例子', () => {
    const o = C.OutlineSchema.parse(YAML.parse(OUTLINE));
    expect(o.scenes[0]!.strategy).toBe('writer');
    const bad = YAML.parse(OUTLINE);
    bad.scenes[0].change = '';
    expect(C.OutlineSchema.safeParse(bad).success).toBe(false);
    bad.scenes[0].change = 'x';
    bad.scenes[0].id = 'scene-2';
    expect(C.OutlineSchema.safeParse(bad).success).toBe(false);
    expect(C.OutlineCritiqueSchema.parse({ verdict: 'revise', issues: [{ scene_id: 's01', issue: 'x' }] }).issues[0]!.suggest).toBe('');
  });

  it('StageEvent / WorldState / CharacterTurn / StageManagerStep / AttemptRuling', () => {
    const ev = {
      seq: 1,
      scene_id: 's01',
      kind: 'line',
      actor_id: 'apu',
      location: 'bistro_hall',
      positions: { apu: 'bistro_hall' },
      thought: '想',
      action: '做',
      dialogue: '说',
      audience: ['captain_hu'],
      cover: '两人在角落嘀咕',
      cue: '提示',
      move: { from: 'bistro_hall', to: 'galley_kitchen' },
      attempt: null,
    };
    expect(C.StageEventSchema.safeParse(ev).success).toBe(true);
    expect(C.StageEventSchema.safeParse({ ...ev, kind: 'speech' }).success).toBe(false);
    expect(C.WorldStateSchema.safeParse({ positions: { a: 'x' }, props: {}, facts: [{ id: 'f', text: 't', known_by: [] }] }).success).toBe(true);

    const turn = C.CharacterTurnSchema.parse({ thought: 't', action: 'a', dialogue: null, audience: 'present', move_to: '', attempt: {} });
    expect(turn).toMatchObject({ dialogue: '', move_to: null, attempt: null, cover: '' });
    expect(C.CharacterTurnSchema.parse({ thought: 't', action: 'a', attempt: { summary: '撬锁' } }).attempt).toEqual({ summary: '撬锁' });
    expect(C.CharacterTurnSchema.safeParse({ action: 'a' }).success).toBe(false);

    expect(C.StageManagerStepSchema.parse({ do: 'cue', queue: [{ actor_id: 'apu', cue: 'c' }] }).do).toBe('cue');
    expect(C.StageManagerStepSchema.parse({ do: 'inject', location: 'bistro_hall', truth: 't', perceived: { bistro_hall: 'p' } }).do).toBe('inject');
    expect(C.StageManagerStepSchema.parse({ do: 'end_scene', reason: 'r' }).do).toBe('end_scene');
    expect(C.StageManagerStepSchema.safeParse({ do: 'cue', queue: [] }).success).toBe(false);
    expect(C.StageManagerStepSchema.safeParse({ do: 'dance' }).success).toBe(false);

    const ruling = C.AttemptRulingSchema.parse({ verdict: 'backfire', truth: 't', perceived: { galley_kitchen: 'p' } });
    expect(ruling.changes).toEqual({});
    expect(C.AttemptRulingSchema.safeParse({ verdict: 'maybe' }).success).toBe(false);
  });

  it('critique：文件格式与模型原始输出', () => {
    const file = {
      round: 1,
      scores: { premise: 4, funny: 2 },
      continuity_errors: [{ scene_id: 's04', issue: '林胡椒提到了打气筒' }],
      notes: [{ scene_id: 's03', lines: [12, 18], issue: '重复', suggest: '删' }],
      verdict: 'revise',
    };
    expect(C.CritiqueSchema.parse(file).continuity_errors[0]!.source).toBe('critic');
    const out = C.CritiqueOutputSchema.parse({ scores: { premise: 3 }, notes: [{ scene: 2, issue: 'x' }] });
    expect(out.notes[0]!.scene).toBe('2');
    expect(out.continuity_errors).toEqual([]);
  });

  it('Script', () => {
    const s = {
      schema_version: '0.4',
      world_id: 'lighthouse-bistro',
      episode_id: 'ep01',
      title: 't',
      scenes: [
        {
          id: 's01',
          location: 'bistro_hall',
          time: '傍晚',
          present: ['chef_lin'],
          elements: [
            { type: 'action', text: '漏气哨。' },
            { type: 'dialogue', speaker: 'chef_lin', name: '林胡椒', text: '气压？', parenthetical: '敲勺' },
          ],
        },
      ],
      meta: { run_id: 'r1', scene_strategy: 'writer', models: { writer: 'main/strong' } },
    };
    expect(C.ScriptSchema.safeParse(s).success).toBe(true);
    expect(C.ScriptSchema.safeParse({ ...s, meta: { ...s.meta, scene_strategy: 'improv' } }).success).toBe(false);
  });

  it('rubric：每个维度必须写全 1、3、5 三档', () => {
    const dim = { id: 'premise', name: '点子新鲜度', anchors: { 1: '老套', 3: '合理', 5: '想看' } };
    expect(C.RubricSchema.safeParse(YAML.parse(YAML.stringify({ schema_version: '0.4', scale: [1, 5], dimensions: [dim] }))).success).toBe(true);
    expect(C.RubricSchema.safeParse({ schema_version: '0.4', scale: [1, 5], dimensions: [{ id: 'x', name: 'x', anchors: { 1: 'a' } }] }).success).toBe(false);
  });

  it('config：只写环境变量名，角色必须指向已声明的连接', () => {
    const cfg = {
      connections: {
        main: { protocol: 'openai-compatible', base_url: 'https://example.invalid/v1', api_key_env: 'SOULREEL_MAIN_API_KEY' },
        local_claude: { protocol: 'claude-cli' },
        mock: { protocol: 'mock' },
      },
      roles: Object.fromEntries(C.ROLES.map((r) => [r, { connection: 'main', model: 'm' }])),
    };
    const parsed = C.ConfigSchema.parse(cfg);
    expect(parsed.scene_strategy).toBe('writer');
    expect(parsed.budget.max_polish_rounds).toBe(1);
    expect(parsed.budget.script_chars_tolerance).toBe(0.1);
    // 把密钥本身填进 api_key_env 会被拒绝
    const leaked = structuredClone(cfg);
    leaked.connections.main = { ...leaked.connections.main, api_key_env: 'sk-abc123' } as never;
    expect(C.ConfigSchema.safeParse(leaked).success).toBe(false);
    // 角色指向未声明的连接
    const dangling = structuredClone(cfg);
    dangling.roles.judge = { connection: 'other', model: 'm' };
    const r = C.ConfigSchema.safeParse(dangling);
    expect(r.success).toBe(false);
    expect(C.formatZodError(r.error!).join('\n')).toContain('没有在 connections 里声明');
    expect(C.mockConfig().roles.character.connection).toBe('mock');
  });

  it('run.yaml 与 calls.jsonl', () => {
    const now = new Date().toISOString();
    const m = C.RunManifestSchema.parse({
      schema_version: '0.4',
      run_id: 'r1',
      kind: 'episode',
      world_id: 'w',
      episode_id: 'ep02',
      created_at: now,
      updated_at: now,
      budget: C.BudgetSchema.parse({}),
    });
    expect(m.auto_skipped).toEqual([]);
    expect(C.CallRecordSchema.safeParse({ n: 1, at: now, role: 'writer', tag: 't', model: 'mock/mock', ok: true, tokens_in: 1, tokens_out: 2, ms: 3 }).success).toBe(true);
  });

  it('评审与盲评', () => {
    const j = C.JudgeOutputSchema.parse({ overall: '甲', premise: '乙', funny: '不知道' });
    expect(j.funny).toBe('平');
    expect(j.character).toBe('平');
    expect(C.JudgeOutputSchema.safeParse({ overall: '平' }).success).toBe(false);
    expect(C.BlindRankingSchema.safeParse({ p1: { ranking: ['剧本-2', '剧本-1'] } }).success).toBe(true);
  });
});
