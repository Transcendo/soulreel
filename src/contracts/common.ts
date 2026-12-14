// 各契约共用的小件。
import { z } from 'zod';

export const SCHEMA_VERSION = '0.4';
export const SchemaVersion = z.literal(SCHEMA_VERSION);

/** 尚未登场或已离场的人所在的"地点"。不是一个真实地点，不能用作地点 id。 */
export const OFFSTAGE = 'offstage';

/** 设定里的 id：小写字母开头，只含小写字母、数字和下划线。 */
export const IdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/, 'id 只能用小写字母、数字和下划线，并以字母开头');

/** [下限, 上限] 形式的区间。 */
export const RangeSchema = z
  .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
  .refine(([lo, hi]) => lo <= hi, '区间下限不能大于上限');

export const ROLES = ['showrunner', 'writer', 'critic', 'judge', 'stage_manager', 'scribe', 'character'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const STRATEGIES = ['writer', 'direct', 'staged', 'mixed'] as const;
export const StrategySchema = z.enum(STRATEGIES);
export type Strategy = z.infer<typeof StrategySchema>;
/** 实验性写法：必须实现并测试，但默认关闭。 */
export const EXPERIMENTAL_STRATEGIES: readonly Strategy[] = ['staged', 'mixed'];

/** 把 zod 的报错整理成一行一条、带字段路径的中文说明。 */
export function formatZodError(err: z.ZodError, prefix = ''): string[] {
  return err.issues.map((i) => {
    const where = i.path.length ? i.path.map(String).join('.') : '(根)';
    return `${prefix}${where}：${i.message}`;
  });
}
