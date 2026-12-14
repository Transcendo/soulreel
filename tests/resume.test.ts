// 续跑：在某一步之后中断，重跑同一流程时已完成的步骤不再调用模型，调用计数不变。
// 这里用一个三步的小流程验证存储层的"存在即跳过"；各命令的续跑见 cli-flow 与 e2e 测试。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cachedJson, cachedText, callsSink, createFsStore, readCalls, type RunStore } from '../src/store/index.ts';
import type { LlmClient } from '../src/llm/types.ts';
import { mockClient } from './helpers/llm.ts';

const N = z.object({ n: z.number() });

async function pipeline(llm: LlmClient, store: RunStore) {
  const a = await cachedJson(store, 'a.json', N, () => llm.generate({ role: 'showrunner', tag: 'a', system: '', prompt: '', schema: N }));
  const b = await cachedText(store, 'b.md', () => llm.text({ role: 'writer', tag: 'b', system: '', prompt: '' }));
  const c = await cachedJson(store, 'c.json', N, () => llm.generate({ role: 'critic', tag: 'c', system: '', prompt: '', schema: N }));
  return { a, b, c };
}

describe('续跑', () => {
  it('中断后重跑只补做没完成的步骤；第三次运行不再调用模型', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-resume-'));
    const store = createFsStore(dir, 'r1');
    const fx = { a: { n: 1 }, b: '正文', c: 'oops' };

    // 第一次：c 一直输出不合法，修复重试后仍失败，流程中断
    await expect(pipeline(mockClient(fx, callsSink(store)), store)).rejects.toThrow('c');
    expect(readCalls(store).map((c) => c.tag)).toEqual(['a', 'b', 'c', 'c#repair']);

    // 第二次：a、b 已存在，只补做 c
    const llm2 = mockClient({ ...fx, c: { n: 3 } }, callsSink(store));
    expect(await pipeline(llm2, store)).toEqual({ a: { n: 1 }, b: '正文', c: { n: 3 } });
    expect(llm2.backend.calls.map((c) => c.tag)).toEqual(['c']);

    // 第三次：全部已存在，调用计数不变
    const before = readCalls(store).length;
    const llm3 = mockClient(fx, callsSink(store));
    await pipeline(llm3, store);
    expect(llm3.backend.calls).toHaveLength(0);
    expect(readCalls(store)).toHaveLength(before);
  });
});
