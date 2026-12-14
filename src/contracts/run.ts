// 运行目录里的记录文件：run.yaml、calls.jsonl（architecture 第 6 节）。
import { z } from 'zod';
import { SchemaVersion, StrategySchema } from './common.ts';
import { BudgetSchema } from './config.ts';

export const CheckpointSchema = z.object({
  mode: z.enum(['human', 'auto']),
  value: z.string().optional(),
  at: z.string(),
});
export type Checkpoint = z.infer<typeof CheckpointSchema>;

export const CHECKPOINTS = ['premise_pick', 'outline_approve'] as const;
export type CheckpointName = (typeof CHECKPOINTS)[number];

export const RunManifestSchema = z.object({
  schema_version: SchemaVersion,
  run_id: z.string(),
  kind: z.enum(['episode', 'experiment']),
  world_id: z.string(),
  episode_id: z.string().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  strategy: StrategySchema.optional(),
  /** 角色 → "连接名/模型名"。 */
  models: z.record(z.string(), z.string()).default({}),
  budget: BudgetSchema,
  checkpoints: z
    .object({ premise_pick: CheckpointSchema.optional(), outline_approve: CheckpointSchema.optional() })
    .default({}),
  /** 被 --auto 自动跳过的人工确认点。 */
  auto_skipped: z.array(z.enum(CHECKPOINTS)).default([]),
  /** 仅实验：参与的写作线与点子。 */
  lines: z.array(z.enum(['A', 'B', 'C'])).optional(),
  premise_ids: z.array(z.string()).optional(),
});
export type RunManifest = z.infer<typeof RunManifestSchema>;

/** calls.jsonl 的一行。model 只写"连接名/模型名"。 */
export const CallRecordSchema = z.object({
  n: z.number().int().positive(),
  at: z.string(),
  role: z.string(),
  tag: z.string(),
  model: z.string(),
  ok: z.boolean(),
  tokens_in: z.number().nonnegative(),
  tokens_out: z.number().nonnegative(),
  ms: z.number().nonnegative(),
  cost_usd: z.number().nonnegative().optional(),
  error: z.string().optional(),
});
export type CallRecord = z.infer<typeof CallRecordSchema>;
