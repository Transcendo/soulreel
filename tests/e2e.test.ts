// 全流程：--mock 下从 premise 到 accept 一次跑通；每个阶段的产物存在且通过校验；第二次运行不再调用模型。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import {
  CallRecordSchema,
  CritiqueSchema,
  EpisodeLogSchema,
  OutlineSchema,
  PremiseCandidateSchema,
  PremiseSchema,
  RunManifestSchema,
  ScriptSchema,
} from '../src/contracts/index.ts';
import { checkOutline } from '../src/stages/outline.ts';
import { cli, listFiles, tempRoot } from './helpers/io.ts';

const W = ['--world', 'mini', '--mock'];
const worldOf = (root: string) => path.join(root, 'worlds/mini');
const runDir = (root: string, ep = 'ep01', run = 'r1') => path.join(worldOf(root), 'episodes', ep, 'runs', run);
const readYaml = (file: string) => YAML.parse(fs.readFileSync(file, 'utf8'));
const callCount = (root: string, ep = 'ep01', run = 'r1') => {
  const f = path.join(runDir(root, ep, run), 'calls.jsonl');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').length : 0;
};
const fingerprint = (dir: string) =>
  Object.fromEntries(
    listFiles(dir)
      .filter((f) => !f.split(path.sep).includes('runs'))
      .map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')]),
  );

async function ok(root: string, argv: string[]) {
  const r = await cli(root, argv);
  expect(r.code, `${argv.join(' ')}\n${r.err}`).toBe(0);
  return r;
}

describe('全流程：premise → outline → write → polish → accept', () => {
  it('逐个命令跑完一集：每个阶段的产物都通过校验；重跑不再调用模型；签收只改集目录和已播记录', async () => {
    const root = tempRoot();
    const before = fingerprint(worldOf(root));
    const dir = runDir(root);

    // 1. 点子：先出候选，停在人工确认点
    const p1 = await ok(root, ['premise', ...W, '--n', '4']);
    expect(p1.out).toContain('--pick <id>');
    const candidates = (readYaml(path.join(dir, 'premises.yaml')) as unknown[]).map((c) => PremiseCandidateSchema.parse(c));
    expect(candidates).toHaveLength(4);
    expect(fs.existsSync(path.join(dir, 'premise.yaml'))).toBe(false);
    await ok(root, ['premise', ...W, '--pick', candidates[1]!.id]);
    const premise = PremiseSchema.parse(readYaml(path.join(dir, 'premise.yaml')));
    expect(premise.id).toBe(candidates[1]!.id);

    // 2. 大纲：先生成，停在人工确认点，批准后才能写
    const o1 = await ok(root, ['outline', ...W]);
    expect(o1.out).toContain('--approve');
    expect((await cli(root, ['write', ...W])).code).toBe(2);
    await ok(root, ['outline', ...W, '--approve']);
    const bible = loadBible(worldOf(root));
    const outline = OutlineSchema.parse(readYaml(path.join(dir, 'outline.yaml')));
    expect(() => checkOutline(bible, outline)).not.toThrow();

    // 3. 初稿（默认 writer 写法）
    await ok(root, ['write', ...W]);
    for (const s of outline.scenes) expect(fs.existsSync(path.join(dir, `scenes/${s.id}.md`))).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'draft-1.md'), 'utf8')).toMatch(/^# /);

    // 4. 打磨
    const pol = await ok(root, ['polish', ...W]);
    expect(pol.out).toContain('soulreel accept --world mini --episode ep01 --run r1');
    CritiqueSchema.parse(readYaml(path.join(dir, 'critique-1.yaml')));
    expect(fs.existsSync(path.join(dir, 'draft-2.md'))).toBe(true);
    const script = ScriptSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8')));
    expect(script).toMatchObject({ world_id: 'mini', episode_id: 'ep01', meta: { run_id: 'r1', scene_strategy: 'writer' } });
    expect(Object.values(script.meta.models).every((m) => m === 'mock/mock')).toBe(true);
    const manifest = RunManifestSchema.parse(readYaml(path.join(dir, 'run.yaml')));
    expect(manifest.checkpoints.premise_pick?.mode).toBe('human');
    expect(manifest.checkpoints.outline_approve?.mode).toBe('human');
    expect(manifest.auto_skipped).toEqual([]);
    const calls = fs.readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => CallRecordSchema.parse(JSON.parse(l)));
    expect(calls.map((c) => c.tag)).toEqual(expect.arrayContaining(['premise/generate', 'premise/rank', 'outline/draft', 'outline/critique', 'write/s01', 'polish/critique-1', 'polish/rewrite-1']));

    // 到这里为止世界目录（runs/ 之外）一个字节都没变
    expect(fingerprint(worldOf(root))).toEqual(before);

    // 5. 第二次运行：所有阶段都已有产物，不再调用模型
    const n = callCount(root);
    for (const argv of [['premise'], ['outline', '--approve'], ['write'], ['polish'], ['run', '--auto']]) await ok(root, [...argv, ...W]);
    expect(callCount(root)).toBe(n);

    // 6. 签收：必须写明集号和运行
    expect((await cli(root, ['accept', ...W])).code).toBe(2);
    const acc = await ok(root, ['accept', ...W, '--episode', 'ep01', '--run', 'r1']);
    expect(acc.out).toContain('已签收 ep01');
    const ep = path.join(worldOf(root), 'episodes/ep01');
    expect(PremiseSchema.parse(readYaml(path.join(ep, 'premise.yaml')))).toEqual(premise);
    expect(OutlineSchema.parse(readYaml(path.join(ep, 'outline.yaml')))).toEqual(outline);
    expect(ScriptSchema.parse(JSON.parse(fs.readFileSync(path.join(ep, 'script.json'), 'utf8')))).toEqual(script);
    expect(fs.readFileSync(path.join(ep, 'script.md'), 'utf8')).toBe(fs.readFileSync(path.join(dir, 'script.md'), 'utf8'));
    const log = EpisodeLogSchema.parse(readYaml(path.join(worldOf(root), 'canon/episode-log.yaml')));
    expect(log.episodes.at(-1)).toMatchObject({ id: 'ep01', title: script.title, logline: premise.logline, engine_ids: premise.seed.engine_ids, run_id: 'r1' });
    expect(callCount(root)).toBe(n); // 签收不调用模型

    // 签收只改动了集目录的四个定稿文件和已播记录
    const after = fingerprint(worldOf(root));
    const changed = Object.keys(after).filter((f) => after[f] !== before[f]).sort();
    expect(changed).toEqual(
      ['canon/episode-log.yaml', 'episodes/ep01/outline.yaml', 'episodes/ep01/premise.yaml', 'episodes/ep01/script.json', 'episodes/ep01/script.md'].map((f) => f.split('/').join(path.sep)),
    );
    expect(Object.keys(before).filter((f) => !(f in after))).toEqual([]);

    // 签收后的世界仍能通过校验；同一集不能再签一次；下一集默认是 ep02
    await ok(root, ['validate', ...W]);
    const again = await cli(root, ['accept', ...W, '--episode', 'ep01', '--run', 'r1']);
    expect(again.code).toBe(2);
    expect(again.err).toContain('已经签收过');
    const next = await ok(root, ['premise', ...W, '--auto']);
    expect(next.out).toContain('episodes/ep02/runs/r1');
  });

  it('run --auto 一条命令跑到定稿，自动跳过的确认点记入 run.yaml，停在签收之前；重跑不再调用模型', async () => {
    const root = tempRoot();
    const before = fingerprint(worldOf(root));
    const r = await ok(root, ['run', ...W, '--auto']);
    expect(r.out).toContain('读完定稿后由人签收');
    const dir = runDir(root);
    ScriptSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8')));
    const m = RunManifestSchema.parse(readYaml(path.join(dir, 'run.yaml')));
    expect(m.auto_skipped).toEqual(['premise_pick', 'outline_approve']);
    expect(m.strategy).toBe('writer');
    expect(fingerprint(worldOf(root))).toEqual(before); // 没有签收
    const n = callCount(root);
    await ok(root, ['run', ...W, '--auto']);
    expect(callCount(root)).toBe(n);
  });

  it('run 不加 --auto：在每个确认点停下，人确认后重跑接着往下走', async () => {
    const root = tempRoot();
    const dir = runDir(root);
    const r1 = await ok(root, ['run', ...W]);
    expect(r1.out).toContain('--pick <id>');
    expect(fs.existsSync(path.join(dir, 'outline.yaml'))).toBe(false);
    await ok(root, ['premise', ...W, '--auto']);
    const r2 = await ok(root, ['run', ...W]);
    expect(r2.out).toContain('--approve');
    expect(fs.existsSync(path.join(dir, 'draft-1.md'))).toBe(false);
    await ok(root, ['outline', ...W, '--approve']);
    const r3 = await ok(root, ['run', ...W, '--strategy', 'direct']);
    expect((await cli(root, ['run', ...W, '--strategy', 'writer'])).code).toBe(2); // 已用 direct 开写，不能换
    expect(r3.out).toContain('读完定稿后由人签收');
    expect(ScriptSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8'))).meta.scene_strategy).toBe('direct');
  });

  it('签收的拒绝条件：定稿不完整、集目录里已有定稿文件、运行目录不存在', async () => {
    const root = tempRoot();
    await ok(root, ['premise', ...W, '--auto', '--episode', 'ep05']);
    const r1 = await cli(root, ['accept', ...W, '--episode', 'ep05', '--run', 'r1']);
    expect(r1.code).toBe(2);
    expect(r1.err).toContain('还没有完整的定稿');

    await ok(root, ['write', ...W, '--episode', 'ep05', '--strategy', 'direct']);
    await ok(root, ['polish', ...W, '--episode', 'ep05']);
    fs.writeFileSync(path.join(worldOf(root), 'episodes/ep05/premise.yaml'), 'schema_version: "0.4"\n');
    const r2 = await cli(root, ['accept', ...W, '--episode', 'ep05', '--run', 'r1']);
    expect(r2.code).toBe(2);
    expect(r2.err).toContain('不覆盖');
    expect(readYaml(path.join(worldOf(root), 'canon/episode-log.yaml')).episodes ?? []).toEqual([]);

    // 人移走旧文件后可以签收；direct 写法没有大纲，只复制三个文件
    fs.rmSync(path.join(worldOf(root), 'episodes/ep05/premise.yaml'));
    const r3 = await ok(root, ['accept', ...W, '--episode', 'ep05', '--run', 'r1']);
    expect(r3.out).toContain('premise.yaml、script.md、script.json');
    expect(fs.existsSync(path.join(worldOf(root), 'episodes/ep05/outline.yaml'))).toBe(false);

    expect((await cli(root, ['accept', ...W, '--episode', 'ep06', '--run', 'r1'])).code).toBe(2);
  });
});
