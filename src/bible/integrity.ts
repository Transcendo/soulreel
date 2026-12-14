// 设定的引用完整性检查（纯函数）。每条错误写明文件和位置。
import { OFFSTAGE } from '../contracts/index.ts';
import type { CastFront, EpisodeLog, Playbook, World } from '../contracts/index.ts';

function dupes(ids: string[]): string[] {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const id of ids) (seen.has(id) ? out : seen).add(id);
  return [...out];
}

export function checkIntegrity(world: World, playbook: Playbook, log: EpisodeLog, cast: CastFront[]): string[] {
  const errors: string[] = [];
  const locIds = new Set(world.locations.map((l) => l.id));
  const castIds = new Set(cast.map((c) => c.id));

  for (const d of dupes(world.locations.map((l) => l.id))) errors.push(`world.yaml：地点 id "${d}" 重复`);
  if (locIds.has(OFFSTAGE)) errors.push(`world.yaml：地点 id 不能用保留字 "${OFFSTAGE}"`);
  for (const l of world.locations) {
    for (const to of l.connected_to) {
      if (!locIds.has(to)) errors.push(`world.yaml：地点 ${l.id} 的 connected_to 引用了不存在的地点 "${to}"`);
      else if (!world.locations.find((x) => x.id === to)!.connected_to.includes(l.id)) {
        errors.push(`world.yaml：地点相邻关系不对称：${l.id} → ${to} 存在，但 ${to} 的 connected_to 里没有 ${l.id}`);
      }
      if (to === l.id) errors.push(`world.yaml：地点 ${l.id} 不能与自己相邻`);
    }
    for (const to of l.sees_into) {
      if (!locIds.has(to)) errors.push(`world.yaml：地点 ${l.id} 的 sees_into 引用了不存在的地点 "${to}"`);
    }
  }
  for (const d of dupes(world.rules.map((r) => r.id))) errors.push(`world.yaml：铁律 id "${d}" 重复`);

  for (const d of dupes(cast.map((c) => c.id))) errors.push(`cast/：角色 id "${d}" 重复`);
  if (!cast.some((c) => c.tier === 'core')) errors.push('cast/：至少要有一个 tier 为 core 的主角');
  for (const c of cast) {
    if (!locIds.has(c.default_location)) {
      errors.push(`cast/${c.id}.md：default_location 引用了不存在的地点 "${c.default_location}"`);
    }
    for (const other of Object.keys(c.relationships)) {
      if (other === c.id) errors.push(`cast/${c.id}.md：relationships 不能指向自己`);
      else if (!castIds.has(other)) errors.push(`cast/${c.id}.md：relationships 指向不存在的角色 "${other}"`);
    }
  }

  for (const d of dupes(playbook.structure.map((s) => s.id))) errors.push(`playbook.yaml：结构段 id "${d}" 重复`);
  for (const d of dupes(playbook.engines.map((e) => e.id))) errors.push(`playbook.yaml：喜剧引擎 id "${d}" 重复`);
  for (const d of dupes(playbook.running_gags.map((g) => g.id))) errors.push(`playbook.yaml：固定梗 id "${d}" 重复`);
  if (playbook.format.scene_count[0] < 1) errors.push('playbook.yaml：format.scene_count 下限至少为 1');

  const engineIds = new Set(playbook.engines.map((e) => e.id));
  const gagIds = new Set(playbook.running_gags.map((g) => g.id));
  for (const d of dupes(log.episodes.map((e) => e.id))) errors.push(`canon/episode-log.yaml：集号 "${d}" 重复`);
  for (const e of log.episodes) {
    for (const id of e.engine_ids) if (!engineIds.has(id)) errors.push(`canon/episode-log.yaml：${e.id} 引用了不存在的喜剧引擎 "${id}"`);
    for (const id of e.gags_used) if (!gagIds.has(id)) errors.push(`canon/episode-log.yaml：${e.id} 引用了不存在的固定梗 "${id}"`);
  }
  return errors;
}
