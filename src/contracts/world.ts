// world.yaml：世界（data-contracts 1.1）。
import { z } from 'zod';
import { IdSchema, SchemaVersion } from './common.ts';

export const LocationSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().default(''),
  connected_to: z.array(IdSchema).default([]),
  sees_into: z.array(IdSchema).default([]),
  visual_anchor: z.string().optional(),
});
export type Location = z.infer<typeof LocationSchema>;

export const RuleSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  when: z.string().min(1),
  then: z.string().min(1),
});
export type Rule = z.infer<typeof RuleSchema>;

export const WorldSchema = z.object({
  schema_version: SchemaVersion,
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, '世界 id 只能用小写字母、数字和连字符'),
  name: z.string().min(1),
  license: z.string().optional(),
  logline: z.string().min(1),
  tone: z.object({
    genre: z.array(z.string()).min(1),
    comedy_pillars: z.array(z.string()).optional(),
    dialogue_style: z.string().min(1),
  }),
  locations: z.array(LocationSchema).min(1),
  rules: z.array(RuleSchema).default([]),
  lore: z.array(z.string()).default([]),
  visual_style: z.record(z.string(), z.unknown()).optional(),
});
export type World = z.infer<typeof WorldSchema>;
