// run.yaml：本次运行的配置快照——写法、各角色所用的"连接名/模型名"、预算、确认点是否被自动跳过。
import { RunManifestSchema, SCHEMA_VERSION, type Budget, type CheckpointName, type RunManifest } from '../contracts/index.ts';
import type { RunStore } from './types.ts';

export const MANIFEST_FILE = 'run.yaml';

export interface ManifestInit {
  kind: RunManifest['kind'];
  worldId: string;
  episodeId?: string;
  budget: Budget;
}

export function readManifest(store: RunStore): RunManifest | undefined {
  return store.readYaml(MANIFEST_FILE, RunManifestSchema);
}

export function updateManifest(store: RunStore, init: ManifestInit, patch: (m: RunManifest) => void, now = () => new Date()): RunManifest {
  const at = now().toISOString();
  const m =
    readManifest(store) ??
    RunManifestSchema.parse({
      schema_version: SCHEMA_VERSION,
      run_id: store.runId,
      kind: init.kind,
      world_id: init.worldId,
      episode_id: init.episodeId,
      created_at: at,
      updated_at: at,
      budget: init.budget,
    });
  patch(m);
  m.updated_at = at;
  store.writeYaml(MANIFEST_FILE, RunManifestSchema.parse(m));
  return m;
}

/** 记录一个确认点是由人还是由 --auto 通过的。 */
export function recordCheckpoint(m: RunManifest, name: CheckpointName, mode: 'human' | 'auto', value?: string, at = new Date().toISOString()): void {
  m.checkpoints[name] = { mode, at, ...(value !== undefined ? { value } : {}) };
  if (mode === 'auto' && !m.auto_skipped.includes(name)) m.auto_skipped.push(name);
}
