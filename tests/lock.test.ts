import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCK_FILE, LockError, acquireLock } from '../src/store/index.ts';
import { REPO } from './helpers/io.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-lock-'));

describe('单写锁', () => {
  it('同一运行目录不能被同时持有两次；释放后可再取', () => {
    const dir = tmp();
    const release = acquireLock(dir);
    expect(() => acquireLock(dir)).toThrow(LockError);
    release();
    expect(fs.existsSync(path.join(dir, LOCK_FILE))).toBe(false);
    acquireLock(dir)();
  });

  it('另一个进程持锁时报错并写明它的进程号；它退出后残留的锁可被接管', async () => {
    const dir = tmp();
    const script = `import { acquireLock } from ${JSON.stringify(path.join(REPO, 'src/store/lock.ts'))};
acquireLock(${JSON.stringify(dir)});
process.stdout.write('locked\\n');
setTimeout(() => {}, 60000);`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((resolve, reject) => {
      child.stdout.on('data', (d) => String(d).includes('locked') && resolve());
      child.on('exit', (c) => reject(new Error(`子进程提前退出 ${c}`)));
    });
    try {
      const err = (() => {
        try {
          acquireLock(dir);
        } catch (e) {
          return e as Error;
        }
      })();
      expect(err).toBeInstanceOf(LockError);
      expect(err!.message).toContain(String(child.pid));
      expect(err!.message).toContain('只允许一个进程写入');
    } finally {
      child.kill('SIGKILL');
      await new Promise((r) => child.once('exit', r));
    }
    // 被强杀的进程来不及删锁文件，留下的是残留锁
    expect(fs.existsSync(path.join(dir, LOCK_FILE))).toBe(true);
    acquireLock(dir)();
  });
});
