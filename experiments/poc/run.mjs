#!/usr/bin/env node
// POC 主入口：同一批点子跑 A / B / C 三条线，各自打磨一轮，再两两盲评。
//   node run.mjs --run poc1                # 完整实验（2 个点子）
//   node run.mjs --run smoke --smoke       # 冒烟：1 个点子，只演 C 线第一场
// 所有产物写入 runs/<run>/，已有的产物不会重做，所以中断后重跑同一命令即可续上。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { loadBible } from './lib/bible.mjs';
import { createLlm, MODELS } from './lib/llm.mjs';
import { cached, premiseStage, outlineStage, writeDirect, writeScenes, writeStaged, polish, judgePair } from './lib/pipeline.mjs';

const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const flag = (name) => argv.includes(`--${name}`);

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../..');
const worldDir = path.join(ROOT, 'worlds', opt('world', 'lighthouse-bistro'));
const runDir = path.join(HERE, 'runs', opt('run', 'poc1'));
const smoke = flag('smoke');
const nPremises = Number(opt('premises', smoke ? 1 : 2));
const maxTurns = Number(opt('max-turns', smoke ? 4 : 10));
const LINES = ['A', 'B', 'C'];

fs.mkdirSync(runDir, { recursive: true });
const bible = loadBible(worldDir);
const llm = createLlm(runDir);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const chars = (s) => s.replace(/\s/g, '').length;

async function runPremise({ pid, premise }) {
  const dir = path.join(runDir, pid);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'premise.json'), JSON.stringify(premise, null, 2));

  const { outline } = await cached(path.join(dir, 'outline.json'), () => outlineStage({ llm, bible, premise, tag: `${pid}/outline` }));
  log(pid, '大纲完成：', outline.title, `（${outline.scenes.length} 场）`);

  if (smoke) {
    const r = await writeStaged({ llm, bible, outline, dir: path.join(dir, 'C'), tag: `${pid}/C`, maxTurns, onlyScenes: 1 });
    log(pid, '冒烟：C 线第一场完成', JSON.stringify(r.audits.map((a) => ({ turns: a.turns, checks: a.checks, leaks: a.leaks.length, warnings: a.warnings }))));
    console.log('\n' + r.draft);
    return;
  }

  const drafts = {
    A: () => cached(path.join(dir, 'A', 'draft.md'), () => writeDirect({ llm, bible, premise, tag: `${pid}/A` })),
    B: () => cached(path.join(dir, 'B', 'draft.md'), () => writeScenes({ llm, bible, outline, dir: path.join(dir, 'B'), tag: `${pid}/B` })),
    C: () => cached(path.join(dir, 'C', 'draft.md'), async () => {
      const r = await writeStaged({ llm, bible, outline, dir: path.join(dir, 'C'), tag: `${pid}/C`, maxTurns });
      fs.writeFileSync(path.join(dir, 'C', 'audit.json'), JSON.stringify(r.audits, null, 2));
      return r.draft;
    }),
  };

  const scripts = {};
  await Promise.all(LINES.map(async (line) => {
    const draft = await drafts[line]();
    log(pid, line, `初稿完成（${chars(draft)} 字）`);
    scripts[line] = await cached(path.join(dir, line, 'script.md'), async () => {
      const p = await polish({ llm, bible, premise, draft, tag: `${pid}/${line}/polish` });
      fs.writeFileSync(path.join(dir, line, 'critique.json'), JSON.stringify(p.critique, null, 2));
      return p.script;
    });
    log(pid, line, `定稿完成（${chars(scripts[line])} 字）`);
  }));

  // 两两盲评，每对正反各比一次以抵消位置偏好。
  const pairs = [['A', 'B'], ['A', 'C'], ['B', 'C']];
  await Promise.all(pairs.flatMap(([x, y]) => [[x, y, 1], [y, x, 2]].map(([first, second, k]) =>
    cached(path.join(dir, 'judge', `${x}${y}-${k}.json`), async () => {
      const v = await judgePair({ llm, bible, premise, a: scripts[first], b: scripts[second], tag: `${pid}/judge/${x}${y}-${k}` });
      return { jia: first, yi: second, ...v };
    }))));
  log(pid, '模型评审完成');

  // 给人看的盲评包：三版成稿匿名、乱序。
  const keyFile = path.join(dir, 'blind', 'key.json');
  if (!fs.existsSync(keyFile)) {
    const order = [...LINES].sort(() => Math.random() - 0.5);
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    order.forEach((line, i) => fs.writeFileSync(path.join(dir, 'blind', `剧本-${i + 1}.md`), scripts[line]));
    fs.writeFileSync(keyFile, JSON.stringify(Object.fromEntries(order.map((line, i) => [`剧本-${i + 1}`, line])), null, 2));
  }
}

function summarize(pids) {
  const calls = fs.readFileSync(path.join(runDir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const sum = (pred) => {
    const xs = calls.filter(pred);
    return { calls: xs.length, cost_usd: +xs.reduce((s, c) => s + c.cost, 0).toFixed(3), model_seconds: Math.round(xs.reduce((s, c) => s + c.ms, 0) / 1000), tokens_out: xs.reduce((s, c) => s + c.tokens_out, 0) };
  };
  const out = { models: MODELS, total: sum(() => true), premises: {} };
  const DIMS = ['premise', 'character', 'escalation', 'funny', 'ending', 'continuity'];
  for (const pid of pids) {
    const dir = path.join(runDir, pid);
    const wins = { A: 0, B: 0, C: 0 };
    const dimWins = Object.fromEntries(DIMS.map((d) => [d, { A: 0, B: 0, C: 0, 平: 0 }]));
    const verdicts = [];
    for (const f of fs.readdirSync(path.join(dir, 'judge')).sort()) {
      const j = JSON.parse(fs.readFileSync(path.join(dir, 'judge', f), 'utf8'));
      const who = (v) => (v === '甲' ? j.jia : v === '乙' ? j.yi : '平');
      wins[who(j.overall)]++;
      for (const d of DIMS) dimWins[d][who(j[d])]++;
      verdicts.push({ file: f, jia: j.jia, yi: j.yi, winner: who(j.overall), margin: j.margin, reason: j.reason });
    }
    const lines = {};
    for (const line of LINES) {
      const critique = JSON.parse(fs.readFileSync(path.join(dir, line, 'critique.json'), 'utf8'));
      lines[line] = {
        draft_chars: chars(fs.readFileSync(path.join(dir, line, 'draft.md'), 'utf8')),
        script_chars: chars(fs.readFileSync(path.join(dir, line, 'script.md'), 'utf8')),
        draft_self_scores: critique.scores,
        continuity_errors_in_draft: (critique.continuity_errors || []).length,
        ...sum((c) => c.tag.startsWith(`${pid}/${line}/`)),
      };
    }
    const auditFile = path.join(dir, 'C', 'audit.json');
    const audits = fs.existsSync(auditFile) ? JSON.parse(fs.readFileSync(auditFile, 'utf8')) : [];
    out.premises[pid] = {
      title: JSON.parse(fs.readFileSync(path.join(dir, 'outline.json'), 'utf8')).outline.title,
      logline: JSON.parse(fs.readFileSync(path.join(dir, 'premise.json'), 'utf8')).logline,
      outline_cost: sum((c) => c.tag.startsWith(`${pid}/outline/`)),
      judge_overall_wins: wins, judge_dimension_wins: dimWins, verdicts, lines,
      staging: {
        character_turns: audits.reduce((s, a) => s + a.turns, 0),
        leak_checks: audits.reduce((s, a) => s + a.checks, 0),
        leaks: audits.flatMap((a) => a.leaks),
        warnings: audits.flatMap((a) => a.warnings),
      },
    };
  }
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(out, null, 2));
  return out;
}

const ref = YAML.parse(fs.readFileSync(path.join(worldDir, 'episodes/ep01/premise.yaml'), 'utf8'));
delete ref.schema_version;
const picks = [{ pid: 'p1', premise: ref }];
if (nPremises > 1) {
  const ps = await cached(path.join(runDir, 'premises.json'), () => premiseStage({ llm, bible, n: 8, used: [ref.logline, ...bible.usedLoglines] }));
  const best = ps.premises.find((p) => p.id === ps.ranking.best_id) || ps.premises[0];
  log('点子阶段完成，选中：', best.id, best.logline);
  picks.push({ pid: 'p2', premise: best });
}
log(`模型：${JSON.stringify(MODELS)}；点子数 ${picks.length}；每场回合上限 ${maxTurns}`);
await Promise.all(picks.map(runPremise));
if (!smoke) {
  const s = summarize(picks.map((p) => p.pid));
  log('全部完成。模型调用', s.total.calls, '次，折算费用 $', s.total.cost_usd);
  for (const [pid, p] of Object.entries(s.premises)) log(pid, p.title, '模型评审总胜场', JSON.stringify(p.judge_overall_wins), '泄露', p.staging.leaks.length, '/', p.staging.leak_checks);
}
