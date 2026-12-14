import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { ModelCallError, createClaudeCliBackend } from '../src/llm/index.ts';
import type { ChildLike, SpawnFn } from '../src/llm/claude-cli.ts';
import type { BackendRequest } from '../src/llm/types.ts';

interface FakeRun {
  command: string;
  args: string[];
  cwd: string;
  stdin: string;
  killed?: string;
}

/** 假的 spawn：不启动任何进程，按脚本吐出 stdout 或报错。 */
function fakeSpawn(script: (run: FakeRun, child: { out: (s: string) => void; close: () => void; error: (e: Error) => void }) => void) {
  const runs: FakeRun[] = [];
  const spawn: SpawnFn = (command, args, opts) => {
    const ev = new EventEmitter();
    const stdout = new EventEmitter();
    const stderr = new EventEmitter();
    const run: FakeRun = { command, args, cwd: opts.cwd, stdin: '' };
    runs.push(run);
    const child = {
      stdout: { on: (e: 'data', cb: (d: string) => void) => stdout.on(e, cb) },
      stderr: { on: (e: 'data', cb: (d: string) => void) => stderr.on(e, cb) },
      stdin: {
        end: (d: string) => {
          run.stdin = d;
          queueMicrotask(() =>
            script(run, {
              out: (s) => stdout.emit('data', s),
              close: () => ev.emit('close', 0),
              error: (e) => ev.emit('error', e),
            }),
          );
        },
      },
      on: (e: string, cb: (...a: unknown[]) => void) => ev.on(e, cb),
      kill: (sig: string) => {
        run.killed = sig;
      },
    } as unknown as ChildLike;
    return child;
  };
  return { spawn, runs };
}

const req = (over: Partial<BackendRequest> = {}): BackendRequest => ({
  role: 'writer',
  tag: 't',
  model: 'opus',
  system: '系统提示',
  prompt: '用户提示',
  timeoutMs: 5000,
  ...over,
});

describe('claude-cli 适配器（用假的子进程替身）', () => {
  it('在中性目录里调用 claude -p，关掉工具与 MCP，从 stdin 送提示，解析输出与用量', async () => {
    const { spawn, runs } = fakeSpawn((_r, c) => {
      c.out(JSON.stringify({ result: '剧本正文', duration_ms: 42, total_cost_usd: 0.01, usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 7 } }));
      c.close();
    });
    const b = createClaudeCliBackend({ cwd: '/tmp/neutral', spawn });
    const r = await b.complete(req({ effort: 'low' }));
    expect(r).toEqual({ text: '剧本正文', ms: 42, costUsd: 0.01, tokensIn: 15, tokensOut: 7 });
    const run = runs[0]!;
    expect(run.command).toBe('claude');
    expect(run.cwd).toBe('/tmp/neutral');
    expect(run.stdin).toBe('用户提示');
    expect(run.args.slice(0, 5)).toEqual(['-p', '--model', 'opus', '--system-prompt', '系统提示']);
    for (const flag of ['--tools', '--strict-mcp-config', '--setting-sources', '--disable-slash-commands', '--no-session-persistence']) {
      expect(run.args).toContain(flag);
    }
    expect(run.args.slice(-2)).toEqual(['--effort', 'low']);
  });

  it('模型报错或输出不是 JSON 时抛出可重试的错误', async () => {
    const isErr = createClaudeCliBackend({ cwd: '/x', spawn: fakeSpawn((_r, c) => (c.out('{"is_error":true,"result":"overloaded"}'), c.close())).spawn });
    const e1 = await isErr.complete(req()).catch((e) => e);
    expect(e1).toBeInstanceOf(ModelCallError);
    expect(e1.retryable).toBe(true);
    expect(e1.message).toContain('overloaded');
    const garbage = createClaudeCliBackend({ cwd: '/x', spawn: fakeSpawn((_r, c) => (c.out('oops'), c.close())).spawn });
    await expect(garbage.complete(req())).rejects.toThrow('不是 JSON');
  });

  it('超时会杀掉子进程', async () => {
    const { spawn, runs } = fakeSpawn(() => {});
    const b = createClaudeCliBackend({ cwd: '/x', spawn });
    const e = await b.complete(req({ timeoutMs: 20 })).catch((x) => x);
    expect(e.message).toContain('超时');
    expect(e.retryable).toBe(true);
    expect(runs[0]!.killed).toBe('SIGKILL');
  });

  it('找不到 claude 命令时不重试', async () => {
    const b = createClaudeCliBackend({
      cwd: '/x',
      spawn: fakeSpawn((_r, c) => c.error(Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' }))).spawn,
    });
    const e = await b.complete(req()).catch((x) => x);
    expect(e.retryable).toBe(false);
  });
});
