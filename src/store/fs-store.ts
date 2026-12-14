// RunStore 的文件实现。所有写入都被限制在运行目录之内。
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import { decode, decodeJsonl, encodeJson, encodeYaml } from './codec.ts';
import type { RunStore } from './types.ts';

export function createFsStore(dir: string, runId: string, display = dir): RunStore {
  const root = path.resolve(dir);
  const resolve = (rel: string) => {
    const p = path.resolve(root, rel);
    if (p !== root && !p.startsWith(root + path.sep)) throw new Error(`拒绝访问运行目录之外的路径：${rel}`);
    return p;
  };
  const describe = (rel: string) => path.join(display, rel);
  const read = (rel: string) => {
    const p = resolve(rel);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : undefined;
  };
  const write = (rel: string, text: string) => {
    const p = resolve(rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    // 先写临时文件再改名，避免中断时留下半截文件被当成"已存在"。
    const tmp = `${p}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, p);
  };

  return {
    runId,
    describe,
    exists: (rel) => fs.existsSync(resolve(rel)),
    readText: read,
    writeText: write,
    readYaml<T>(rel: string, schema: z.ZodType<T>) {
      const raw = read(rel);
      return raw === undefined ? undefined : decode(describe(rel), raw, 'yaml', schema);
    },
    writeYaml: (rel, v) => write(rel, encodeYaml(v)),
    readJson<T>(rel: string, schema: z.ZodType<T>) {
      const raw = read(rel);
      return raw === undefined ? undefined : decode(describe(rel), raw, 'json', schema);
    },
    writeJson: (rel, v) => write(rel, encodeJson(v)),
    appendJsonl(rel, v) {
      const p = resolve(rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.appendFileSync(p, JSON.stringify(v) + '\n');
    },
    readJsonl<T>(rel: string, schema: z.ZodType<T>) {
      const raw = read(rel);
      return raw === undefined ? [] : decodeJsonl(describe(rel), raw, schema);
    },
    list(relDir) {
      const p = resolve(relDir);
      return fs.existsSync(p) ? fs.readdirSync(p).filter((f) => !f.includes('.tmp-')).sort() : [];
    },
    sub(prefix) {
      return createFsStore(resolve(prefix), runId, path.join(display, prefix));
    },
  };
}
