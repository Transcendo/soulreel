// 从 worlds/<id>/ 读取设定并校验。这是 bible/ 里唯一碰文件系统的地方，且只读。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { z } from 'zod';
import {
  CastFrontSchema,
  EpisodeLogSchema,
  OutlineSchema,
  PlaybookSchema,
  PremiseSchema,
  ScriptSchema,
  WorldSchema,
  formatZodError,
} from '../contracts/index.ts';
import { buildBible, type RawCast } from './build.ts';
import { checkIntegrity } from './integrity.ts';
import type { Bible } from './types.ts';

export class BibleError extends Error {
  readonly errors: string[];
  constructor(worldDir: string, errors: string[]) {
    super(`设定校验失败（${worldDir}）：\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    this.errors = errors;
  }
}

function readYaml<T>(file: string, rel: string, schema: z.ZodType<T>, errors: string[]): T | undefined {
  if (!fs.existsSync(file)) {
    errors.push(`${rel}：文件不存在`);
    return undefined;
  }
  let raw: unknown;
  try {
    raw = YAML.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${rel}：YAML 语法错误：${(e as Error).message.split('\n')[0]}`);
    return undefined;
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    errors.push(...formatZodError(r.error, `${rel}：`));
    return undefined;
  }
  return r.data;
}

export function parseFrontMatter(raw: string): { front: unknown; body: string } | undefined {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return undefined;
  return { front: YAML.parse(m[1]!), body: m[2]! };
}

/** 读取并校验一个世界；任何错误都汇总进 BibleError 抛出。 */
export function loadBible(worldDir: string): Bible {
  const errors: string[] = [];
  if (!fs.existsSync(worldDir)) throw new BibleError(worldDir, [`找不到世界目录 ${worldDir}`]);
  const world = readYaml(path.join(worldDir, 'world.yaml'), 'world.yaml', WorldSchema, errors);
  const playbook = readYaml(path.join(worldDir, 'playbook.yaml'), 'playbook.yaml', PlaybookSchema, errors);
  const log = readYaml(path.join(worldDir, 'canon/episode-log.yaml'), 'canon/episode-log.yaml', EpisodeLogSchema, errors);

  const cast: RawCast[] = [];
  const castDir = path.join(worldDir, 'cast');
  const files = fs.existsSync(castDir) ? fs.readdirSync(castDir).filter((f) => f.endsWith('.md')).sort() : [];
  if (files.length === 0) errors.push('cast/：没有任何角色档案');
  for (const f of files) {
    const rel = `cast/${f}`;
    let parsed: ReturnType<typeof parseFrontMatter>;
    try {
      parsed = parseFrontMatter(fs.readFileSync(path.join(castDir, f), 'utf8'));
    } catch (e) {
      errors.push(`${rel}：档案头 YAML 语法错误：${(e as Error).message.split('\n')[0]}`);
      continue;
    }
    if (!parsed) {
      errors.push(`${rel}：缺少以 --- 包围的档案头`);
      continue;
    }
    const r = CastFrontSchema.safeParse(parsed.front);
    if (!r.success) {
      errors.push(...formatZodError(r.error, `${rel}：档案头 `));
      continue;
    }
    if (`${r.data.id}.md` !== f) errors.push(`${rel}：文件名应与 id 一致（${r.data.id}.md）`);
    if (!parsed.body.trim()) errors.push(`${rel}：档案正文为空`);
    cast.push({ front: r.data, body: parsed.body });
  }

  if (errors.length || !world || !playbook || !log) throw new BibleError(worldDir, errors);
  errors.push(...checkIntegrity(world, playbook, log, cast.map((c) => c.front)));
  if (errors.length) throw new BibleError(worldDir, errors);
  return buildBible(world, playbook, log, cast);
}

/** 校验集目录下已签收的文件（premise.yaml、outline.yaml、script.json）。返回错误列表。 */
export function checkEpisodeFiles(worldDir: string): string[] {
  const errors: string[] = [];
  const epRoot = path.join(worldDir, 'episodes');
  if (!fs.existsSync(epRoot)) return errors;
  for (const ep of fs.readdirSync(epRoot).sort()) {
    const dir = path.join(epRoot, ep);
    if (!fs.statSync(dir).isDirectory()) continue;
    const checks: Array<[string, z.ZodType<unknown>, 'yaml' | 'json']> = [
      ['premise.yaml', PremiseSchema, 'yaml'],
      ['outline.yaml', OutlineSchema, 'yaml'],
      ['script.json', ScriptSchema, 'json'],
    ];
    for (const [name, schema, kind] of checks) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      const rel = `episodes/${ep}/${name}`;
      try {
        const raw = fs.readFileSync(file, 'utf8');
        const r = schema.safeParse(kind === 'yaml' ? YAML.parse(raw) : JSON.parse(raw));
        if (!r.success) errors.push(...formatZodError(r.error, `${rel}：`));
      } catch (e) {
        errors.push(`${rel}：无法解析：${(e as Error).message.split('\n')[0]}`);
      }
    }
  }
  return errors;
}
