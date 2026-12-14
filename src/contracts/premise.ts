// premise.yaml / premises.yaml：点子（data-contracts 2.1）。
import { z } from 'zod';
import { IdSchema, SchemaVersion } from './common.ts';

export const GuestSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  persona: z.string().default(''),
  secret: z.string().default(''),
});
export type Guest = z.infer<typeof GuestSchema>;

/** 模型常把"没有客串"写成一个各字段为空的占位项，这里先滤掉。 */
export const GuestListSchema = z.preprocess(
  (v) => (Array.isArray(v) ? v.filter((g) => g && typeof g === 'object' && (g as { id?: unknown }).id) : v ?? []),
  z.array(GuestSchema),
);

export const PremiseIdSchema = z.string().regex(/^[A-Za-z0-9][\w-]*$/, '点子 id 只能用字母、数字、下划线和连字符');

export const PremiseSchema = z.object({
  schema_version: SchemaVersion.optional(),
  id: PremiseIdSchema,
  seed: z.object({
    flaw_of: IdSchema,
    engine_ids: z.array(IdSchema).min(1),
  }),
  logline: z.string().min(1),
  trigger: z.string().min(1),
  wants: z.record(z.string(), z.string()).default({}),
  escalation: z.string().min(1),
  ending: z.string().min(1),
  guests: GuestListSchema,
});
export type Premise = z.infer<typeof PremiseSchema>;

export const PremiseScoresSchema = z.object({
  fresh: z.number().min(0).max(5),
  world_fit: z.number().min(0).max(5),
  escalation: z.number().min(0).max(5),
  funny: z.number().min(0).max(5),
});

/** premises.yaml 的一项：点子本身，加上代码算出的总分与编审评语。 */
export const PremiseCandidateSchema = PremiseSchema.extend({
  score: z.number(),
  scores: PremiseScoresSchema,
  critic_note: z.string().default(''),
  duplicate_of: z.string().optional(),
});
export type PremiseCandidate = z.infer<typeof PremiseCandidateSchema>;
export const PremiseCandidatesSchema = z.array(PremiseCandidateSchema);

// ---- 模型输出 ----

/** showrunner 一次生成的一批点子。 */
export const PremiseBatchOutputSchema = z.array(PremiseSchema.omit({ schema_version: true })).min(1);

/** critic 给点子的打分。模型自己填的 best_id 只留档，排序由代码按分数之和计算〔经验 6〕。 */
export const PremiseRankingOutputSchema = z.object({
  ranking: z.array(PremiseScoresSchema.extend({ id: z.string(), note: z.string().default('') })).min(1),
  best_id: z.string().optional(),
});
export type PremiseRankingOutput = z.infer<typeof PremiseRankingOutputSchema>;
