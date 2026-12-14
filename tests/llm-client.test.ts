import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { CallRecord } from '../src/contracts/index.ts';
import { BudgetExceededError, ModelCallError, OutputInvalidError, createLlmClient, extractJson } from '../src/llm/index.ts';
import type { BackendRequest, ModelBackend } from '../src/llm/types.ts';
import { budget, mockClient, routesFor } from './helpers/llm.ts';

const Pair = z.object({ a: z.number(), b: z.string() });

describe('LlmClient', () => {
  it('extractJson 能从围栏代码块和夹杂的文字里取出 JSON', () => {
    expect(extractJson('好的：\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('前言 [1,2] 后记')).toEqual([1, 2]);
    expect(() => extractJson('没有 JSON')).toThrow();
  });

  it('generate：输出不合格时带着原因修复重试一次', async () => {
    const calls: CallRecord[] = [];
    const llm = mockClient({ t: { responses: ['{"a":"x"}', '{"a":1,"b":"ok"}'] } }, (r) => calls.push(r));
    const v = await llm.generate({ role: 'critic', tag: 't', system: 's', prompt: 'p', schema: Pair });
    expect(v).toEqual({ a: 1, b: 'ok' });
    expect(calls.map((c) => c.tag)).toEqual(['t', 't#repair']);
    const second = llm.backend.calls[1]!;
    expect(second.prompt).toContain('上一次输出不合格');
    expect(second.prompt).toContain('a');
  });

  it('generate：修复重试后仍不合格则抛出 OutputInvalidError', async () => {
    const llm = mockClient({ t: 'not json at all' });
    await expect(llm.generate({ role: 'critic', tag: 't', system: 's', prompt: 'p', schema: Pair })).rejects.toBeInstanceOf(OutputInvalidError);
    expect(llm.backend.calls).toHaveLength(2);
  });

  it('generate：额外的结构检查不通过也会触发修复重试', async () => {
    const llm = mockClient({ t: { responses: ['{"a":1,"b":"x"}', '{"a":2,"b":"x"}'] } });
    const v = await llm.generate({
      role: 'critic',
      tag: 't',
      system: 's',
      prompt: 'p',
      schema: Pair,
      check: (x) => {
        if (x.a !== 2) throw new Error('a 必须是 2');
      },
    });
    expect(v.a).toBe(2);
    expect(llm.backend.calls[1]!.prompt).toContain('a 必须是 2');
  });

  it('可重试的错误（超时、5xx）按次数重试，每次都记日志；不可重试的立即失败', async () => {
    let n = 0;
    const flaky: ModelBackend = {
      protocol: 'mock',
      async complete() {
        n++;
        if (n === 1) throw new ModelCallError('超时（10 ms）', true);
        return { text: 'ok', tokensIn: 1, tokensOut: 1 };
      },
    };
    const calls: CallRecord[] = [];
    const sleeps: number[] = [];
    const llm = createLlmClient({ routes: routesFor(flaky, 'c', 'm'), budget: budget(), sink: (r) => calls.push(r), sleep: async (ms) => void sleeps.push(ms) });
    expect(await llm.text({ role: 'writer', tag: 'w', system: '', prompt: '' })).toBe('ok');
    expect(calls.map((c) => [c.tag, c.ok])).toEqual([
      ['w', false],
      ['w#attempt2', true],
    ]);
    expect(sleeps).toEqual([3000]);

    const fatal: ModelBackend = {
      protocol: 'mock',
      async complete() {
        throw new ModelCallError('HTTP 401：unauthorized', false);
      },
    };
    const llm2 = createLlmClient({ routes: routesFor(fatal), budget: budget(), sleep: async () => {} });
    await expect(llm2.text({ role: 'writer', tag: 'w', system: '', prompt: '' })).rejects.toThrow('HTTP 401');
  });

  it('把超时上限传给适配器，并报告"连接名/模型名"', async () => {
    let seen: BackendRequest | undefined;
    const b: ModelBackend = {
      protocol: 'mock',
      async complete(req) {
        seen = req;
        return { text: 'x', tokensIn: 0, tokensOut: 0 };
      },
    };
    const llm = createLlmClient({ routes: routesFor(b, 'main', 'strong'), budget: budget({ timeoutMs: 1234 }) });
    await llm.text({ role: 'judge', tag: 'j', system: '', prompt: '' });
    expect(seen!.timeoutMs).toBe(1234);
    expect(llm.models().judge).toBe('main/strong');
  });
});

describe('预算守卫', () => {
  it('请求数触顶时抛出写明原因的错误', async () => {
    const llm = mockClient({ t: 'x' }, undefined, budget({ maxRequests: 2 }));
    await llm.text({ role: 'writer', tag: 't', system: '', prompt: '' });
    await llm.text({ role: 'writer', tag: 't', system: '', prompt: '' });
    const err = await llm.text({ role: 'writer', tag: 't3', system: '', prompt: '' }).catch((e) => e);
    expect(err).toBeInstanceOf(BudgetExceededError);
    expect(String(err.message)).toContain('max_requests_per_run');
    expect(String(err.message)).toContain('t3');
    expect(llm.backend.calls).toHaveLength(2);
  });

  it('总 token 触顶时抛错', async () => {
    const llm = mockClient({ t: 'x'.repeat(100) }, undefined, budget({ maxTokens: 30 }));
    await llm.text({ role: 'writer', tag: 't', system: '', prompt: '' });
    await expect(llm.text({ role: 'writer', tag: 't', system: '', prompt: '' })).rejects.toThrow('max_tokens_per_run');
  });

  it('每场回合数触顶时抛错', () => {
    const b = budget({ maxTurnsPerScene: 3 });
    expect(() => b.takeTurn('s01', 2)).not.toThrow();
    expect(() => b.takeTurn('s01', 3)).toThrow('max_turns_per_scene');
  });
});
