import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { BudgetSchema, OutlineSchema } from '../src/contracts/index.ts';
import {
  ArtifactError,
  cachedText,
  cachedYaml,
  createFsStore,
  createMemoryStore,
  episodeRunDir,
  experimentRunDir,
  nextEpisodeId,
  readManifest,
  recordCheckpoint,
  updateManifest,
} from '../src/store/index.ts';
import { loadBible } from '../src/bible/index.ts';
import { REPO, listFiles, tempRoot } from './helpers/io.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'soulreel-store-'));
const X = z.object({ a: z.number() });

describe('文件存储', () => {
  for (const [name, make] of [
    ['fs', () => createFsStore(tmp(), 'r1')],
    ['memory', () => createMemoryStore('r1')],
  ] as const) {
    it(`${name}：读写 YAML/JSON/JSONL/文本，列目录，子目录视图`, () => {
      const s = make();
      expect(s.exists('a.yaml')).toBe(false);
      expect(s.readYaml('a.yaml', X)).toBeUndefined();
      s.writeYaml('a.yaml', { a: 1 });
      expect(s.readYaml('a.yaml', X)).toEqual({ a: 1 });
      s.writeJson('dir/b.json', { a: 2 });
      expect(s.readJson('dir/b.json', X)).toEqual({ a: 2 });
      s.appendJsonl('c.jsonl', { a: 3 });
      s.appendJsonl('c.jsonl', { a: 4 });
      expect(s.readJsonl('c.jsonl', X).map((x) => x.a)).toEqual([3, 4]);
      s.writeText('dir/z.md', '# hi');
      expect(s.list('dir')).toEqual(['b.json', 'z.md']);
      const sub = s.sub('p1/A');
      sub.writeText('draft-1.md', 'x');
      expect(s.readText('p1/A/draft-1.md')).toBe('x');
      s.writeYaml('bad.yaml', { a: 'no' });
      expect(() => s.readYaml('bad.yaml', X)).toThrow(ArtifactError);
      expect(() => s.readYaml('bad.yaml', X)).toThrow('bad.yaml');
    });
  }

  it('拒绝写到运行目录之外，写入不留临时文件', () => {
    const dir = tmp();
    const s = createFsStore(path.join(dir, 'run'), 'r1');
    expect(() => s.writeText('../escape.txt', 'x')).toThrow('运行目录之外');
    expect(() => s.writeText('/etc/passwd', 'x')).toThrow('运行目录之外');
    s.writeText('ok.txt', 'x');
    expect(listFiles(dir)).toEqual(['run/ok.txt']);
  });

  it('存在即跳过：已有产物直接读出，不再生成；手改坏了会报出文件名', async () => {
    const s = createMemoryStore();
    let made = 0;
    const make = async () => (made++, 'v');
    expect(await cachedText(s, 'x.md', make)).toBe('v');
    expect(await cachedText(s, 'x.md', make)).toBe('v');
    expect(made).toBe(1);
    s.writeText('outline.yaml', 'title: 只有标题\n');
    await expect(cachedYaml(s, 'outline.yaml', OutlineSchema, async () => ({}) as never)).rejects.toThrow('outline.yaml 不合法');
  });

  it('run.yaml：记录写法、模型、预算与被自动跳过的确认点', () => {
    const s = createMemoryStore('r9');
    const budget = BudgetSchema.parse({});
    updateManifest(s, { kind: 'episode', worldId: 'mini', episodeId: 'ep01', budget }, (m) => {
      m.strategy = 'writer';
      m.models = { writer: 'mock/mock' };
      recordCheckpoint(m, 'premise_pick', 'auto', 'p02');
    });
    updateManifest(s, { kind: 'episode', worldId: 'mini', budget }, (m) => recordCheckpoint(m, 'outline_approve', 'human'));
    const m = readManifest(s)!;
    expect(m.run_id).toBe('r9');
    expect(m.episode_id).toBe('ep01');
    expect(m.strategy).toBe('writer');
    expect(m.checkpoints.premise_pick).toMatchObject({ mode: 'auto', value: 'p02' });
    expect(m.checkpoints.outline_approve!.mode).toBe('human');
    expect(m.auto_skipped).toEqual(['premise_pick']);
    expect(m.budget.max_requests_per_run).toBe(200);
  });

  it('运行目录布局与集号', () => {
    expect(episodeRunDir('/r', 'w', 'ep02', 'r1')).toBe('/r/worlds/w/episodes/ep02/runs/r1');
    expect(experimentRunDir('/r', 'x1')).toBe('/r/experiments/runs/x1');
    expect(() => episodeRunDir('/r', 'w', '../x', 'r1')).toThrow('集号');
    expect(() => episodeRunDir('/r', 'w', 'ep01', '../../etc')).toThrow('运行 id');
    // 示范世界的 ep01 已有人工写的参考点子，所以下一个可用的是 ep02
    const pilot = loadBible(path.join(REPO, 'worlds/lighthouse-bistro'));
    expect(nextEpisodeId(REPO, 'lighthouse-bistro', pilot.log)).toBe('ep02');
    const root = tempRoot();
    expect(nextEpisodeId(root, 'mini', { schema_version: '0.4', episodes: [] })).toBe('ep01');
    expect(nextEpisodeId(root, 'mini', { schema_version: '0.4', episodes: [{ id: 'ep01', title: 't', logline: 'l', core_gag: '', engine_ids: [], gags_used: [], guests: [] }] })).toBe('ep02');
  });
});
