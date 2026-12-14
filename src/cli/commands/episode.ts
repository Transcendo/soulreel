// 一集的分阶段命令：premise、outline、write、polish，以及把它们串起来的 run。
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

/**
 * run：依次执行 premise → outline → write → polish。遇到人工确认点就停下并提示下一条命令；
 * --auto 自动跳过确认点（记入 run.yaml 的 auto_skipped）。无论是否 --auto，都停在签收之前：accept 只能由人执行。
 */
export async function cmdRun(args: ParsedArgs, io: CliIo): Promise<number> {
  const auto = Boolean(args.values.auto);
  return withEpisodeRun(args, io, async (ctx) => {
    if ((await premiseStep(ctx, io, { n: intOption(args.values, 'n', 8)!, auto })) === 'waiting') return 0;
    if ((await outlineStep(ctx, io, { approve: false, auto })) === 'waiting') return 0;
    const strategy = resolveStrategy(ctx, args.values.strategy ?? ctx.manifest(() => {}).strategy);
    if ((await writeStep(ctx, io, { strategy })) === 'waiting') return 0;
    await polishStep(ctx, io, { maxRounds: intOption(args.values, 'max-rounds') });
    return 0;
  });
}
