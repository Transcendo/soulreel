// 读取设定文件，拼出给不同角色看的文本。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

export const OFFSTAGE = 'offstage';

export function loadBible(worldDir) {
  const world = YAML.parse(fs.readFileSync(path.join(worldDir, 'world.yaml'), 'utf8'));
  const playbook = YAML.parse(fs.readFileSync(path.join(worldDir, 'playbook.yaml'), 'utf8'));
  const log = YAML.parse(fs.readFileSync(path.join(worldDir, 'canon/episode-log.yaml'), 'utf8'));

  const cast = {};
  for (const f of fs.readdirSync(path.join(worldDir, 'cast')).filter((x) => x.endsWith('.md')).sort()) {
    const raw = fs.readFileSync(path.join(worldDir, 'cast', f), 'utf8');
    const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    const front = YAML.parse(m[1]);
    delete front.visual_anchor;
    delete front.schema_version;
    cast[front.id] = { id: front.id, name: front.name, tier: front.tier, front, body: m[2].trim() };
  }

  const locations = Object.fromEntries(world.locations.map((l) => [l.id, l]));
  const locText = world.locations
    .map((l) => `- ${l.id}（${l.name}）：${l.description} 相邻：${l.connected_to.join('、')}`)
    .join('\n');
  const loreText = (world.lore || []).map((x) => `- ${x}`).join('\n');
  const rulesText = world.rules.map((r) => `- ${r.id}（${r.name}）：${r.when} → ${r.then}`).join('\n');
  const castFile = (c) => `### ${c.name}（id: ${c.id}，${c.tier === 'core' ? '主角' : '常驻配角'}）\n${YAML.stringify(c.front).trim()}\n\n${c.body}`;

  // 角色自己能知道的世界常识：地点和常识，不含铁律（铁律是"编剧知道、角色不知道"的东西）。
  const worldCommon = `【世界】${world.name}\n\n【地点】\n${locText}\n\n【人人都知道的常识】\n${loreText}`;

  // 编剧、场务、评审看的完整设定。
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

  const usedLoglines = (log.episodes || []).map((e) => e.logline);

  return {
    world, playbook, cast, locations, worldCommon, full, usedLoglines,
    castFile,
    connected: (a, b) => a === OFFSTAGE || b === OFFSTAGE || (locations[a]?.connected_to || []).includes(b),
    locName: (id) => (id === OFFSTAGE ? '外面' : locations[id]?.name || id),
  };
}
