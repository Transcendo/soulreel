// "存在即跳过"：产物已存在就读出来（并校验），不存在才调用生成函数并落盘。
// 只依赖 RunStore 接口，stages 可以直接用。
import type { z } from 'zod';
import type { RunStore } from './types.ts';

export async function cachedText(store: RunStore, rel: string, make: () => Promise<string>): Promise<string> {
  const have = store.readText(rel);
  if (have !== undefined) return have;
  const v = await make();
  store.writeText(rel, v);
  return v;
}

export async function cachedYaml<T>(store: RunStore, rel: string, schema: z.ZodType<T>, make: () => Promise<T>): Promise<T> {
  const have = store.readYaml(rel, schema);
  if (have !== undefined) return have;
  const v = schema.parse(await make());
  store.writeYaml(rel, v);
  return v;
}

export async function cachedJson<T>(store: RunStore, rel: string, schema: z.ZodType<T>, make: () => Promise<T>): Promise<T> {
  const have = store.readJson(rel, schema);
  if (have !== undefined) return have;
  const v = schema.parse(await make());
  store.writeJson(rel, v);
  return v;
}
