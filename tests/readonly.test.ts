// 设定只读：除 accept 外，任何命令都不得在 worlds/<id>/ 下写入 runs/ 以外的位置。
// 做法：跑一遍各命令前后，对世界目录（排除 runs/）做全量指纹比对。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, listFiles, tempRoot } from './helpers/io.ts';

function fingerprint(dir: string): Record<string, string> {
  return Object.fromEntries(
    listFiles(dir)
      .filter((f) => !f.split(path.sep).includes('runs'))
      .map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')]),
  );
}

/** 除 accept 以外的全部命令（随里程碑补全）。 */
export const NON_ACCEPT_COMMANDS: string[][] = [
  ['validate'],
  ['premise', '--n', '4'],
  ['premise', '--auto'],
  ['outline'],
  ['outline', '--approve'],
  ['write', '--strategy', 'writer'],
  ['premise', '--auto', '--run', 'direct'],
  ['write', '--strategy', 'direct', '--run', 'direct'],
  ['polish'],
  ['polish', '--run', 'direct', '--max-rounds', '2'],
  ['premise', '--auto', '--run', 'staged'],
  ['outline', '--approve', '--run', 'staged'],
  ['write', '--strategy', 'staged', '--run', 'staged'],
  ['polish', '--run', 'staged'],
  ['experiment', '--premises', '1', '--auto', '--run', 'x1'],
  ['eval', 'report', '--run', 'x1'],
  ['run', '--auto', '--run', 'auto1'],
];

describe('设定只读', () => {
  it('除 accept 外的命令不改动世界目录（runs/ 除外）', async () => {
    const root = tempRoot();
    const world = path.join(root, 'worlds/mini');
    const before = fingerprint(world);
    for (const argv of NON_ACCEPT_COMMANDS) {
      const r = await cli(root, [...argv, '--world', 'mini', '--mock']);
      expect(r.code, `${argv.join(' ')}\n${r.err}`).toBe(0);
    }
    expect(fingerprint(world)).toEqual(before);
  });
});
