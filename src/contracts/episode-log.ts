// canon/episode-log.yaml：已播记录（data-contracts 1.4），只由 accept 追加。
import { z } from 'zod';
import { IdSchema, SchemaVersion } from './common.ts';

export const EpisodeLogEntrySchema = z.object({
  id: z.string().regex(/^ep\d{2,}$/, '集号形如 ep01'),
  title: z.string().min(1),
  logline: z.string().min(1),
  core_gag: z.string().default(''),
  engine_ids: z.array(IdSchema).default([]),
  gags_used: z.array(IdSchema).default([]),
  guests: z.array(z.string()).default([]),
  run_id: z.string().optional(),
  accepted_at: z.string().optional(),
});
export type EpisodeLogEntry = z.infer<typeof EpisodeLogEntrySchema>;

export const EpisodeLogSchema = z.object({
  schema_version: SchemaVersion,
  episodes: z.array(EpisodeLogEntrySchema).nullish().transform((v) => v ?? []),
});
export type EpisodeLog = z.infer<typeof EpisodeLogSchema>;
