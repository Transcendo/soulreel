import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import { OutlineSchema, PremiseSchema, type Outline } from '../src/contracts/index.ts';
import { assembleDraft, normalizeScene, writeDirect, writeScenes } from '../src/stages/write.ts';
import { perSceneBudget } from '../src/prompts/write.ts';
import { createMemoryStore } from '../src/store/index.ts';
import { REPO, cli, tempRoot } from './helpers/io.ts';
import { mockClient } from './helpers/llm.ts';
import { poc, pocLlm } from './helpers/poc.ts';

const PILOT = path.join(REPO, 'worlds/lighthouse-bistro');
const pilot = loadBible(PILOT);
const pocOutline = JSON.parse(fs.readFileSync(path.join(REPO, 'experiments/poc/runs/poc1/p1/outline.json'), 'utf8')).outline;
const outline: Outline = OutlineSchema.parse({ schema_version: '0.4', episode_id: 'ep02', premise_id: 'p1', ...pocOutline });
const premise = PremiseSchema.parse(YAML.parse(fs.readFileSync(path.join(PILOT, 'episodes/ep01/premise.yaml'), 'utf8')));

describe('writer 写法', () => {
  it('本场字数预算 = 全集目标字数 ÷ 场数', () => {
    expect(perSceneBudget(pilot, 7)).toEqual([400, 540]);
    expect(perSceneBudget(pilot, 6)).toEqual([470, 630]);
  });

  it('提示词与 POC 原样一致：每场带设定、完整大纲、前面已写的场戏、本场字数预算', async () => {
    const pb = (await poc('bible')).loadBible(PILOT);
    const scenes = outline.scenes.map((s, i) => `## 第 ${i + 1} 场　某地　某时\n\n第 ${i + 1} 场正文。`);
    const { llm, seen } = pocLlm(scenes);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-poc-'));
    await (await poc('pipeline')).writeScenes({ llm, bible: pb, outline: pocOutline, dir, tag: 'x' });
    const fx = Object.fromEntries(outline.scenes.map((s, i) => [`write/${s.id}`, scenes[i]]));
    const ours = mockClient(fx);
    await writeScenes({ llm: ours, store: createMemoryStore(), bible: pilot, outline });
    expect(ours.backend.calls.map((c) => [c.role, c.system, c.prompt])).toEqual(seen.map((c) => [c.role, c.system, c.prompt]));
    expect(seen[2]!.prompt).toContain('第 2 场正文');
    expect(seen[0]!.prompt).toContain('这一场 400～540 字');
  });

  it('逐场文件与初稿；续写时已写好的场不再请求', async () => {
    const store = createMemoryStore();
    const llm = mockClient();
    const draft = await writeScenes({ llm, store, bible: pilot, outline });
    expect(store.list('scenes')).toEqual(outline.scenes.map((s) => `${s.id}.md`));
    expect(draft.startsWith(`# ${outline.title}\n\n## 第 1 场`)).toBe(true);
    expect(store.readText('draft-1.md')).toBe(draft);
    // 删掉初稿与最后两场，重跑只补写这两场
    store.files.delete('draft-1.md');
    store.files.delete('scenes/s06.md');
    store.files.delete('scenes/s07.md');
    const llm2 = mockClient();
    expect(await writeScenes({ llm: llm2, store, bible: pilot, outline })).toBe(draft);
    expect(llm2.backend.calls.map((c) => c.tag)).toEqual(['write/s06', 'write/s07']);
  });

  it('单场稿的格式修正：去掉多余的总标题，补上漏掉的场景标题', () => {
    expect(normalizeScene('# 总标题\n## 第 1 场　大厅\n正文', '## 第 1 场　大厅')).toBe('## 第 1 场　大厅\n正文');
    expect(normalizeScene('只有正文', '## 第 2 场　后厨　夜')).toBe('## 第 2 场　后厨　夜\n\n只有正文');
    expect(assembleDraft('T', ['a\n', 'b'])).toBe('# T\n\na\n\nb\n');
  });
});

describe('direct 写法', () => {
  it('提示词与 POC 原样一致，一次写完整集', async () => {
    const pb = (await poc('bible')).loadBible(PILOT);
    const { llm, seen } = pocLlm(['# 全集']);
    const { schema_version: _v, ...p } = premise;
    await (await poc('pipeline')).writeDirect({ llm, bible: pb, premise: p, tag: 'x' });
    const ours = mockClient({ 'write/direct': '# 全集' });
    const store = createMemoryStore();
    expect(await writeDirect({ llm: ours, store, bible: pilot, premise })).toBe('# 全集\n');
    expect(ours.backend.calls.map((c) => [c.role, c.system, c.prompt])).toEqual(seen.map((c) => [c.role, c.system, c.prompt]));
    expect(store.exists('draft-1.md')).toBe(true);
  });
});

describe('write 命令', () => {
  const W = ['--world', 'mini', '--mock'];
  const run = (root: string) => path.join(root, 'worlds/mini/episodes/ep01/runs/r1');

  it('--strategy writer 产出各场文件与初稿；大纲未批准时拒绝；中途换写法被拒绝', async () => {
    const root = tempRoot();
    await cli(root, ['premise', ...W, '--auto']);
    await cli(root, ['outline', ...W]);
    const blocked = await cli(root, ['write', ...W, '--strategy', 'writer']);
    expect(blocked.code).toBe(2);
    expect(blocked.err).toContain('大纲尚未批准');
    await cli(root, ['outline', ...W, '--approve']);
    const w = await cli(root, ['write', ...W, '--strategy', 'writer']);
    expect(w.code, w.err).toBe(0);
    expect(fs.readdirSync(path.join(run(root), 'scenes')).sort()).toEqual(['s01.md', 's02.md', 's03.md']);
    expect(fs.readFileSync(path.join(run(root), 'draft-1.md'), 'utf8')).toMatch(/^# .+\n\n## 第 1 场/);
    expect(YAML.parse(fs.readFileSync(path.join(run(root), 'run.yaml'), 'utf8')).strategy).toBe('writer');
    const sw = await cli(root, ['write', ...W, '--strategy', 'direct']);
    expect(sw.code).toBe(2);
    expect(sw.err).toContain('另开一个 --run');
    const bad = await cli(root, ['write', ...W, '--strategy', 'improv']);
    expect(bad.code).toBe(2);
  });

  it('direct 不需要大纲', async () => {
    const root = tempRoot();
    await cli(root, ['premise', ...W, '--auto']);
    const w = await cli(root, ['write', ...W, '--strategy', 'direct']);
    expect(w.code, w.err).toBe(0);
    expect(fs.existsSync(path.join(run(root), 'outline.yaml'))).toBe(false);
    expect(fs.readFileSync(path.join(run(root), 'draft-1.md'), 'utf8')).toContain('## 第 3 场');
  });

  it('续跑：预算在第 2 场触顶中断，放宽后重跑只补写剩下的场，调用计数不重复', async () => {
    const root = tempRoot();
    const cfg = (n: number) =>
      fs.writeFileSync(
        path.join(root, 'soulreel.config.yaml'),
        fs.readFileSync(path.join(REPO, 'soulreel.config.example.yaml'), 'utf8').replace('max_requests_per_run: 200', `max_requests_per_run: ${n}`),
      );
    cfg(100);
    await cli(root, ['premise', ...W, '--auto']);
    await cli(root, ['outline', ...W, '--approve']);
    const callsFile = path.join(run(root), 'calls.jsonl');
    const tags = () => fs.readFileSync(callsFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l).tag);
    const before = tags().length;
    cfg(2);
    const first = await cli(root, ['write', ...W]);
    expect(first.code).toBe(1);
    expect(first.err).toContain('max_requests_per_run');
    expect(fs.readdirSync(path.join(run(root), 'scenes'))).toEqual(['s01.md', 's02.md']);
    cfg(100);
    const second = await cli(root, ['write', ...W]);
    expect(second.code, second.err).toBe(0);
    expect(tags().slice(before)).toEqual(['write/s01', 'write/s02', 'write/s03']);
    const third = await cli(root, ['write', ...W]);
    expect(third.code).toBe(0);
    expect(tags().length).toBe(before + 3);
  });
});
