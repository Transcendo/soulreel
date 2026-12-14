// 命令行的装配：读设定与配置、定位运行目录、加锁、接上模型与调用日志。
import path from 'node:path';
import YAML from 'yaml';
import { loadBible, type Bible } from '../bible/index.ts';
import type { Config, Role } from '../contracts/index.ts';
import { BudgetGuard, createLlmClient, createRoutes, type MockFixtures } from '../llm/index.ts';
import type { LlmClient } from '../llm/types.ts';
import {
  acquireLock,
  callsSink,
  createFsStore,
  ensureNeutralDir,
  episodeRunDir,
  experimentRunDir,
  loadConfig,
  nextEpisodeId,
  readUserText,
  updateManifest,
  worldDir,
  type ManifestInit,
  type RunStore,
} from '../store/index.ts';
import type { RunManifest } from '../contracts/index.ts';
import { UsageError, type ParsedArgs } from './args.ts';
import type { CliIo } from './io.ts';

export const DEFAULT_RUN_ID = 'r1';

export interface BaseContext {
  root: string;
  worldId: string;
  worldDir: string;
  bible: Bible;
  config: Config;
  mock: boolean;
}

export interface RunContext extends BaseContext {
  runId: string;
  runDir: string;
  store: RunStore;
  llm: LlmClient;
  budget: BudgetGuard;
  manifest: (patch: (m: RunManifest) => void) => RunManifest;
}

export interface EpisodeContext extends RunContext {
  episodeId: string;
}

export function baseContext(args: ParsedArgs, io: CliIo): BaseContext {
  const root = io.cwd;
  const worldId = String(args.values.world);
  const dir = worldDir(root, worldId);
  const bible = loadBible(dir);
  if (bible.world.id !== worldId) throw new UsageError(`world.yaml 里的 id "${bible.world.id}" 与 --world "${worldId}" 不一致`);
  const mock = Boolean(args.values.mock);
  const config = loadConfig(root, String(args.values.config), mock);
  return { root, worldId, worldDir: dir, bible, config, mock };
}

function mockFixtures(io: CliIo): MockFixtures | undefined {
  const file = io.env.SOULREEL_MOCK_FIXTURES;
  if (!file) return undefined;
  const text = readUserText(io.cwd, file);
  if (text === undefined) throw new UsageError(`找不到 SOULREEL_MOCK_FIXTURES 指定的文件 ${file}`);
  return YAML.parse(text) as MockFixtures;
}

function needsNeutralDir(config: Config, mock: boolean): boolean {
  return !mock && Object.values(config.roles).some((r) => config.connections[r.connection]?.protocol === 'claude-cli');
}

/** 打开一个运行目录：加写锁，装好模型客户端（日志写进 calls.jsonl）。用完必须调用 release。 */
export function openRun(base: BaseContext, io: CliIo, runDir: string, runId: string, init: ManifestInit, budgetScale = 1): RunContext & { release: () => void } {
  const release = acquireLock(runDir);
  try {
    const store = createFsStore(runDir, runId, path.relative(base.root, runDir) || '.');
    const b = base.config.budget;
    // 对照实验一次跑"点子数 × 线数"集，请求数与 token 上限按这个倍数放大；每场回合上限与单次超时不变。
    const budget = new BudgetGuard({
      maxRequests: b.max_requests_per_run * budgetScale,
      maxTokens: b.max_tokens_per_run * budgetScale,
      timeoutMs: b.request_timeout_ms,
      maxTurnsPerScene: b.max_turns_per_scene,
    });
    const { routes, secrets } = createRoutes(base.config, {
      env: io.env,
      mock: base.mock,
      mockFixtures: base.mock ? mockFixtures(io) : undefined,
      neutralDir: needsNeutralDir(base.config, base.mock) ? ensureNeutralDir() : undefined,
    });
    const llm = createLlmClient({ routes, secrets, budget, sink: callsSink(store), maxAttempts: base.mock ? 1 : 3 });
    const manifest = (patch: (m: RunManifest) => void) =>
      updateManifest(store, init, (m) => {
        m.models = llm.models() as Record<Role, string>;
        m.budget = base.config.budget;
        patch(m);
      });
    return { ...base, runId, runDir, store, llm, budget, manifest, release };
  } catch (e) {
    release();
    throw e;
  }
}

export function episodeOf(args: ParsedArgs, base: BaseContext): { episodeId: string; runId: string } {
  const episodeId = args.values.episode ? String(args.values.episode) : nextEpisodeId(base.root, base.worldId, base.bible.log);
  const runId = args.values.run ? String(args.values.run) : DEFAULT_RUN_ID;
  return { episodeId, runId };
}

/** 在一集的运行目录里执行 fn，结束后释放写锁。 */
export async function withEpisodeRun<T>(args: ParsedArgs, io: CliIo, fn: (ctx: EpisodeContext) => Promise<T>): Promise<T> {
  const base = baseContext(args, io);
  const { episodeId, runId } = episodeOf(args, base);
  const dir = episodeRunDir(base.root, base.worldId, episodeId, runId);
  const ctx = openRun(base, io, dir, runId, { kind: 'episode', worldId: base.worldId, episodeId, budget: base.config.budget });
  try {
    return await fn({ ...ctx, episodeId });
  } finally {
    ctx.release();
  }
}

/** 在对照实验的运行目录里执行 fn。 */
export async function withExperimentRun<T>(args: ParsedArgs, io: CliIo, runId: string, fn: (ctx: RunContext) => Promise<T>, budgetScale = 1): Promise<T> {
  const base = baseContext(args, io);
  const dir = experimentRunDir(base.root, runId);
  const ctx = openRun(base, io, dir, runId, { kind: 'experiment', worldId: base.worldId, budget: base.config.budget }, budgetScale);
  try {
    return await fn(ctx);
  } finally {
    ctx.release();
  }
}

/** 下一条命令的提示里统一带上世界、集号和运行 id。 */
export function nextCommand(ctx: { worldId: string; episodeId?: string; runId: string; mock: boolean }, cmd: string, extra = ''): string {
  const parts = ['soulreel', cmd];
  if (ctx.worldId !== 'lighthouse-bistro') parts.push('--world', ctx.worldId);
  if (ctx.episodeId) parts.push('--episode', ctx.episodeId);
  parts.push('--run', ctx.runId);
  if (ctx.mock) parts.push('--mock');
  if (extra) parts.push(extra);
  return parts.join(' ');
}
