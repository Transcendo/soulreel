// 文件内容的编解码与校验（不碰文件系统）。
import YAML from 'yaml';
import type { z } from 'zod';
import { formatZodError } from '../contracts/index.ts';

export class ArtifactError extends Error {}

export function decode<T>(where: string, raw: string, kind: 'yaml' | 'json', schema: z.ZodType<T>): T {
  let data: unknown;
  try {
    data = kind === 'yaml' ? YAML.parse(raw) : JSON.parse(raw);
  } catch (e) {
    throw new ArtifactError(`${where} 无法解析：${(e as Error).message.split('\n')[0]}`);
  }
  const r = schema.safeParse(data);
  if (!r.success) throw new ArtifactError(`${where} 不合法：\n${formatZodError(r.error, '  - ').join('\n')}`);
  return r.data;
}

export const encodeYaml = (v: unknown) => YAML.stringify(v, { lineWidth: 0 });
export const encodeJson = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

export function decodeJsonl<T>(where: string, raw: string, schema: z.ZodType<T>): T[] {
  return raw
    .split('\n')
    .filter((l) => l.trim())
    .map((l, i) => decode(`${where} 第 ${i + 1} 行`, l, 'json', schema));
}
