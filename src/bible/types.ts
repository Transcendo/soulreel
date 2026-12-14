// 设定在内存里的样子。纯数据加纯函数，不碰文件系统。
import type { CastFront, EpisodeLog, Location, Playbook, World } from '../contracts/index.ts';

export interface CastMember {
  id: string;
  name: string;
  tier: 'core' | 'foil';
  front: CastFront;
  /** 档案正文（自由 Markdown）。 */
  body: string;
  /** 稿子里可能出现的称呼：全名、括号前的名字、括号里的名字。 */
  aliases: string[];
}

export interface Bible {
  world: World;
  playbook: Playbook;
  log: EpisodeLog;
  cast: Record<string, CastMember>;
  castIds: string[];
  locations: Record<string, Location>;
  /** 角色自己能知道的世界常识：地点和常识，不含铁律。 */
  worldCommon: string;
  /** 编剧、场务、评审看的完整设定。 */
  full: string;
  castFile: (c: CastMember) => string;
  connected: (from: string, to: string) => boolean;
  locName: (id: string) => string;
  usedLoglines: string[];
}
