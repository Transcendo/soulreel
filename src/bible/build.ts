// 由已校验的设定数据拼出 Bible（纯函数）。拼文本的写法从 POC 的 bible.mjs 原样移植。
import YAML from 'yaml';
import { OFFSTAGE } from '../contracts/index.ts';
import type { CastFront, EpisodeLog, Playbook, World } from '../contracts/index.ts';
import type { Bible, CastMember } from './types.ts';

export interface RawCast {
  front: CastFront;
  body: string;
}

export function aliasesOf(name: string): string[] {
  const out = new Set<string>([name.trim()]);
  const m = name.match(/^(.*?)[（(](.*?)[）)]\s*$/);
  if (m) {
    if (m[1]!.trim()) out.add(m[1]!.trim());
    if (m[2]!.trim()) out.add(m[2]!.trim());
  }
  return [...out];
}

export function buildBible(world: World, playbook: Playbook, log: EpisodeLog, rawCast: RawCast[]): Bible {
  const cast: Record<string, CastMember> = {};
  for (const { front, body } of [...rawCast].sort((a, b) => a.front.id.localeCompare(b.front.id))) {
    cast[front.id] = { id: front.id, name: front.name, tier: front.tier, front, body: body.trim(), aliases: aliasesOf(front.name) };
  }
  const locations = Object.fromEntries(world.locations.map((l) => [l.id, l]));

  const locText = world.locations
    .map((l) => `- ${l.id}（${l.name}）：${l.description} 相邻：${l.connected_to.join('、')}`)
    .join('\n');
  const loreText = world.lore.map((x) => `- ${x}`).join('\n');
  const rulesText = world.rules.map((r) => `- ${r.id}（${r.name}）：${r.when} → ${r.then}`).join('\n');
  const castFile = (c: CastMember) => {
    const { visual_anchor: _v, schema_version: _s, ...front } = c.front;
    return `### ${c.name}（id: ${c.id}，${c.tier === 'core' ? '主角' : '常驻配角'}）\n${YAML.stringify(front).trim()}\n\n${c.body}`;
  };

  const worldCommon = `【世界】${world.name}\n\n【地点】\n${locText}\n\n【人人都知道的常识】\n${loreText}`;
  const full = [
    `【剧名】${world.name}`,
    `【一句话】${world.logline}`,
    `【基调】\n${YAML.stringify(world.tone).trim()}`,
    `【地点】\n${locText}`,
    `【常识】\n${loreText}`,
    `【世界铁律】\n${rulesText}`,
    `【角色】\n\n${Object.values(cast).map(castFile).join('\n\n')}`,
    `【节目配方】\n${YAML.stringify(playbook).trim()}`,
  ].join('\n\n');

  return {
    world,
    playbook,
    log,
    cast,
    castIds: Object.keys(cast),
    locations,
    worldCommon,
    full,
    castFile,
    connected: (a, b) => a === OFFSTAGE || b === OFFSTAGE || (locations[a]?.connected_to ?? []).includes(b),
    locName: (id) => (id === OFFSTAGE ? '外面' : (locations[id]?.name ?? id)),
    usedLoglines: log.episodes.map((e) => e.logline),
  };
}
