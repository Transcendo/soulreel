// 一集的各个阶段在命令行里的执行步骤。单独的命令和 soulreel run 共用这里。
// 每一步返回 'done'（可以继续）或 'waiting'（停在人工确认点，已提示下一条命令）。
import { PremiseSchema } from '../contracts/index.ts';
import { OUTLINE_FILE, checkOutline, outlineStage } from '../stages/outline.ts';
import { PREMISE_FILE, generatePremises, selectPremise } from '../stages/premise.ts';
import { recordCheckpoint } from '../store/index.ts';
import { UsageError } from './args.ts';
import { nextCommand, type EpisodeContext } from './context.ts';
import type { CliIo } from './io.ts';

export type StepStatus = 'done' | 'waiting';

export async function premiseStep(ctx: EpisodeContext, io: CliIo, opts: { n: number; pick?: string; auto: boolean }): Promise<StepStatus> {
  const chosen = ctx.store.readYaml(PREMISE_FILE, PremiseSchema);
  if (chosen) {
    if (opts.pick && opts.pick !== chosen.id) {
      throw new UsageError(`本运行已选定点子 ${chosen.id}；想换点子请另开一个 --run`);
    }
    io.out(`点子：已选定 ${chosen.id}「${chosen.logline}」\n`);
    return 'done';
  }
  const candidates = await generatePremises({ llm: ctx.llm, store: ctx.store, bible: ctx.bible, n: opts.n });
  io.out(`候选点子（按编审四项分数之和排序，已写入 ${ctx.store.describe('premises.yaml')}）：\n`);
  candidates.forEach((c, i) => {
    const dup = c.duplicate_of ? `［与 ${c.duplicate_of} 雷同］` : '';
    io.out(`  ${i + 1}. ${c.id}  ${c.score} 分${dup}  ${c.logline}\n`);
  });
  const sel = selectPremise(candidates, { pick: opts.pick, auto: opts.auto });
  if (!sel) {
    io.out(`\n请挑一个点子（可先手改 premises.yaml 里的文字），然后运行：\n  ${nextCommand(ctx, 'premise', '--pick <id>')}\n或让程序取第一名：\n  ${nextCommand(ctx, 'premise', '--auto')}\n`);
    return 'waiting';
  }
  ctx.store.writeYaml(PREMISE_FILE, sel.premise);
  ctx.manifest((m) => recordCheckpoint(m, 'premise_pick', sel.mode, sel.premise.id));
  if (sel.warning) io.out(`${sel.warning}\n`);
  io.out(`点子：选定 ${sel.premise.id}（${sel.mode === 'auto' ? '--auto 自动跳过人工确认' : '人工指定'}）→ ${ctx.store.describe(PREMISE_FILE)}\n`);
  return 'done';
}

export async function outlineStep(ctx: EpisodeContext, io: CliIo, opts: { approve: boolean; auto: boolean }): Promise<StepStatus> {
  const premise = ctx.store.readYaml(PREMISE_FILE, PremiseSchema);
  if (!premise) throw new UsageError(`还没有选定点子。先运行：${nextCommand(ctx, 'premise')}`);
  const { outline, critique, revised } = await outlineStage({ llm: ctx.llm, store: ctx.store, bible: ctx.bible, premise, episodeId: ctx.episodeId });
  try {
    checkOutline(ctx.bible, outline);
  } catch (e) {
    throw new Error(`${ctx.store.describe(OUTLINE_FILE)} 结构不合格：${(e as Error).message}`);
  }
  io.out(`大纲：《${outline.title}》共 ${outline.scenes.length} 场${revised ? `（编审提了 ${critique.issues.length} 条意见，已修订一次）` : ''}\n`);
  for (const s of outline.scenes) io.out(`  ${s.id} [${s.structure_id}] ${ctx.bible.locName(s.location)}：${s.purpose} → ${s.change}\n`);
  const manifest = ctx.manifest(() => {});
  if (manifest.checkpoints.outline_approve) return 'done';
  if (opts.approve || opts.auto) {
    ctx.manifest((m) => recordCheckpoint(m, 'outline_approve', opts.approve ? 'human' : 'auto'));
    io.out(`大纲已批准（${opts.approve ? '人工' : '--auto 自动跳过人工确认'}）。\n`);
    return 'done';
  }
  io.out(`\n请审阅 ${ctx.store.describe(OUTLINE_FILE)}（可以直接手改），确认后运行：\n  ${nextCommand(ctx, 'outline', '--approve')}\n`);
  return 'waiting';
}
