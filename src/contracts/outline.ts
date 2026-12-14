// outline.yaml：大纲（data-contracts 2.2）。
import { z } from 'zod';
import { IdSchema, SchemaVersion } from './common.ts';
import { GuestListSchema, PremiseIdSchema } from './premise.ts';

export const PropStateSchema = z.object({
  name: z.string().min(1),
  at: z.string().min(1),
  holder: z.string().nullable().default(null),
  state: z.string().default(''),
});
export type PropState = z.infer<typeof PropStateSchema>;

export const FactSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  known_by: z.array(z.string()).default([]),
});
export type Fact = z.infer<typeof FactSchema>;

export const InitialStateSchema = z.object({
  time: z.string().default(''),
  positions: z.record(z.string(), z.string()),
  props: z.record(z.string(), PropStateSchema).default({}),
  facts: z.array(FactSchema).default([]),
});
export type InitialState = z.infer<typeof InitialStateSchema>;

export const SceneIdSchema = z.string().regex(/^s\d{2,}$/, '场次 id 形如 s01');

export const OutlineSceneSchema = z.object({
  id: SceneIdSchema,
  structure_id: IdSchema,
  location: IdSchema,
  time: z.string().default(''),
  positions: z.record(z.string(), z.string()),
  purpose: z.string().min(1),
  change: z.string().min(1, '每场戏必须写明结束时什么变了'),
  goals: z.record(z.string(), z.string()).default({}),
  info_gap: z.array(z.string()).default([]),
  must_happen: z.array(z.string()).default([]),
  must_not: z.array(z.string()).default([]),
  gags: z.array(z.string()).default([]),
  /** 仅在 scene_strategy 为 mixed 时生效。 */
  strategy: z.enum(['writer', 'staged']).optional(),
});
export type OutlineScene = z.infer<typeof OutlineSceneSchema>;

export const EndingSchema = z.object({
  payoff: z.string().min(1),
  reset: z.string().min(1),
});

export const OutlineSchema = z.object({
  schema_version: SchemaVersion,
  episode_id: z.string().min(1),
  title: z.string().min(1),
  premise_id: PremiseIdSchema,
  guests: GuestListSchema,
  initial_state: InitialStateSchema,
  scenes: z.array(OutlineSceneSchema).min(1),
  ending: EndingSchema,
});
export type Outline = z.infer<typeof OutlineSchema>;

/** showrunner 输出的大纲：集号、点子 id 和版本号由代码补上。 */
export const OutlineOutputSchema = OutlineSchema.omit({ schema_version: true, episode_id: true, premise_id: true });
export type OutlineOutput = z.infer<typeof OutlineOutputSchema>;

/** critic 对大纲结构的意见。 */
export const OutlineCritiqueSchema = z.object({
  verdict: z.enum(['pass', 'revise']),
  issues: z
    .array(
      z.object({
        scene_id: z.union([z.string(), z.number()]).transform(String).default(''),
        issue: z.string(),
        suggest: z.string().default(''),
      }),
    )
    .default([]),
});
export type OutlineCritique = z.infer<typeof OutlineCritiqueSchema>;
