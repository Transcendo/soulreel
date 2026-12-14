// claude-cli 适配器：调用本机的 `claude -p`（从 POC 的 llm.mjs 移植，经验 10）。
// 每次调用都在一个中性的空目录里运行，关掉工具、MCP、项目规则，只保留我们给的系统提示。
// 子进程通过可注入的 spawn 启动，测试里用替身，不会真的启动 claude。
import { spawn as nodeSpawn } from 'node:child_process';
import { ModelCallError } from './errors.ts';
import type { BackendRequest, BackendResponse, ModelBackend } from './types.ts';

export interface ChildLike {
  stdout: { on(ev: 'data', cb: (d: Buffer | string) => void): unknown };
  stderr: { on(ev: 'data', cb: (d: Buffer | string) => void): unknown };
  stdin: { end(data: string): unknown };
  on(ev: 'error', cb: (e: Error) => void): unknown;
  on(ev: 'close', cb: (code: number | null) => void): unknown;
  kill(signal?: NodeJS.Signals): unknown;
}

export type SpawnFn = (command: string, args: string[], opts: { cwd: string; stdio: ['pipe', 'pipe', 'pipe'] }) => ChildLike;

export interface ClaudeCliOptions {
  command?: string;
  /** 中性工作目录（由 cli 层建好传入）。 */
  cwd: string;
  spawn?: SpawnFn;
}

export function claudeArgs(req: Pick<BackendRequest, 'model' | 'system' | 'effort'>): string[] {
  const args = [
    '-p',
    '--model',
    req.model,
    '--system-prompt',
    req.system,
    '--tools',
    '',
    '--strict-mcp-config',
    '--mcp-config',
    '{"mcpServers":{}}',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--output-format',
    'json',
  ];
  if (req.effort) args.push('--effort', req.effort);
  return args;
}

export function createClaudeCliBackend(opts: ClaudeCliOptions): ModelBackend {
  const command = opts.command ?? 'claude';
  const spawn: SpawnFn = opts.spawn ?? ((c, a, o) => nodeSpawn(c, a, o) as unknown as ChildLike);

  return {
    protocol: 'claude-cli',
    complete(req: BackendRequest): Promise<BackendResponse> {
      return new Promise((resolve, reject) => {
        let child: ChildLike;
        try {
          child = spawn(command, claudeArgs(req), { cwd: opts.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
        } catch (e) {
          reject(new ModelCallError(`无法启动 ${command}：${(e as Error).message}`, false));
          return;
        }
        let out = '';
        let err = '';
        let settled = false;
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          fn();
        };
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          finish(() => reject(new ModelCallError(`超时（${req.timeoutMs} ms）`, true)));
        }, req.timeoutMs);
        child.stdout.on('data', (d) => (out += String(d)));
        child.stderr.on('data', (d) => (err += String(d)));
        child.on('error', (e) => finish(() => reject(new ModelCallError(`${command} 进程出错：${e.message}`, (e as NodeJS.ErrnoException).code !== 'ENOENT'))));
        child.on('close', () =>
          finish(() => {
            let env: { is_error?: boolean; result?: unknown; subtype?: string; duration_ms?: number; total_cost_usd?: number; usage?: Record<string, number> };
            try {
              env = JSON.parse(out);
            } catch {
              reject(new ModelCallError(`命令行输出不是 JSON：${out.slice(0, 200)} ${err.slice(0, 200)}`, true));
              return;
            }
            if (env.is_error || typeof env.result !== 'string') {
              reject(new ModelCallError(`模型报错：${String(env.result ?? env.subtype).slice(0, 300)}`, true));
              return;
            }
            const u = env.usage ?? {};
            resolve({
              text: env.result,
              ms: env.duration_ms ?? 0,
              costUsd: env.total_cost_usd ?? 0,
              tokensIn: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
              tokensOut: u.output_tokens ?? 0,
            });
          }),
        );
        child.stdin.end(req.prompt);
      });
    },
  };
}
