// 对照实验与评测命令：experiment、eval blind、eval report。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { loadBible } from '../../bible/index.ts';
import { BlindKeySchema, BlindRankingSchema, JudgeRecordSchema, LINES, LineSchema, PremiseSchema, type JudgeRecord, type Line, type Premise, type RunManifest } from '../../contracts/index.ts';
import {
  BLIND_KEY_FILE,
  BLIND_RANKING_FILE,
  BLIND_RESULT_FILE,
  REPORT_JSON,
  REPORT_MD,
  collectReport,
  experimentJudge,
  experimentLines,
  experimentOutline,
  fixPremise,
  needsOutlineFor,
  renderReport,
  scoreBlind,
  tallyJudges,
  updateBlindPack,
  type ExperimentDeps,
  type ExperimentReport,
} from '../../eval/index.ts';
import { candidateToPremise, generatePremises, PREMISE_FILE } from '../../stages/premise.ts';
import { countChars } from '../../stages/script-format.ts';
import { acquireLock, createFsStore, experimentRunDir, loadRubric, readManifest, recordCheckpoint, worldDir, type RunStore } from '../../store/index.ts';
import { UsageError, type ParsedArgs } from '../args.ts';
import { DEFAULT_RUN_ID, withExperimentRun, type RunContext } from '../context.ts';
import type { CliIo } from '../io.ts';

function parseLines(raw: unknown): Line[] {
  const parts = String(raw ?? 'A,B,C')
    .split(/[,，\s]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
  const out: Line[] = [];
  for (const p of parts) {
    const r = LineSchema.safeParse(p);
    if (!r.success) throw new UsageError(`--lines 只能由 A、B、C 组成，收到 "${p}"`);
    if (!out.includes(r.data)) out.push(r.data);
  }
  if (!out.length) throw new UsageError('--lines 至少要有一条线');
  return LINES.filter((l) => out.includes(l));
}

/** --premises 指向的文件：一个点子、点子列表，或 {premises: [...]}。 */
function readPremiseFile(file: string): Premise[] {
  if (!fs.existsSync(file)) throw new UsageError(`--premises 既不是数字，也找不到文件 ${file}`);
  const raw = YAML.parse(fs.readFileSync(file, 'utf8')) as unknown;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { premises?: unknown }).premises) ? (raw as { premises: unknown[] }).premises : [raw];
  return list.map((p, i) => {
    const r = PremiseSchema.safeParse(p);
    if (!r.success) throw new UsageError(`${file} 里第 ${i + 1} 个点子不合格：${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('；')}`);
    return r.data;
  });
}

const pidOf = (i: number) => `p${i + 1}`;

export async function cmdExperiment(args: ParsedArgs, io: CliIo): Promise<number> {
  const lines = parseLines(args.values.lines);
  const spec = String(args.values.premises ?? '2');
  const filePremises = /^\d+$/.test(spec) ? undefined : readPremiseFile(path.resolve(io.cwd, spec));
  const n = filePremises ? filePremises.length : Number(spec);
  if (n < 1) throw new UsageError('--premises 至少为 1');
  const auto = Boolean(args.values.auto);
  const runId = args.values.run ? String(args.values.run) : DEFAULT_RUN_ID;
  const pids = Array.from({ length: n }, (_, i) => pidOf(i));

  return withExperimentRun(
    args,
    io,
    runId,
    async (ctx) => {
      const before = ctx.manifest(() => {});
      if (before.lines && before.lines.join() !== lines.join()) throw new UsageError(`本实验已按 ${before.lines.join(',')} 开跑；想换线请另开一个 --run`);
      if (before.premise_ids && before.premise_ids.length !== n) throw new UsageError(`本实验已有 ${before.premise_ids.length} 个点子；想换点子数请另开一个 --run`);
      ctx.manifest((m) => {
        m.lines = lines;
        m.premise_ids = pids;
      });
      io.out(`对照实验 ${ctx.store.describe('.')}：${n} 个点子 × ${lines.join('/')} 线，三条线共用同一轮打磨。\n`);
      if (lines.includes('C')) io.out('注意：C 线（角色扮演）是实验性写法，成本高。\n');

      // 1. 点子
      const premises = await choosePremises(ctx, io, { pids, filePremises, spec, auto, n });
      if (!premises) return 0;

      // 2. 大纲（B、C 共用）
      const deps: ExperimentDeps = {
        llm: ctx.llm,
        store: ctx.store,
        bible: ctx.bible,
        rubric: loadRubric(ctx.root),
        runId,
        worldId: ctx.worldId,
        maxTurns: ctx.config.budget.max_turns_per_scene,
        maxRounds: ctx.config.budget.max_polish_rounds,
        tolerance: ctx.config.budget.script_chars_tolerance,
      };
      const outlines: Record<string, Awaited<ReturnType<typeof experimentOutline>> | undefined> = {};
      if (needsOutlineFor(lines)) {
        for (const pid of pids) {
          outlines[pid] = await experimentOutline(deps, pid, premises[pid]!);
          io.out(`${pid} 大纲：《${outlines[pid]!.title}》共 ${outlines[pid]!.scenes.length} 场 → ${ctx.store.sub(pid).describe('outline.yaml')}\n`);
        }
        if (!ctx.manifest(() => {}).checkpoints.outline_approve) {
          if (!auto) {
            io.out(`\n请审阅（可以直接手改）以上大纲，确认后加 --auto 重跑同一条命令继续：\n  ${expCommand(ctx, args, '--auto')}\n`);
            return 0;
          }
          ctx.manifest((m) => recordCheckpoint(m, 'outline_approve', 'auto'));
          io.out('大纲已批准（--auto 自动跳过人工确认）。\n');
        }
      }

      // 3. 各线初稿 + 同一轮打磨
      const scripts: Record<string, Partial<Record<Line, string>>> = {};
      for (const pid of pids) {
        scripts[pid] = await experimentLines(deps, pid, premises[pid]!, outlines[pid], lines, (line, t) =>
          io.out(`${pid} ${line}：初稿 ${countChars(t.draft)} 字 → 定稿 ${countChars(t.script)} 字\n`),
        );
      }

      // 4. 两两评审（正反各一次）
      if (lines.length > 1) {
        for (const pid of pids) {
          const recs = await experimentJudge(deps, pid, premises[pid]!, scripts[pid]!, lines);
          const t = tallyJudges(lines, recs);
          io.out(`${pid} 模型评审：${t.pairs.map((p) => `${p.pair} ${p.consistent ? `${p.winner} 胜` : '正反不一致'}`).join('，')}\n`);
        }
      } else io.out('只有一条线，跳过两两评审。\n');

      // 5. 盲评包与报告
      updateBlindPack(ctx.store, runId, scripts);
      const report = writeReport(ctx.store, ctx.bible, { runId, worldId: ctx.worldId, models: ctx.manifest(() => {}).models, lines, pids });
      io.out(summaryLines(report));
      io.out(`\n报告：${ctx.store.describe(REPORT_MD)}、${ctx.store.describe(REPORT_JSON)}\n`);
      io.out(`人工盲评：读 ${ctx.store.describe('blind')} 下各点子的匿名稿，在 ${ctx.store.describe(BLIND_RANKING_FILE)} 里从好到差排序，然后运行：\n  soulreel eval blind --run ${runId}\n`);
      return 0;
    },
    n * lines.length,
  );
}

function expCommand(ctx: RunContext, args: ParsedArgs, extra: string): string {
  const parts = ['soulreel', 'experiment'];
  if (ctx.worldId !== 'lighthouse-bistro') parts.push('--world', ctx.worldId);
  parts.push('--premises', String(args.values.premises ?? '2'), '--lines', String(args.values.lines ?? 'A,B,C'), '--run', ctx.runId);
  if (ctx.mock) parts.push('--mock');
  parts.push(extra);
  return parts.join(' ');
}

async function choosePremises(
  ctx: RunContext,
  io: CliIo,
  opts: { pids: string[]; filePremises?: Premise[]; spec: string; auto: boolean; n: number },
): Promise<Record<string, Premise> | undefined> {
  const { pids, filePremises, auto, n } = opts;
  const fixed = pids.map((pid) => ctx.store.sub(pid).readYaml(PREMISE_FILE, PremiseSchema));
  let picked: Premise[];
  if (fixed.every(Boolean)) picked = fixed as Premise[];
  else if (filePremises) {
    picked = filePremises;
    ctx.manifest((m) => recordCheckpoint(m, 'premise_pick', 'human', opts.spec));
  } else {
    const candidates = await generatePremises({ llm: ctx.llm, store: ctx.store, bible: ctx.bible, n: Math.max(8, n) });
    io.out(`候选点子（按编审四项分数之和排序，已写入 ${ctx.store.describe('premises.yaml')}）：\n`);
    candidates.forEach((c, i) => io.out(`  ${i + 1}. ${c.id}  ${c.score} 分${c.duplicate_of ? `［与 ${c.duplicate_of} 雷同］` : ''}  ${c.logline}\n`));
    const usable = candidates.filter((c) => !c.duplicate_of);
    if (!auto) {
      io.out(`\n对照实验要先定下点子：把选中的点子写进一个 YAML 文件（点子列表），用 --premises <文件> 指定；或加 --auto 取前 ${n} 名。\n`);
      return undefined;
    }
    if (usable.length < n) throw new Error(`不与已播雷同的候选只有 ${usable.length} 个，不够 ${n} 个；请用 --premises <文件> 指定`);
    picked = usable.slice(0, n).map(candidateToPremise);
    ctx.manifest((m) => recordCheckpoint(m, 'premise_pick', 'auto', picked.map((p) => p.id).join(',')));
  }
  const out: Record<string, Premise> = {};
  pids.forEach((pid, i) => {
    out[pid] = fixPremise(ctx.store, pid, picked[i]!);
    io.out(`${pid}：${out[pid]!.id}「${out[pid]!.logline}」\n`);
  });
  return out;
}

function writeReport(store: RunStore, bible: ReturnType<typeof loadBible>, meta: { runId: string; worldId: string; models: Record<string, string>; lines: Line[]; pids: string[] }): ExperimentReport {
  const report = collectReport({ store, bible, ...meta });
  store.writeJson(REPORT_JSON, report);
  store.writeText(REPORT_MD, renderReport(report));
  return report;
}

function summaryLines(r: ExperimentReport): string {
  const L = r.lines;
  const fmt = (t: Record<string, number>) => [...L.map((l) => `${l} ${t[l] ?? 0}`), `平 ${t['平'] ?? 0}`].join('，');
  return [
    `\n模型评审（只作参考）：只计正反一致的结论 —— ${fmt(r.totals.consistent_wins)}；原始胜场 —— ${L.map((l) => `${l} ${r.totals.raw_wins[l] ?? 0}`).join('，')}`,
    `模型调用共 ${r.total.calls} 次${r.total.cost_usd === null ? '' : `，折算 ${r.total.cost_usd} 美元`}`,
  ].join('\n') + '\n';
}

// ---- eval blind / eval report：只读实验产物，不调用模型 ----

interface EvalRun {
  root: string;
  runId: string;
  store: RunStore;
  manifest: RunManifest;
  release: () => void;
}

function openEvalRun(args: ParsedArgs, io: CliIo): EvalRun {
  const runId = args.values.run ? String(args.values.run) : DEFAULT_RUN_ID;
  const dir = experimentRunDir(io.cwd, runId);
  if (!fs.existsSync(dir)) throw new UsageError(`找不到对照实验 ${path.relative(io.cwd, dir)}；先运行 soulreel experiment --run ${runId}`);
  const release = acquireLock(dir);
  const store = createFsStore(dir, runId, path.relative(io.cwd, dir));
  const manifest = readManifest(store);
  if (!manifest || manifest.kind !== 'experiment' || !manifest.lines || !manifest.premise_ids) {
    release();
    throw new UsageError(`${store.describe('run.yaml')} 不是对照实验的记录`);
  }
  return { root: io.cwd, runId, store, manifest, release };
}

export async function cmdEvalReport(args: ParsedArgs, io: CliIo): Promise<number> {
  const run = openEvalRun(args, io);
  try {
    const bible = loadBible(worldDir(run.root, run.manifest.world_id));
    const report = writeReport(run.store, bible, {
      runId: run.runId,
      worldId: run.manifest.world_id,
      models: run.manifest.models,
      lines: run.manifest.lines!,
      pids: run.manifest.premise_ids!,
    });
    io.out(renderReport(report) + '\n');
    io.out(`\n已写入 ${run.store.describe(REPORT_MD)}、${run.store.describe(REPORT_JSON)}\n`);
    return 0;
  } finally {
    run.release();
  }
}

export async function cmdEvalBlind(args: ParsedArgs, io: CliIo): Promise<number> {
  const run = openEvalRun(args, io);
  try {
    const key = run.store.readYaml(BLIND_KEY_FILE, BlindKeySchema);
    if (!key) throw new UsageError(`找不到盲评答案 ${run.store.describe(BLIND_KEY_FILE)}；实验还没跑完？`);
    let rankingText: string | undefined;
    let rankingWhere: string;
    if (args.values.file) {
      const f = path.resolve(io.cwd, String(args.values.file));
      if (!fs.existsSync(f)) throw new UsageError(`找不到排序文件 ${String(args.values.file)}`);
      rankingText = fs.readFileSync(f, 'utf8');
      rankingWhere = String(args.values.file);
    } else {
      rankingText = run.store.readText(BLIND_RANKING_FILE);
      rankingWhere = run.store.describe(BLIND_RANKING_FILE);
    }
    if (rankingText === undefined) throw new UsageError(`找不到排序文件 ${rankingWhere}`);
    const parsed = BlindRankingSchema.safeParse(YAML.parse(rankingText) ?? {});
    if (!parsed.success) throw new UsageError(`${rankingWhere} 格式不对：每个点子写 ranking（文件名列表）和可选的 notes`);
    const lines = run.manifest.lines!;
    const modelPairs = Object.fromEntries(
      run.manifest.premise_ids!.map((pid) => {
        const ps = run.store.sub(pid);
        const recs: Record<string, JudgeRecord> = {};
        for (const f of ps.list('judge').filter((x) => x.endsWith('.yaml'))) {
          const r = ps.readYaml(`judge/${f}`, JudgeRecordSchema);
          if (r) recs[`judge/${f}`] = r;
        }
        return [pid, tallyJudges(lines, recs).pairs];
      }),
    );
    const result = scoreBlind(key, parsed.data, modelPairs);
    run.store.writeYaml(BLIND_RESULT_FILE, result);
    const done = Object.keys(result.premises);
    if (!done.length) {
      io.out(`${rankingWhere} 里还没有填任何排序（待填：${result.unranked.join('、')}）。\n`);
      return 1;
    }
    io.out(`人工盲评结果（${done.length} 个点子${result.unranked.length ? `；未填：${result.unranked.join('、')}` : ''}）：\n`);
    for (const [pid, p] of Object.entries(result.premises)) io.out(`  ${pid}：${p.order.join(' > ')}${p.notes ? `　评语：${p.notes}` : ''}\n`);
    io.out(`第一名次数：${Object.entries(result.first_place).map(([l, k]) => `${l} ${k}`).join('，')}\n`);
    io.out(`平均名次（1 最好）：${Object.entries(result.mean_rank).map(([l, k]) => `${l} ${k}`).join('，')}\n`);
    for (const p of Object.values(result.pairwise)) io.out(`  ${p.x} 排在 ${p.y} 前面：${p.x_ahead} 次；反之 ${p.y_ahead} 次\n`);
    const a = result.agreement;
    io.out(
      a.rate === null
        ? '与模型评审的一致程度：模型评审没有正反一致的结论可比。\n'
        : `与模型评审（只计正反一致的结论）的一致程度：${a.agreed}/${a.compared}（${Math.round(a.rate * 100)}%）\n`,
    );
    io.out(`已写入 ${run.store.describe(BLIND_RESULT_FILE)}\n`);
    return 0;
  } finally {
    run.release();
  }
}
