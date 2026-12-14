// critique-N.yaml：打磨阶段的批评（data-contracts 2.5）。
import { z } from 'zod';

const SceneRef = z.union([z.string(), z.number()]).transform(String);

export const CritiqueSchema = z.object({
  round: z.number().int().positive(),
  scores: z.record(z.string(), z.number()),
  continuity_errors: z.array(
    z.object({ scene_id: z.string(), issue: z.string(), source: z.enum(['code', 'critic']).default('critic') }),
  ),
  notes: z.array(
    z.object({
      scene_id: z.string(),
      lines: z.array(z.number()).optional(),
      issue: z.string(),
      suggest: z.string().default(''),
    }),
  ),
  verdict: z.enum(['revise', 'pass']),
});
export type Critique = z.infer<typeof CritiqueSchema>;

/** critic 的原始输出：沿用 POC 的字段名（scene 写"第几场"），由代码转成 CritiqueSchema。 */
export const CritiqueOutputSchema = z.object({
  scores: z.record(z.string(), z.number()),
  continuity_errors: z
    .array(z.object({ scene: SceneRef.default(''), issue: z.string() }))
    .nullish()
    .transform((v) => v ?? []),
  notes: z
    .array(z.object({ scene: SceneRef.default(''), issue: z.string(), suggest: z.string().default('') }))
    .nullish()
    .transform((v) => v ?? []),
});
export type CritiqueOutput = z.infer<typeof CritiqueOutputSchema>;
