// 签收时追加到已播记录的那一条（纯函数）。用于以后的点子去重：戏核、用过的引擎与固定梗、客串。
import type { Bible } from '../bible/types.ts';
import { EpisodeLogEntrySchema, type EpisodeLogEntry, type Outline, type Premise, type Script } from '../contracts/index.ts';

export function logEntry(input: { episodeId: string; runId: string; premise: Premise; outline?: Outline; script: Script; bible: Bible; at: string }): EpisodeLogEntry {
  const { episodeId, runId, premise, outline, script, bible, at } = input;
  const known = new Set(bible.playbook.running_gags.map((g) => g.id));
  const gags = [...new Set((outline?.scenes ?? []).flatMap((s) => s.gags))].filter((g) => known.has(g));
  const guests = (outline?.guests.length ? outline.guests : premise.guests).map((g) => g.name);
  return EpisodeLogEntrySchema.parse({
    id: episodeId,
    title: script.title || outline?.title || premise.logline,
    logline: premise.logline,
    core_gag: outline?.ending.payoff ?? premise.ending,
    engine_ids: premise.seed.engine_ids,
    gags_used: gags,
    guests,
    run_id: runId,
    accepted_at: at,
  });
}
