// 命令行：一集的分阶段命令（--mock）。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { OutlineSchema, PremiseSchema, RunManifestSchema } from '../src/contracts/index.ts';
import { acquireLock } from '../src/store/index.ts';
import { cli, tempRoot } from './helpers/io.ts';

const runDir = (root: string, ep = 'ep01', run = 'r1') => path.join(root, 'worlds/mini/episodes', ep, 'runs', run);
const read = (file: string) => YAML.parse(fs.readFileSync(file, 'utf8'));
const W = ['--world', 'mini', '--mock'];

describe('premise 与 outline 命令', () => {
  it('premise --auto 与 outline --approve 产出通过校验的 premise.yaml、outline.yaml', async () => {
    const root = tempRoot();
    const p = await cli(root, ['premise', ...W, '--auto']);
    expect(p.code, p.err).toBe(0);
    const dir = runDir(root);
    const premise = PremiseSchema.parse(read(path.join(dir, 'premise.yaml')));
    const o = await cli(root, ['outline', ...W, '--approve']);
    expect(o.code, o.err).toBe(0);
    const outline = OutlineSchema.parse(read(path.join(dir, 'outline.yaml')));
    expect(outline.premise_id).toBe(premise.id);
    expect(outline.episode_id).toBe('ep01');
    const m = RunManifestSchema.parse(read(path.join(dir, 'run.yaml')));
    expect(m.checkpoints.premise_pick).toMatchObject({ mode: 'auto', value: premise.id });
    expect(m.checkpoints.outline_approve!.mode).toBe('human');
    expect(m.auto_skipped).toEqual(['premise_pick']);
    expect(m.models.showrunner).toBe('mock/mock');
  });

  it('不给 --pick 或 --auto 时停在确认点并提示下一条命令；--pick 选指定的点子', async () => {
    const root = tempRoot();
    const a = await cli(root, ['premise', ...W, '--episode', 'ep03', '--run', 'x', '--n', '4']);
    expect(a.code).toBe(0);
    expect(a.out).toContain('soulreel premise --world mini --episode ep03 --run x --mock --pick <id>');
    expect(fs.existsSync(path.join(runDir(root, 'ep03', 'x'), 'premise.yaml'))).toBe(false);
    const bad = await cli(root, ['premise', ...W, '--episode', 'ep03', '--run', 'x', '--pick', 'nope']);
    expect(bad.code).toBe(1);
    expect(bad.err).toContain('没有 id 为 "nope"');
    const b = await cli(root, ['premise', ...W, '--episode', 'ep03', '--run', 'x', '--pick', 'p03']);
    expect(b.code, b.err).toBe(0);
    expect(read(path.join(runDir(root, 'ep03', 'x'), 'premise.yaml')).id).toBe('p03');
    // 已选定后换点子会被拒绝
    const c = await cli(root, ['premise', ...W, '--episode', 'ep03', '--run', 'x', '--pick', 'p01']);
    expect(c.code).toBe(2);
    expect(c.err).toContain('另开一个 --run');
    // 大纲未批准时停在确认点
    const o = await cli(root, ['outline', ...W, '--episode', 'ep03', '--run', 'x']);
    expect(o.out).toContain('--approve');
    expect(read(path.join(runDir(root, 'ep03', 'x'), 'run.yaml')).checkpoints.outline_approve).toBeUndefined();
  });

  it('没有选定点子就跑 outline 会报错；手改坏的大纲在批准时被拦下', async () => {
    const root = tempRoot();
    const o = await cli(root, ['outline', ...W]);
    expect(o.code).toBe(2);
    expect(o.err).toContain('还没有选定点子');
    await cli(root, ['premise', ...W, '--auto']);
    await cli(root, ['outline', ...W]);
    const file = path.join(runDir(root), 'outline.yaml');
    const edited = read(file);
    edited.scenes[0].location = 'moon';
    fs.writeFileSync(file, YAML.stringify(edited));
    const r = await cli(root, ['outline', ...W, '--approve']);
    expect(r.code).toBe(1);
    expect(r.err).toContain('结构不合格');
    expect(r.err).toContain('moon');
  });

  it('同一运行目录正被别的进程写入时报错退出', async () => {
    const root = tempRoot();
    const release = acquireLock(runDir(root));
    try {
      const r = await cli(root, ['premise', ...W, '--auto']);
      expect(r.code).toBe(1);
      expect(r.err).toContain('只允许一个进程写入');
    } finally {
      release();
    }
  });

  it('没有配置文件又不加 --mock 时提示复制示例配置', async () => {
    const root = tempRoot();
    const r = await cli(root, ['premise', '--world', 'mini', '--auto']);
    expect(r.code).toBe(1);
    expect(r.err).toContain('soulreel.config.example.yaml');
  });
});
