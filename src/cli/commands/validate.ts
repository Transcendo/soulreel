// soulreel validate：校验设定文件及其内部引用。
import path from 'node:path';
import { BibleError, checkEpisodeFiles, loadBible } from '../../bible/index.ts';
import type { ParsedArgs } from '../args.ts';
import type { CliIo } from '../io.ts';

export async function cmdValidate(args: ParsedArgs, io: CliIo): Promise<number> {
  const worldId = String(args.values.world);
  const worldDir = path.join(io.cwd, 'worlds', worldId);
  const bible = loadBible(worldDir);
  const errors = checkEpisodeFiles(worldDir);
  if (bible.world.id !== worldId) errors.push(`world.yaml：id "${bible.world.id}" 与 --world "${worldId}" 不一致`);
  if (errors.length) throw new BibleError(worldDir, errors);
  const core = bible.castIds.filter((id) => bible.cast[id]!.tier === 'core').length;
  io.out(
    `OK：世界 ${bible.world.id}（${bible.world.name}）校验通过：` +
      `${bible.castIds.length} 个角色（主角 ${core}）、${bible.world.locations.length} 个地点、` +
      `${bible.world.rules.length} 条铁律、${bible.playbook.engines.length} 种喜剧引擎、` +
      `${bible.playbook.running_gags.length} 个固定梗、已播 ${bible.log.episodes.length} 集。\n`,
  );
  return 0;
}
