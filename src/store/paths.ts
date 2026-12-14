// 运行目录布局（architecture 第 6 节）：
//   worlds/<world>/episodes/<epXX>/runs/<run-id>/   一集的过程产物
//   experiments/runs/<run-id>/                      对照实验的过程产物（不在世界目录里）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EpisodeLog } from '../contracts/index.ts';

export const FINAL_FILES = ['premise.yaml', 'outline.yaml', 'script.md', 'script.json'] as const;

export class PathError extends Error {}

export function checkEpisodeId(id: string): string {
  if (!/^ep\d{2,}$/.test(id)) throw new PathError(`集号 "${id}" 不合法，应形如 ep02`);
  return id;
}

export function checkRunId(id: string): string {
  if (!/^[A-Za-z0-9][\w.-]*$/.test(id) || id.includes('..')) throw new PathError(`运行 id "${id}" 不合法：只能用字母、数字、点、下划线和连字符`);
  return id;
}

export const worldDir = (root: string, worldId: string) => path.join(root, 'worlds', worldId);
export const episodeDir = (root: string, worldId: string, episodeId: string) => path.join(worldDir(root, worldId), 'episodes', checkEpisodeId(episodeId));
export const episodeRunDir = (root: string, worldId: string, episodeId: string, runId: string) =>
  path.join(episodeDir(root, worldId, episodeId), 'runs', checkRunId(runId));
export const experimentRunDir = (root: string, runId: string) => path.join(root, 'experiments', 'runs', checkRunId(runId));

/** 下一个可用的集号：不在已播记录里，且集目录下还没有任何定稿文件。 */
export function nextEpisodeId(root: string, worldId: string, log: EpisodeLog): string {
  const aired = new Set(log.episodes.map((e) => e.id));
  for (let n = 1; ; n++) {
    const id = `ep${String(n).padStart(2, '0')}`;
    const dir = path.join(worldDir(root, worldId), 'episodes', id);
    if (!aired.has(id) && !FINAL_FILES.some((f) => fs.existsSync(path.join(dir, f)))) return id;
  }
}

/** claude-cli 适配器用的中性工作目录：空目录，没有项目规则。 */
export function ensureNeutralDir(): string {
  const dir = path.join(os.tmpdir(), 'soulreel-neutral');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
