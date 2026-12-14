// RunStore 的内存实现，供单元测试使用。
import type { z } from 'zod';
import { decode, decodeJsonl, encodeJson, encodeYaml } from './codec.ts';
import type { RunStore } from './types.ts';

export function createMemoryStore(runId = 'mem', files: Map<string, string> = new Map(), prefix = ''): RunStore & { files: Map<string, string> } {
  const key = (rel: string) => (prefix ? `${prefix}/${rel}` : rel).replace(/\/+/g, '/');
  const read = (rel: string) => files.get(key(rel));
  return {
    runId,
    files,
    describe: (rel) => key(rel),
    exists: (rel) => files.has(key(rel)),
    readText: read,
    writeText: (rel, t) => void files.set(key(rel), t),
    readYaml<T>(rel: string, schema: z.ZodType<T>) {
      const raw = read(rel);
      return raw === undefined ? undefined : decode(key(rel), raw, 'yaml', schema);
    },
    writeYaml: (rel, v) => void files.set(key(rel), encodeYaml(v)),
    readJson<T>(rel: string, schema: z.ZodType<T>) {
      const raw = read(rel);
      return raw === undefined ? undefined : decode(key(rel), raw, 'json', schema);
    },
    writeJson: (rel, v) => void files.set(key(rel), encodeJson(v)),
    appendJsonl: (rel, v) => void files.set(key(rel), (read(rel) ?? '') + JSON.stringify(v) + '\n'),
    readJsonl<T>(rel: string, schema: z.ZodType<T>) {
      const raw = read(rel);
      return raw === undefined ? [] : decodeJsonl(key(rel), raw, schema);
    },
    list(relDir) {
      const dir = key(relDir).replace(/\/$/, '') + '/';
      return [...new Set([...files.keys()].filter((k) => k.startsWith(dir)).map((k) => k.slice(dir.length).split('/')[0]!))].sort();
    },
    sub(p) {
      return createMemoryStore(runId, files, key(p));
    },
  };
}
