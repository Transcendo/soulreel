import { describe, expect, it } from 'vitest';
import * as C from '../src/contracts/index.ts';
import { createMockBackend, extractJson } from '../src/llm/index.ts';
import type { BackendRequest, MockHint } from '../src/llm/types.ts';

const req = (tag: string, hint?: MockHint): BackendRequest => ({ role: 'writer', tag, model: 'mock', system: 's', prompt: 'p', timeoutMs: 1000, hint });
const text = async (tag: string, hint?: MockHint, fx = {}) => (await createMockBackend(fx).complete(req(tag, hint))).text;

describe('假模型', () => {
  it('完全确定性：同样的请求永远得到同样的输出', async () => {
    const h: MockHint = { kind: 'scene', header: '## 第 1 场　小屋　傍晚', speakers: ['阿甲', '阿乙'], chars: [200, 400] };
    expect(await text('a', h)).toBe(await text('a', h));
  });

  it('对每种请求都返回能通过校验的输出', async () => {
    const seeds = [
      { flaw_of: 'aa', engine_ids: ['snowball_secret'] },
      { flaw_of: 'bb', engine_ids: ['literal_order', 'snowball_secret'] },
      { flaw_of: 'aa', engine_ids: ['literal_order'] },
    ];
    const premises = C.PremiseBatchOutputSchema.parse(extractJson(await text('x', { kind: 'premises', seeds, names: { aa: '阿甲' } })));
    expect(premises).toHaveLength(3);
    expect(new Set(premises.map((p) => p.logline)).size).toBe(3);
    expect(premises[1]!.guests).toEqual([]);

    const rank = C.PremiseRankingOutputSchema.parse(extractJson(await text('x', { kind: 'premise-rank', ids: ['p01', 'p02'] })));
    expect(rank.ranking).toHaveLength(2);

    const outline = C.OutlineOutputSchema.parse(
      extractJson(
        await text('x', {
          kind: 'outline',
          title: 't',
          flawOf: 'aa',
          guests: [{ id: 'g1', name: '客', persona: '', secret: '' }],
          castIds: ['aa', 'bb'],
          locationIds: ['room', 'yard'],
          sceneCount: 3,
          structureIds: ['setup', 'escalate', 'payoff', 'reset'],
          gagIds: ['bell'],
          revision: false,
        }),
      ),
    );
    expect(outline.scenes.map((s) => s.id)).toEqual(['s01', 's02', 's03']);
    expect(outline.scenes[0]!.positions.g1).toBe('offstage');
    expect(C.OutlineCritiqueSchema.parse(extractJson(await text('x', { kind: 'outline-critique', sceneIds: ['s01'] }))).verdict).toBe('revise');
    expect(C.CritiqueOutputSchema.parse(extractJson(await text('x', { kind: 'critique', dims: ['premise', 'funny'] }))).scores.funny).toBe(3);
    const turn = C.CharacterTurnSchema.parse(extractJson(await text('x', { kind: 'character', actorId: 'aa', name: '阿甲', turn: 2, sceneId: 's01' })));
    expect(turn.dialogue).toContain('第2句');
    expect(C.StageManagerStepSchema.parse(extractJson(await text('x', { kind: 'sm-step', turns: 0, maxTurns: 10, actors: ['aa', 'bb'] }))).do).toBe('cue');
    expect(C.StageManagerStepSchema.parse(extractJson(await text('x', { kind: 'sm-step', turns: 4, maxTurns: 10, actors: ['aa'] }))).do).toBe('end_scene');
    expect(C.AttemptRulingSchema.parse(extractJson(await text('x', { kind: 'ruling', location: 'room' }))).perceived.room).toBeTruthy();
    expect(C.JudgeOutputSchema.parse(extractJson(await text('x', { kind: 'judge', aChars: 10, bChars: 5 }))).overall).toBe('乙');

    const direct = await text('x', { kind: 'direct', title: '标题', locationNames: ['小屋'], speakers: ['阿甲'], sceneCount: 3, chars: [100, 200] });
    expect(direct.match(/^## 第/gm)).toHaveLength(3);
    const compressed = await text('x', { kind: 'compress', draft: direct, limit: 200 });
    expect(compressed.replace(/\s/g, '').length).toBeLessThanOrEqual(200);
  });

  it('夹具按 tag 精确指定输出，可按调用顺序依次返回；修复重试的 tag 回落到原 tag', async () => {
    const b = createMockBackend({ 'a/b': { responses: ['one', { x: 2 }] }, solo: 'fixed' });
    expect((await b.complete(req('a/b'))).text).toBe('one');
    expect((await b.complete(req('a/b#repair'))).text).toBe('{"x":2}');
    expect((await b.complete(req('a/b'))).text).toBe('{"x":2}');
    expect((await b.complete(req('solo'))).text).toBe('fixed');
    await expect(b.complete(req('unknown'))).rejects.toThrow('既没有夹具');
  });
});
