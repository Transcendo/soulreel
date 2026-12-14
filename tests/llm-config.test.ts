import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema, ROLES } from '../src/contracts/index.ts';
import { BudgetGuard, createLlmClient, createRoutes } from '../src/llm/index.ts';
import { ConfigError, loadConfig } from '../src/store/config.ts';
import { callsSink, readCalls } from '../src/store/calls.ts';
import { createFsStore } from '../src/store/fs-store.ts';
import { chatOk, startFakeServer } from './helpers/fake-server.ts';
import { REPO, listFiles } from './helpers/io.ts';

const FAKE_KEY = 'sk-FAKE-secret-must-never-hit-disk-42';
let closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(closers.map((c) => c()));
  closers = [];
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-cfg-'));

describe('配置加载', () => {
  it('仓库里的示例配置合法，且只写环境变量名', () => {
    const raw = fs.readFileSync(path.join(REPO, 'soulreel.config.example.yaml'), 'utf8');
    const cfg = loadConfig(REPO, 'soulreel.config.example.yaml', false);
    expect(Object.keys(cfg.roles).sort()).toEqual([...ROLES].sort());
    expect(cfg.scene_strategy).toBe('writer');
    expect(raw).toContain('api_key_env: "SOULREEL_MAIN_API_KEY"');
    expect(raw).not.toMatch(/sk-[A-Za-z0-9]/);
  });

  it('没有配置文件：--mock 时用默认假模型配置，否则报错并提示示例配置', () => {
    const dir = tmp();
    expect(loadConfig(dir, 'soulreel.config.yaml', true).roles.writer.connection).toBe('mock');
    expect(() => loadConfig(dir, 'soulreel.config.yaml', false)).toThrow(ConfigError);
    expect(() => loadConfig(dir, 'soulreel.config.yaml', false)).toThrow('soulreel.config.example.yaml');
  });

  it('--mock 时替换连接，但保留文件里的预算与写法', () => {
    const dir = tmp();
    const text = fs.readFileSync(path.join(REPO, 'soulreel.config.example.yaml'), 'utf8').replace('max_requests_per_run: 200', 'max_requests_per_run: 7');
    fs.writeFileSync(path.join(dir, 'c.yaml'), text);
    const cfg = loadConfig(dir, 'c.yaml', true);
    expect(cfg.budget.max_requests_per_run).toBe(7);
    expect(Object.values(cfg.roles).every((r) => r.connection === 'mock')).toBe(true);
  });
});

describe('连接隔离', () => {
  const base = (url: string) =>
    ConfigSchema.parse({
      connections: {
        main: { protocol: 'openai-compatible', base_url: url, api_key_env: 'SOULREEL_TEST_KEY' },
        other: { protocol: 'mock' },
      },
      roles: Object.fromEntries(ROLES.map((r) => [r, { connection: r === 'judge' ? 'other' : 'main', model: 'm' }])),
    });

  it('缺少密钥环境变量时报出变量名', () => {
    expect(() => createRoutes(base('http://127.0.0.1:9/v1'), { env: {}, mock: false })).toThrow('SOULREEL_TEST_KEY');
  });

  it('一个连接失败时不会自动换到别的连接', async () => {
    const srv = await startFakeServer(() => ({ status: 503, body: { error: 'down' } }));
    closers.push(srv.close);
    const { routes, secrets } = createRoutes(base(srv.baseUrl), { env: { SOULREEL_TEST_KEY: FAKE_KEY }, mock: false });
    let otherCalled = 0;
    const orig = routes.judge.backend.complete.bind(routes.judge.backend);
    routes.judge.backend.complete = async (r) => (otherCalled++, orig(r));
    const llm = createLlmClient({ routes, secrets, budget: new BudgetGuard({ maxRequests: 10, maxTokens: 1e6, timeoutMs: 2000, maxTurnsPerScene: 5 }), sleep: async () => {} });
    await expect(llm.text({ role: 'writer', tag: 'w', system: '', prompt: '' })).rejects.toThrow('HTTP 503');
    expect(srv.seen).toHaveLength(3);
    expect(otherCalled).toBe(0);
  });
});

describe('密钥零落盘', () => {
  it('用假密钥跑一次（含失败调用）后，运行目录里全文搜不到该密钥', async () => {
    const srv = await startFakeServer((s) =>
      (s.body as { messages: Array<{ content: string }> }).messages[1]!.content === 'fail'
        ? { status: 400, body: { error: `invalid request from ${String(s.headers.authorization)}` } }
        : chatOk('{"ok":true}'),
    );
    closers.push(srv.close);
    const cfg = ConfigSchema.parse({
      connections: { main: { protocol: 'openai-compatible', base_url: srv.baseUrl, api_key_env: 'SOULREEL_TEST_KEY' } },
      roles: Object.fromEntries(ROLES.map((r) => [r, { connection: 'main', model: 'm' }])),
    });
    const runDir = tmp();
    const store = createFsStore(runDir, 'r1');
    const { routes, secrets } = createRoutes(cfg, { env: { SOULREEL_TEST_KEY: FAKE_KEY }, mock: false });
    const llm = createLlmClient({ routes, secrets, sink: callsSink(store), budget: new BudgetGuard({ maxRequests: 10, maxTokens: 1e6, timeoutMs: 2000, maxTurnsPerScene: 5 }) });
    await llm.text({ role: 'writer', tag: 'ok', system: 's', prompt: 'hello' });
    const err = await llm.text({ role: 'critic', tag: 'bad', system: 's', prompt: 'fail' }).catch((e) => e);
    store.writeText('error.txt', String(err.message));
    // 服务端确实收到了密钥（证明测试有效），但它没有进入任何文件
    expect(srv.seen[0]!.headers.authorization).toContain(FAKE_KEY);
    const calls = readCalls(store);
    expect(calls.map((c) => [c.tag, c.ok, c.model])).toEqual([
      ['ok', true, 'main/m'],
      ['bad', false, 'main/m'],
    ]);
    expect(calls[1]!.error).toContain('[已隐去]');
    for (const f of listFiles(runDir)) expect(fs.readFileSync(path.join(runDir, f), 'utf8')).not.toContain(FAKE_KEY);
  });
});
