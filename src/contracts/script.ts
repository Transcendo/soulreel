// script.json：给下游用的结构化成稿（data-contracts 3.2）。
import { z } from 'zod';
import { SchemaVersion, StrategySchema } from './common.ts';

export const ScriptElementSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('action'), text: z.string() }),
  z.object({
    type: z.literal('dialogue'),
    /** 能对上角色或客串时是其 id，否则是稿中原样的称呼。 */
    speaker: z.string().min(1),
    /** 稿中原样的称呼（如"老胡"）。用于 md ↔ json 往返无损；偏差记录有说明。 */
    name: z.string().optional(),
    text: z.string(),
    parenthetical: z.string().optional(),
  }),
]);
export type ScriptElement = z.infer<typeof ScriptElementSchema>;

export const ScriptSceneSchema = z.object({
  id: z.string(),
  /** 地点 id；对不上设定里的地点时保留稿中原样的地点名。 */
  location: z.string(),
  time: z.string(),
  present: z.array(z.string()),
  elements: z.array(ScriptElementSchema),
});
export type ScriptScene = z.infer<typeof ScriptSceneSchema>;

export const ScriptSchema = z.object({
  schema_version: SchemaVersion,
  world_id: z.string(),
  episode_id: z.string(),
  title: z.string(),
  scenes: z.array(ScriptSceneSchema),
  meta: z.object({
    run_id: z.string(),
    scene_strategy: StrategySchema,
    /** 角色 → "连接名/模型名"，不含任何密钥。 */
    models: z.record(z.string(), z.string()),
  }),
});
export type Script = z.infer<typeof ScriptSchema>;
