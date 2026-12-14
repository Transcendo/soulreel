#!/usr/bin/env node
// 附加检查：打磨这一层有没有用？把每条线的"初稿"和"打磨后的定稿"两两盲评（正反各一次）。
//   node polish-check.mjs --run poc1
import fs from 'node:fs';
import path from 'node:path';
import { loadBible } from './lib/bible.mjs';
import { createLlm } from './lib/llm.mjs';
import { cached, judgePair } from './lib/pipeline.mjs';

const argv = process.argv.slice(2);
const run = argv[argv.indexOf('--run') + 1] || 'poc1';
const HERE = import.meta.dirname;
const runDir = path.join(HERE, 'runs', run);
const bible = loadBible(path.resolve(HERE, '../../worlds/lighthouse-bistro'));
const llm = createLlm(runDir);

const rows = [];
await Promise.all(fs.readdirSync(runDir).filter((d) => /^p\d+$/.test(d)).flatMap((pid) => ['A', 'B', 'C'].flatMap((line) => {
  const dir = path.join(runDir, pid);
  const premise = JSON.parse(fs.readFileSync(path.join(dir, 'premise.json'), 'utf8'));
  const draft = fs.readFileSync(path.join(dir, line, 'draft.md'), 'utf8');
  const script = fs.readFileSync(path.join(dir, line, 'script.md'), 'utf8');
  return [1, 2].map(async (k) => {
    const [a, b, jia] = k === 1 ? [draft, script, 'draft'] : [script, draft, 'polished'];
    const v = await cached(path.join(dir, 'judge-polish', `${line}-${k}.json`), async () => ({ jia, ...(await judgePair({ llm, bible, premise, a, b, tag: `${pid}/judge-polish/${line}-${k}` })) }));
    const winner = (v.overall === '甲') === (v.jia === 'draft') ? 'draft' : 'polished';
    rows.push({ pid, line, order: k, winner, margin: v.margin, reason: v.reason });
  });
})));
rows.sort((x, y) => `${x.pid}${x.line}${x.order}`.localeCompare(`${y.pid}${y.line}${y.order}`));
fs.writeFileSync(path.join(runDir, 'polish-check.json'), JSON.stringify(rows, null, 2));
for (const r of rows) console.log(r.pid, r.line, r.order, r.winner, r.margin);
console.log('polished wins', rows.filter((r) => r.winner === 'polished').length, '/', rows.length);
