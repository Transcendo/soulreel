// 运行目录的读写接口。stages、staging、eval 只依赖这个接口，不直接碰文件系统。
import type { z } from 'zod';

export interface RunStore {
  readonly runId: string;
  /** 把相对路径写成给人看的位置（用于提示和报错）。 */
  describe(rel: string): string;
  exists(rel: string): boolean;
  readText(rel: string): string | undefined;
  writeText(rel: string, text: string): void;
  /** 读取并校验；文件不存在返回 undefined，不合法则抛出写明文件名的错误。 */
  readYaml<T>(rel: string, schema: z.ZodType<T>): T | undefined;
  writeYaml(rel: string, value: unknown): void;
  readJson<T>(rel: string, schema: z.ZodType<T>): T | undefined;
  writeJson(rel: string, value: unknown): void;
  appendJsonl(rel: string, value: unknown): void;
  readJsonl<T>(rel: string, schema: z.ZodType<T>): T[];
  /** 列出某个子目录下的文件名（不递归，排序）。 */
  list(relDir: string): string[];
  /** 以子目录为根的视图，供对照实验按"点子/线"分目录。 */
  sub(prefix: string): RunStore;
}
