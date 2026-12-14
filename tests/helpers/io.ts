// 测试用的命令行 io 替身与小工具。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCli } from '../../src/cli/app.ts';

export const REPO = path.resolve(import.meta.dirname, '../..');
export const FIXTURES = path.join(REPO, 'tests/fixtures');

export interface CliResult {
  code: number;
  out: string;
  err: string;
}

export async function cli(cwd: string, argv: string[], env: NodeJS.ProcessEnv = {}, extra: Record<string, unknown> = {}): Promise<CliResult> {
  let out = '';
  let err = '';
  const code = await runCli(argv, { cwd, env, out: (s) => (out += s), err: (s) => (err += s), ...extra });
  return { code, out, err };
}

/** 建一个临时仓库根目录：复制指定世界进 worlds/，以及 eval/rubric.yaml（如果存在）。 */
export function tempRoot(worlds: Record<string, string> = { mini: path.join(FIXTURES, 'worlds/mini') }): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-test-'));
  for (const [id, src] of Object.entries(worlds)) fs.cpSync(src, path.join(root, 'worlds', id), { recursive: true });
  const rubric = path.join(REPO, 'eval/rubric.yaml');
  if (fs.existsSync(rubric)) fs.cpSync(rubric, path.join(root, 'eval/rubric.yaml'));
  return root;
}

/** 列出目录下全部文件（相对路径，排序）。 */
export function listFiles(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base));
    else out.push(path.relative(base, p));
  }
  return out.sort();
}
