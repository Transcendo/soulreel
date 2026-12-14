// soulreel.config.yaml：模型连接、角色分工与预算（data-contracts 4.2）。
// 配置里只写环境变量的名字，不写密钥本身。
import { z } from 'zod';
import { ROLES, StrategySchema } from './common.ts';

/** 环境变量名：大写字母、数字、下划线。也顺带挡住把密钥本身误填进来的情况。 */
const EnvVarName = z
  .string()
  .regex(/^[A-Z_][A-Z0-9_]*$/, 'api_key_env 只能填环境变量的名字（大写字母、数字、下划线），不能填密钥本身');

export const ConnectionSchema = z.discriminatedUnion('protocol', [
  z.object({
    protocol: z.literal('openai-compatible'),
    base_url: z.url(),
    api_key_env: EnvVarName,
  }),
  z.object({
    protocol: z.literal('claude-cli'),
    command: z.string().default('claude'),
  }),
  z.object({ protocol: z.literal('mock') }),
]);
export type Connection = z.infer<typeof ConnectionSchema>;

export const RoleRouteSchema = z.object({
  connection: z.string().min(1),
  model: z.string().min(1),
  effort: z.string().optional(),
});
export type RoleRoute = z.infer<typeof RoleRouteSchema>;

export const BudgetSchema = z.object({
  max_turns_per_scene: z.number().int().positive().default(14),
  max_requests_per_run: z.number().int().positive().default(200),
  max_tokens_per_run: z.number().int().positive().default(600000),
  request_timeout_ms: z.number().int().positive().default(60000),
  max_polish_rounds: z.number().int().positive().default(1),
  script_chars_tolerance: z.number().min(0).default(0.1),
});
export type Budget = z.infer<typeof BudgetSchema>;

const RolesSchema = z.object(Object.fromEntries(ROLES.map((r) => [r, RoleRouteSchema])) as Record<(typeof ROLES)[number], typeof RoleRouteSchema>);

export const ConfigSchema = z
  .object({
    connections: z.record(z.string(), ConnectionSchema),
    roles: RolesSchema,
    scene_strategy: StrategySchema.default('writer'),
    budget: BudgetSchema.default(BudgetSchema.parse({})),
  })
  .superRefine((cfg, ctx) => {
    for (const [role, route] of Object.entries(cfg.roles)) {
      if (!cfg.connections[route.connection]) {
        ctx.addIssue({ code: 'custom', path: ['roles', role, 'connection'], message: `连接 "${route.connection}" 没有在 connections 里声明` });
      }
    }
  });
export type Config = z.infer<typeof ConfigSchema>;

/** 没有配置文件且使用 --mock 时的默认配置：全部角色走假模型。 */
export function mockConfig(budget?: Partial<Budget>): Config {
  return ConfigSchema.parse({
    connections: { mock: { protocol: 'mock' } },
    roles: Object.fromEntries(ROLES.map((r) => [r, { connection: 'mock', model: 'mock' }])),
    budget: BudgetSchema.parse(budget ?? {}),
  });
}
