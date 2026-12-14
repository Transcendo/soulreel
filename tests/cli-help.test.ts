import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { runCli } from '../src/cli/app.ts';
import { COMMANDS } from '../src/cli/help.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('soulreel --help', () => {
  it('列出第 5 节的全部命令', async () => {
    let out = '';
    const code = await runCli(['--help'], { cwd: ROOT, env: {}, out: (s) => (out += s), err: () => {} });
    expect(code).toBe(0);
    for (const name of ['validate', 'premise', 'outline', 'write', 'polish', 'accept', 'run', 'experiment', 'eval blind', 'eval report']) {
      expect(out).toContain(name);
    }
    expect(COMMANDS).toHaveLength(10);
    expect(out).toContain('实验性');
  });

  it('作为独立进程运行 node src/cli/main.ts --help', () => {
    const out = execFileSync(process.execPath, ['src/cli/main.ts', '--help'], { cwd: ROOT, encoding: 'utf8' });
    expect(out).toContain('soulreel');
    expect(out).toContain('eval report');
  });

  it('未知命令以非零码退出', async () => {
    let err = '';
    const code = await runCli(['nope'], { cwd: ROOT, env: {}, out: () => {}, err: (s) => (err += s) });
    expect(code).toBe(2);
    expect(err).toContain('未知命令');
  });
});
