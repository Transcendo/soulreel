// 一集的各个阶段在命令行里的执行步骤。单独的命令和 soulreel run 共用这里。
// 每一步返回 'done'（可以继续）或 'waiting'（停在人工确认点，已提示下一条命令）。
import { EXPERIMENTAL_STRATEGIES, OutlineSchema, PremiseSchema, StrategySchema, type Outline, type Strategy } from '../contracts/index.ts';
import { AUDIT_FILE, writeStaged } from '../staging/index.ts';
import { checkLength } from '../stages/script-format.ts';
import { DRAFT_FILE, needsOutline, writeDirect, writeScenes } from '../stages/write.ts';
import { OUTLINE_FILE, checkOutline, outlineStage } from '../stages/outline.ts';
import { PREMISE_FILE, generatePremises, selectPremise } from '../stages/premise.ts';
import { SCRIPT_JSON, SCRIPT_MD, polishStage } from '../stages/polish.ts';
import { loadRubric, recordCheckpoint } from '../store/index.ts';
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

export function resolveStrategy(ctx: EpisodeContext, flag: unknown): Strategy {
  const raw = flag === undefined ? ctx.config.scene_strategy : String(flag);
  const r = StrategySchema.safeParse(raw);
  if (!r.success) throw new UsageError(`--strategy 只能是 writer、direct、staged、mixed，收到 "${raw}"`);
  return r.data;
}

export async function writeStep(ctx: EpisodeContext, io: CliIo, opts: { strategy: Strategy }): Promise<StepStatus> {
  const { strategy } = opts;
  const before = ctx.manifest(() => {});
  if (before.strategy && before.strategy !== strategy) {
    throw new UsageError(`本运行已用 ${before.strategy} 写法开写；想换写法请另开一个 --run`);
  }
  if (EXPERIMENTAL_STRATEGIES.includes(strategy)) io.out(`注意：${strategy} 是实验性写法（默认关闭），成本高，质量优势尚未被盲评证明。\n`);
  if (ctx.store.exists(DRAFT_FILE)) {
    io.out(`初稿：已存在 ${ctx.store.describe(DRAFT_FILE)}\n`);
    return 'done';
  }
  const premise = ctx.store.readYaml(PREMISE_FILE, PremiseSchema);
  if (!premise) throw new UsageError(`还没有选定点子。先运行：${nextCommand(ctx, 'premise')}`);
  ctx.manifest((m) => (m.strategy = strategy));
  let draft: string;
  if (needsOutline(strategy)) {
    const outline = ctx.store.readYaml(OUTLINE_FILE, OutlineSchema);
    if (!outline || !before.checkpoints.outline_approve) {
      throw new UsageError(`大纲尚未批准。先运行：${nextCommand(ctx, 'outline', '--approve')}`);
    }
    draft = await writeWithOutline(ctx, io, strategy, outline);
  } else {
    draft = await writeDirect({ llm: ctx.llm, store: ctx.store, bible: ctx.bible, premise });
  }
  const len = checkLength(draft, ctx.bible, ctx.config.budget.script_chars_tolerance);
  io.out(`初稿：${ctx.store.describe(DRAFT_FILE)}（${len.chars} 字，上限 ${len.limit}${len.ok ? '' : '，超出部分将在打磨时压缩'}）\n`);
  return 'done';
}

async function writeWithOutline(ctx: EpisodeContext, io: CliIo, strategy: Strategy, outline: Outline): Promise<string> {
  if (strategy === 'writer') return writeScenes({ llm: ctx.llm, store: ctx.store, bible: ctx.bible, outline });
  if (strategy === 'mixed') {
    const staged = outline.scenes.filter((s) => s.strategy === 'staged').map((s) => s.id);
    io.out(`mixed 写法：${staged.length ? `${staged.join('、')} 用角色扮演` : '大纲里没有标记 strategy: staged 的场'}，其余按 writer 写。\n`);
  }
  const r = await writeStaged({
    llm: ctx.llm,
    store: ctx.store,
    bible: ctx.bible,
    outline,
    mode: strategy === 'mixed' ? 'mixed' : 'staged',
    maxTurns: ctx.config.budget.max_turns_per_scene,
  });
  const t = r.audit.totals;
  io.out(`知情审计：${r.audit.scenes.length} 场、${t.turns} 个角色回合，检查 ${t.checks} 处，泄露 ${t.leaks} 处，警告 ${t.warnings} 条 → ${ctx.store.describe(AUDIT_FILE)}\n`);
  if (t.leaks > 0) io.err(`警告：知情审计发现 ${t.leaks} 处泄露，详见 ${ctx.store.describe(AUDIT_FILE)}\n`);
  return r.draft;
}

export async function polishStep(ctx: EpisodeContext, io: CliIo, opts: { maxRounds?: number }): Promise<StepStatus> {
  const premise = ctx.store.readYaml(PREMISE_FILE, PremiseSchema);
  if (!premise) throw new UsageError(`还没有选定点子。先运行：${nextCommand(ctx, 'premise')}`);
  if (!ctx.store.exists(DRAFT_FILE)) throw new UsageError(`还没有初稿。先运行：${nextCommand(ctx, 'write')}`);
  const manifest = ctx.manifest(() => {});
  const strategy = manifest.strategy ?? ctx.config.scene_strategy;
  const outline = needsOutline(strategy) ? ctx.store.readYaml(OUTLINE_FILE, OutlineSchema) : undefined;
  const r = await polishStage({
    llm: ctx.llm,
    store: ctx.store,
    bible: ctx.bible,
    rubric: loadRubric(ctx.root),
    premise,
    outline,
    strategy,
    maxRounds: opts.maxRounds ?? ctx.config.budget.max_polish_rounds,
    tolerance: ctx.config.budget.script_chars_tolerance,
    meta: { worldId: ctx.worldId, episodeId: ctx.episodeId, runId: ctx.runId },
  });
  for (const c of r.critiques) {
    const scores = Object.entries(c.scores).map(([k, v]) => `${k} ${v}`).join('，');
    io.out(`第 ${c.round} 轮批评（分数只留档）：${scores}；穿帮 ${c.continuity_errors.length} 条，意见 ${c.notes.length} 条\n`);
  }
  if (r.compressed) io.out('定稿超出字数上限，已追加一次只压缩不改事实的改写。\n');
  io.out(`定稿：${ctx.store.describe(SCRIPT_MD)}、${ctx.store.describe(SCRIPT_JSON)}（${r.length.chars} 字，上限 ${r.length.limit}，${r.script.scenes.length} 场）\n`);
  io.out(`\n读完定稿后由人签收：\n  ${nextCommand(ctx, 'accept')}\n`);
  return 'done';
}
