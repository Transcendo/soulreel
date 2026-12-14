// 一集的分阶段命令：premise、outline（后续里程碑补上 write、polish、run）。
import { intOption, type ParsedArgs } from '../args.ts';
import { withEpisodeRun } from '../context.ts';
import { outlineStep, polishStep, premiseStep, resolveStrategy, writeStep } from '../flow.ts';
import type { CliIo } from '../io.ts';

export async function cmdPremise(args: ParsedArgs, io: CliIo): Promise<number> {
  return withEpisodeRun(args, io, async (ctx) => {
    await premiseStep(ctx, io, { n: intOption(args.values, 'n', 8)!, pick: args.values.pick as string | undefined, auto: Boolean(args.values.auto) });
    return 0;
  });
}

export async function cmdOutline(args: ParsedArgs, io: CliIo): Promise<number> {
  return withEpisodeRun(args, io, async (ctx) => {
    await outlineStep(ctx, io, { approve: Boolean(args.values.approve), auto: false });
    return 0;
  });
}

export async function cmdWrite(args: ParsedArgs, io: CliIo): Promise<number> {
  return withEpisodeRun(args, io, async (ctx) => {
    await writeStep(ctx, io, { strategy: resolveStrategy(ctx, args.values.strategy) });
    return 0;
  });
}

export async function cmdPolish(args: ParsedArgs, io: CliIo): Promise<number> {
  return withEpisodeRun(args, io, async (ctx) => {
    await polishStep(ctx, io, { maxRounds: intOption(args.values, 'max-rounds') });
    return 0;
  });
}
