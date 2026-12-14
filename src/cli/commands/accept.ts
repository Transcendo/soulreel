// soulreel accept：签收一集。必须由人显式执行，集号与运行 id 都要写明，不取默认值；不调用模型。
import { loadBible } from '../../bible/index.ts';
import { logEntry } from '../../stages/accept.ts';
import { AcceptError, acceptEpisode, worldDir } from '../../store/index.ts';
import { UsageError, type ParsedArgs } from '../args.ts';
import type { CliIo } from '../io.ts';

export async function cmdAccept(args: ParsedArgs, io: CliIo): Promise<number> {
  const worldId = String(args.values.world);
  const episodeId = args.values.episode ? String(args.values.episode) : undefined;
  const runId = args.values.run ? String(args.values.run) : undefined;
  if (!episodeId || !runId) throw new UsageError('签收必须写明集号和运行：soulreel accept --episode <epXX> --run <id>');
  const bible = loadBible(worldDir(io.cwd, worldId));
  try {
    const r = acceptEpisode({
      root: io.cwd,
      worldId,
      episodeId,
      runId,
      makeEntry: ({ premise, outline, script }) => logEntry({ episodeId, runId, premise, outline, script, bible, at: new Date().toISOString() }),
    });
    io.out(`已签收 ${episodeId}《${r.entry.title}》：${r.copied.join('、')} → ${r.episodeDir}\n`);
    io.out(`已追加已播记录 → ${r.logFile}\n`);
    return 0;
  } catch (e) {
    if (e instanceof AcceptError) throw new UsageError(e.message);
    throw e;
  }
}
