// 命令行参数：用 node:util 的 parseArgs，每个命令声明自己接受的参数。
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

export const GLOBAL_OPTIONS = {
  world: { type: 'string', default: 'lighthouse-bistro' },
  config: { type: 'string', default: 'soulreel.config.yaml' },
  mock: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const satisfies ParseArgsOptionsConfig;

const episodeRun = {
  episode: { type: 'string' },
  run: { type: 'string' },
} as const satisfies ParseArgsOptionsConfig;

export const COMMAND_OPTIONS = {
  validate: {},
  premise: { ...episodeRun, n: { type: 'string' }, pick: { type: 'string' }, auto: { type: 'boolean', default: false } },
  outline: { ...episodeRun, approve: { type: 'boolean', default: false } },
  write: { ...episodeRun, strategy: { type: 'string' } },
  polish: { ...episodeRun, 'max-rounds': { type: 'string' } },
  accept: { ...episodeRun },
  run: {
    ...episodeRun,
    auto: { type: 'boolean', default: false },
    strategy: { type: 'string' },
    n: { type: 'string' },
    'max-rounds': { type: 'string' },
  },
  experiment: {
    premises: { type: 'string', default: '2' },
    lines: { type: 'string', default: 'A,B,C' },
    run: { type: 'string' },
    auto: { type: 'boolean', default: false },
  },
  'eval blind': { run: { type: 'string' }, file: { type: 'string' } },
  'eval report': { run: { type: 'string' } },
} as const satisfies Record<string, ParseArgsOptionsConfig>;

export type CommandName = keyof typeof COMMAND_OPTIONS;

export interface ParsedArgs {
  command: CommandName;
  values: Record<string, string | boolean | undefined>;
}

export class UsageError extends Error {}

export function parseCommand(argv: string[]): ParsedArgs {
  const isEval = argv[0] === 'eval';
  const name = (isEval ? `eval ${argv[1] ?? ''}` : argv[0]) as CommandName;
  if (!(name in COMMAND_OPTIONS)) throw new UsageError(`未知命令：${argv.slice(0, isEval ? 2 : 1).join(' ')}`);
  const rest = argv.slice(isEval ? 2 : 1);
  try {
    const { values } = parseArgs({
      args: rest,
      options: { ...GLOBAL_OPTIONS, ...COMMAND_OPTIONS[name] },
      strict: true,
      allowPositionals: false,
    });
    return { command: name, values: values as ParsedArgs['values'] };
  } catch (e) {
    throw new UsageError(`${name}：${(e as Error).message}`);
  }
}

export function intOption(values: ParsedArgs['values'], key: string, fallback?: number): number | undefined {
  const v = values[key];
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new UsageError(`--${key} 需要一个正整数，收到 "${String(v)}"`);
  return n;
}
