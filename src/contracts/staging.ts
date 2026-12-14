// 场戏引擎的数据结构（data-contracts 2.3、2.4）。
import { z } from 'zod';
import { FactSchema, PropStateSchema } from './outline.ts';

/** 道具的部分更新：只含写到的字段，不填默认值，以免把没提到的字段（如 holder）冲掉。 */
export const PropChangeSchema = z.object({
  name: z.string().optional(),
  at: z.string().optional(),
  holder: z.string().nullable().optional(),
  state: z.string().optional(),
});

export const StateChangesSchema = z.object({
  positions: z.record(z.string(), z.string()).optional(),
  props: z.record(z.string(), PropChangeSchema).optional(),
  facts_new: z
    .array(z.object({ id: z.string().default(''), text: z.string().default(''), known_by: z.array(z.string()).default([]) }))
    .optional(),
  facts_learned: z.array(z.object({ fact_id: z.string().default(''), by: z.array(z.string()).default([]) })).optional(),
});
export type StateChanges = z.infer<typeof StateChangesSchema>;

export const WorldStateSchema = z.object({
  positions: z.record(z.string(), z.string()),
  props: z.record(z.string(), PropStateSchema),
  facts: z.array(FactSchema),
});
export type WorldState = z.infer<typeof WorldStateSchema>;

export const VerdictSchema = z.enum(['success', 'partial', 'backfire', 'blocked']);
export const AudienceSchema = z.union([z.literal('present'), z.array(z.string())]);
export const AttemptSchema = z.object({ summary: z.string().min(1), target: z.string().optional() });

export const StageEventSchema = z.object({
  seq: z.number().int().positive(),
  scene_id: z.string(),
  kind: z.enum(['line', 'attempt', 'outcome', 'inject']),
  actor_id: z.string().optional(),
  location: z.string(),
  positions: z.record(z.string(), z.string()),
  thought: z.string().optional(),
  action: z.string().optional(),
  dialogue: z.string().optional(),
  audience: AudienceSchema.optional(),
  cover: z.string().optional(),
  cue: z.string().optional(),
  move: z.object({ from: z.string(), to: z.string() }).optional(),
  attempt: AttemptSchema.nullable().optional(),
  verdict: VerdictSchema.optional(),
  rule_ids: z.array(z.string()).optional(),
  truth: z.string().optional(),
  perceived: z.record(z.string(), z.string()).optional(),
  changes: StateChangesSchema.optional(),
});
export type StageEvent = z.infer<typeof StageEventSchema>;

// ---- 模型输出 ----

const emptyToNull = (v: unknown) => (v === '' || v === undefined ? null : v);
const attemptOrNull = (v: unknown) =>
  v && typeof v === 'object' && typeof (v as { summary?: unknown }).summary === 'string' && (v as { summary: string }).summary.trim()
    ? v
    : null;

export const CharacterTurnSchema = z.object({
  thought: z.string(),
  action: z.string(),
  dialogue: z.string().nullish().transform((v) => v ?? ''),
  audience: AudienceSchema.default('present'),
  cover: z.string().nullish().transform((v) => v ?? ''),
  move_to: z.preprocess(emptyToNull, z.string().nullable()),
  attempt: z.preprocess(attemptOrNull, AttemptSchema.nullable()),
});
export type CharacterTurn = z.infer<typeof CharacterTurnSchema>;

export const StageManagerStepSchema = z.discriminatedUnion('do', [
  z.object({
    do: z.literal('cue'),
    queue: z.array(z.object({ actor_id: z.string(), cue: z.string().default('') })).min(1),
  }),
  z.object({
    do: z.literal('inject'),
    location: z.string(),
    truth: z.string().default(''),
    perceived: z.record(z.string(), z.string()).default({}),
    changes: StateChangesSchema.optional(),
  }),
  z.object({ do: z.literal('end_scene'), reason: z.string().default('') }),
]);
export type StageManagerStep = z.infer<typeof StageManagerStepSchema>;

export const AttemptRulingSchema = z.object({
  verdict: VerdictSchema,
  rule_ids: z.array(z.string()).default([]),
  truth: z.string().default(''),
  perceived: z.record(z.string(), z.string()).default({}),
  changes: StateChangesSchema.default({}),
});
export type AttemptRuling = z.infer<typeof AttemptRulingSchema>;

// ---- 留档 ----

export const LeakSchema = z.object({
  viewer: z.string(),
  kind: z.string(),
  text: z.string(),
  seq: z.number().nullable(),
});
export const SceneAuditSchema = z.object({
  scene_id: z.string(),
  turns: z.number().int(),
  sm_calls: z.number().int(),
  checks: z.number().int(),
  leaks: z.array(LeakSchema),
  warnings: z.array(z.string()),
});
export type SceneAudit = z.infer<typeof SceneAuditSchema>;

export const AuditFileSchema = z.object({
  scenes: z.array(SceneAuditSchema),
  totals: z.object({ turns: z.number(), checks: z.number(), leaks: z.number(), warnings: z.number() }),
});
export type AuditFile = z.infer<typeof AuditFileSchema>;

/** 角色扮演写法的续跑断点：已完成的场次、场后世界状态与各场审计。 */
export const StagingProgressSchema = z.object({
  completed: z.array(z.string()),
  state: WorldStateSchema,
  audits: z.array(SceneAuditSchema),
});
export type StagingProgress = z.infer<typeof StagingProgressSchema>;
