// eval/rubric.yaml：评分表（data-contracts 4.1）。
import { z } from 'zod';
import { IdSchema, RangeSchema, SchemaVersion } from './common.ts';

export const RubricSchema = z.object({
  schema_version: SchemaVersion,
  scale: RangeSchema,
  dimensions: z
    .array(
      z.object({
        id: IdSchema,
        name: z.string().min(1),
        hard: z.boolean().optional(),
        anchors: z.object({ '1': z.string().min(1), '3': z.string().min(1), '5': z.string().min(1) }),
      }),
    )
    .min(1),
});
export type Rubric = z.infer<typeof RubricSchema>;
