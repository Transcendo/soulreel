// 单写锁：同一运行目录同一时间只允许一个进程写入。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const LOCK_FILE = '.lock';

export class LockError extends Error {}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** 取得运行目录的写锁，返回释放函数。已被（仍在运行的）进程持有时抛出 LockError；持有者已退出的残留锁会被接管。 */
export function acquireLock(dir: string): () => void {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, LOCK_FILE);
  const info = JSON.stringify({ pid: process.pid, host: os.hostname(), started_at: new Date().toISOString() });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, info, { flag: 'wx' });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        try {
          const cur = JSON.parse(fs.readFileSync(file, 'utf8')) as { pid: number };
          if (cur.pid === process.pid) fs.unlinkSync(file);
        } catch {
          // 锁文件已不在，无需处理
        }
        process.off('exit', release);
      };
      process.on('exit', release);
      return release;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      let holder: { pid?: number; started_at?: string } = {};
      try {
        holder = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        // 锁文件损坏：当作残留锁处理
      }
      if (holder.pid && alive(holder.pid)) {
        throw new LockError(
          `运行目录 ${dir} 正被进程 ${holder.pid} 写入（自 ${holder.started_at ?? '未知时间'}）。同一运行目录同一时间只允许一个进程写入；请等它结束，或换一个 --run。`,
        );
      }
      fs.rmSync(file, { force: true });
    }
  }
  throw new LockError(`无法取得运行目录 ${dir} 的写锁`);
}
