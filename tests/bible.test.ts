import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BibleError, aliasesOf, loadBible } from '../src/bible/index.ts';
import { FIXTURES, REPO, cli, tempRoot } from './helpers/io.ts';

describe('设定加载', () => {
  it('示范世界 lighthouse-bistro 通过校验', () => {
    const b = loadBible(path.join(REPO, 'worlds/lighthouse-bistro'));
    expect(b.castIds).toEqual(['apu', 'captain_hu', 'chef_lin', 'old_zhou']);
    expect(Object.keys(b.locations)).toEqual(['bistro_hall', 'galley_kitchen', 'lantern_deck']);
    expect(b.connected('bistro_hall', 'galley_kitchen')).toBe(true);
    expect(b.connected('galley_kitchen', 'lantern_deck')).toBe(false);
    expect(b.connected('offstage', 'galley_kitchen')).toBe(true);
    expect(b.full).toContain('【世界铁律】');
    // 角色能看到的常识里不含铁律
    expect(b.worldCommon).not.toContain('rule_boiler_temper');
    // 档案文本去掉了视觉描述
    expect(b.castFile(b.cast.apu!)).not.toContain('visual_anchor');
  });

  it('角色称呼：全名、括号前、括号里', () => {
    expect(aliasesOf('胡铁锚（老胡）')).toEqual(['胡铁锚（老胡）', '胡铁锚', '老胡']);
    expect(aliasesOf('阿噗')).toEqual(['阿噗']);
  });

  it('soulreel validate 对示范世界输出 OK', async () => {
    const r = await cli(REPO, ['validate', '--world', 'lighthouse-bistro']);
    expect(r.code).toBe(0);
    expect(r.out).toContain('OK');
  });

  it('测试用最小世界通过校验', async () => {
    const root = tempRoot();
    const r = await cli(root, ['validate', '--world', 'mini']);
    expect(r.err).toBe('');
    expect(r.out).toContain('OK');
  });

  const badDir = path.join(FIXTURES, 'bad-worlds');
  const cases = fs.readdirSync(badDir).sort();
  it('坏设定夹具至少 5 种', () => expect(cases.length).toBeGreaterThanOrEqual(5));

  for (const name of cases) {
    it(`坏设定 ${name} 报出明确错误`, async () => {
      const expected = fs.readFileSync(path.join(badDir, name, 'expected.txt'), 'utf8').trim().split('\n');
      expect(() => loadBible(path.join(badDir, name))).toThrow(BibleError);
      const root = tempRoot({ [name]: path.join(badDir, name) });
      const r = await cli(root, ['validate', '--world', name]);
      expect(r.code).toBe(1);
      expect(r.out).not.toContain('OK');
      for (const line of expected) expect(r.err).toContain(line);
    });
  }
});
