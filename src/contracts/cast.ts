// cast/<id>.md 的档案头（data-contracts 1.2）。正文是自由 Markdown。
import { z } from 'zod';
import { IdSchema, SchemaVersion } from './common.ts';

export const RelationshipSchema = z.object({
  attitude: z.string().min(1),
  address_as: z.string().optional(),
});

export const CastFrontSchema = z.object({
  schema_version: SchemaVersion,
  id: IdSchema,
  name: z.string().min(1),
  tier: z.enum(['core', 'foil']),
  default_location: IdSchema,
  bias: z.string().min(1),
  relationships: z.record(z.string(), RelationshipSchema).default({}),
  visual_anchor: z.string().optional(),
});
export type CastFront = z.infer<typeof CastFrontSchema>;
