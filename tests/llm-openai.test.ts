import { afterEach, describe, expect, it } from 'vitest';
import { ModelCallError, createOpenAiCompatibleBackend } from '../src/llm/index.ts';
import type { BackendRequest } from '../src/llm/types.ts';
import { chatOk, startFakeServer } from './helpers/fake-server.ts';

const KEY = 'sk-FAKE-openai-test-key-0001';
const req = (over: Partial<BackendRequest> = {}): BackendRequest => ({ role: 'critic', tag: 't', model: 'some-model', system: '系统', prompt: '提示', timeoutMs: 5000, ...over });

let closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(closers.map((c) => c()));
  closers = [];
});

describe('openai-compatible 适配器（本地假 HTTP 服务）', () => {
  it('请求格式：POST /chat/completions，Bearer 密钥，system + user 两条消息', async () => {
    const srv = await startFakeServer(() => chatOk('你好'));
    closers.push(srv.close);
    const b = createOpenAiCompatibleBackend({ baseUrl: srv.baseUrl + '/', apiKey: KEY });
    const r = await b.complete(req());
    expect(r.text).toBe('你好');
    expect(r.tokensIn).toBe(11);
    expect(r.tokensOut).toBe(5);
    const s = srv.seen[0]!;
    expect(s.method).toBe('POST');
    expect(s.url).toBe('/v1/chat/completions');
    expect(s.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(s.body).toEqual({
      model: 'some-model',
      messages: [
        { role: 'system', content: '系统' },
        { role: 'user', content: '提示' },
      ],
    });
  });

  it('5xx 与 429 可重试，4xx 不可重试；回显的密钥被抹掉', async () => {
    const srv = await startFakeServer((s) =>
      s.body && (s.body as { model: string }).model === 'boom'
        ? { status: 503, body: { error: 'busy' } }
        : { status: 401, body: { error: `bad key ${String(s.headers.authorization)}` } },
    );
    closers.push(srv.close);
    const b = createOpenAiCompatibleBackend({ baseUrl: srv.baseUrl, apiKey: KEY });
    const e503 = await b.complete(req({ model: 'boom' })).catch((e) => e);
    expect(e503).toBeInstanceOf(ModelCallError);
    expect(e503.retryable).toBe(true);
    const e401 = await b.complete(req()).catch((e) => e);
    expect(e401.retryable).toBe(false);
    expect(e401.message).toContain('HTTP 401');
    expect(e401.message).not.toContain(KEY);
  });

  it('响应格式不对、超时都报出明确错误', async () => {
    const srv = await startFakeServer((s) => ((s.body as { model: string }).model === 'slow' ? { ...chatOk('迟到'), delayMs: 500 } : { status: 200, body: { nope: 1 } }));
    closers.push(srv.close);
    const b = createOpenAiCompatibleBackend({ baseUrl: srv.baseUrl, apiKey: KEY });
    await expect(b.complete(req())).rejects.toThrow('choices[0].message.content');
    const e = await b.complete(req({ model: 'slow', timeoutMs: 50 })).catch((x) => x);
    expect(e.message).toContain('超时');
    expect(e.retryable).toBe(true);
  });
});
