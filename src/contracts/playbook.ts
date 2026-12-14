// playbook.yaml：节目配方（data-contracts 1.3）。
import { z } from 'zod';
import { IdSchema, RangeSchema, SchemaVersion } from './common.ts';

const Entry = z.object({ id: IdSchema, desc: z.string().min(1) });

export const PlaybookSchema = z.object({
  schema_version: SchemaVersion,
  format: z.object({
    target_runtime_min: z.number().positive(),
    scene_count: RangeSchema,
    script_chars: RangeSchema,
    max_locations: z.number().int().positive(),
    max_speaking_roles: z.number().int().positive(),
    max_guests: z.number().int().nonnegative(),
  }),
  structure: z.array(Entry).min(1),
  engines: z.array(Entry).min(1),
  running_gags: z.array(Entry).default([]),
  never: z.array(z.string()).default([]),
});
export type Playbook = z.infer<typeof PlaybookSchema>;
