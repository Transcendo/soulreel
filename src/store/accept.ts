// 签收：唯一写入集目录定稿文件、追加 canon/episode-log.yaml 的操作，只由 soulreel accept 调用（必须由人显式执行）。
// 先全部校验，再写：运行目录的定稿要完整且属于这一集；这一集没签收过；集目录里还没有任何定稿文件。
import path from 'node:path';
import {
  EpisodeLogSchema,
  OutlineSchema,
  PremiseSchema,
  SCHEMA_VERSION,
  ScriptSchema,
  type EpisodeLogEntry,
  type Outline,
  type Premise,
  type Script,
} from '../contracts/index.ts';
import { createFsStore } from './fs-store.ts';
import { acquireLock } from './lock.ts';
import { FINAL_FILES, episodeDir, episodeRunDir, worldDir } from './paths.ts';
import { pathExists } from './user-files.ts';

export const EPISODE_LOG_FILE = 'canon/episode-log.yaml';

/** 签收被拒绝：原因写在消息里，什么都没有写入。 */
export class AcceptError extends Error {}

export interface AcceptResult {
  entry: EpisodeLogEntry;
  copied: string[];
  episodeDir: string;
  logFile: string;
}

export function acceptEpisode(input: {
  root: string;
  worldId: string;
  episodeId: string;
  runId: string;
  makeEntry: (p: { premise: Premise; outline?: Outline; script: Script }) => EpisodeLogEntry;
}): AcceptResult {
  const { root, worldId, episodeId, runId } = input;
  const rel = (p: string) => path.relative(root, p) || '.';
  const runDir = episodeRunDir(root, worldId, episodeId, runId);
  if (!pathExists(runDir)) throw new AcceptError(`找不到运行目录 ${rel(runDir)}`);
  const release = acquireLock(runDir);
  try {
    const run = createFsStore(runDir, runId, rel(runDir));
    const premise = run.readYaml('premise.yaml', PremiseSchema);
    const outline = run.readYaml('outline.yaml', OutlineSchema);
    const script = run.readJson('script.json', ScriptSchema);
    const scriptMd = run.readText('script.md');
    if (!premise || !script || scriptMd === undefined) {
      throw new AcceptError(`${rel(runDir)} 还没有完整的定稿（需要 premise.yaml、script.md、script.json）；先跑完 polish`);
    }
    if (script.world_id !== worldId || script.episode_id !== episodeId) {
      throw new AcceptError(`script.json 属于 ${script.world_id}/${script.episode_id}，与要签收的 ${worldId}/${episodeId} 不一致`);
    }
    const wdir = worldDir(root, worldId);
    const world = createFsStore(wdir, runId, rel(wdir));
    const log = world.readYaml(EPISODE_LOG_FILE, EpisodeLogSchema) ?? { schema_version: SCHEMA_VERSION, episodes: [] };
    if (log.episodes.some((e) => e.id === episodeId)) throw new AcceptError(`${episodeId} 已经签收过（见 ${world.describe(EPISODE_LOG_FILE)}），不能重复签收`);
    const edir = episodeDir(root, worldId, episodeId);
    const existing = FINAL_FILES.filter((f) => pathExists(path.join(edir, f)));
    if (existing.length) throw new AcceptError(`${rel(edir)} 下已有 ${existing.join('、')}，不覆盖；如确需重签，请先由人移走这些文件`);
    const entry = input.makeEntry({ premise, outline, script });

    const ep = createFsStore(edir, runId, rel(edir));
    ep.writeYaml('premise.yaml', premise);
    if (outline) ep.writeYaml('outline.yaml', outline);
    ep.writeText('script.md', scriptMd);
    ep.writeJson('script.json', script);
    world.writeYaml(EPISODE_LOG_FILE, { ...log, episodes: [...log.episodes, entry] });
    return {
      entry,
      copied: ['premise.yaml', ...(outline ? ['outline.yaml'] : []), 'script.md', 'script.json'],
      episodeDir: rel(edir),
      logFile: world.describe(EPISODE_LOG_FILE),
    };
  } finally {
    release();
  }
}
