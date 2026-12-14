// 评测相关的文件：两两评审、盲评包答案与人工排序。
import { z } from 'zod';

export const LINES = ['A', 'B', 'C'] as const;
export const LineSchema = z.enum(LINES);
export type Line = z.infer<typeof LineSchema>;

/** 每条线对应的写法：A 直写、B 编剧室逐场写、C 编剧室 + 角色扮演。 */
export const LINE_STRATEGY = { A: 'direct', B: 'writer', C: 'staged' } as const;

export const JUDGE_DIMS = ['premise', 'character', 'escalation', 'funny', 'ending', 'continuity'] as const;
const Pick3 = z.enum(['甲', '乙', '平']).catch('平');

/** judge 的原始输出（沿用 POC 字段）。 */
export const JudgeOutputSchema = z.object({
  premise: Pick3.default('平'),
  character: Pick3.default('平'),
  escalation: Pick3.default('平'),
  funny: Pick3.default('平'),
  ending: Pick3.default('平'),
  continuity: Pick3.default('平'),
  overall: z.enum(['甲', '乙']),
  margin: z.string().default(''),
  reason: z.string().default(''),
});
export type JudgeOutput = z.infer<typeof JudgeOutputSchema>;

/** 留档的一次评审：甲、乙分别是哪条线。 */
export const JudgeRecordSchema = JudgeOutputSchema.extend({ jia: z.string(), yi: z.string() });
export type JudgeRecord = z.infer<typeof JudgeRecordSchema>;

/** 盲评答案：每个点子下，匿名文件名 → 线。 */
export const BlindKeySchema = z.record(z.string(), z.record(z.string(), z.string()));
export type BlindKey = z.infer<typeof BlindKeySchema>;

/** 人填的盲评排序：每个点子下，从好到差排列的匿名文件名。 */
export const BlindRankingSchema = z.record(
  z.string(),
  z.object({ ranking: z.array(z.string()), notes: z.string().nullish() }),
);
export type BlindRanking = z.infer<typeof BlindRankingSchema>;
