import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadBible } from '../src/bible/index.ts';
import { ScriptSchema } from '../src/contracts/index.ts';
import { charLimit, checkLength, countChars, isGroupSpeaker, nameBook, parseScriptMd, renderScriptMd, toScriptJson } from '../src/stages/script-format.ts';
import { REPO } from './helpers/io.ts';

const pilot = loadBible(path.join(REPO, 'worlds/lighthouse-bistro'));
const META = { worldId: 'lighthouse-bistro', episodeId: 'ep01', runId: 'r1', strategy: 'writer' as const, models: { writer: 'mock/mock' } };

const SAMPLE = `# 金船锚神秘暗访日

## 第 1 场　一楼灯塔餐吧大厅　傍晚，暴雨

后厨传来一声尖利的漏气哨。弹簧门被撞开，林胡椒提着铜汤勺冲出来。

**林胡椒**（敲勺）：气压怎么掉到红线了？

阿噗趁乱把一截滚烫的断阀塞进老胡手心。老胡手一抖，脸上纹丝不动。

**老胡**（弹怀表盖，咔哒）：那是我特意调的"风暴角间歇式呼吸火候"。
`;

describe('字数', () => {
  it('不计空白', () => {
    expect(countChars('一 二\n三\t四　五')).toBe(5);
  });
  it('超过 playbook 上限 ×（1 + 容差）判为不合格', () => {
    expect(charLimit(pilot, 0.1)).toBe(4180);
    expect(checkLength('字'.repeat(4180), pilot, 0.1).ok).toBe(true);
    expect(checkLength('字'.repeat(4181), pilot, 0.1)).toEqual({ chars: 4181, limit: 4180, ok: false });
    expect(checkLength('字'.repeat(3801), pilot, 0).ok).toBe(false);
  });
});

describe('script.md ↔ script.json', () => {
  const names = nameBook(pilot, [{ id: 'raincoat_salesman', name: '灰雨衣推销员', persona: '', secret: '' }]);

  it('解析固定写法：标题、场景标题、动作行、带表演提示的台词', () => {
    const p = parseScriptMd(SAMPLE, names);
    expect(p.title).toBe('金船锚神秘暗访日');
    expect(p.scenes).toHaveLength(1);
    const s = toScriptJson(p, names, META).scenes[0]!;
    expect(s).toMatchObject({ id: 's01', location: 'bistro_hall', time: '傍晚，暴雨', present: ['chef_lin', 'captain_hu'] });
    expect(s.elements[1]).toEqual({ type: 'dialogue', speaker: 'chef_lin', name: '林胡椒', parenthetical: '敲勺', text: '气压怎么掉到红线了？' });
    expect(s.elements[3]).toMatchObject({ speaker: 'captain_hu', name: '老胡' });
    expect(s.elements[0]!.type).toBe('action');
  });

  it('称呼：全名、简称、客串的简称；"X的…"不算 X 本人；群体台词', () => {
    const b2 = nameBook(pilot, [
      { id: 'big_ming', name: '大个子阿铭', persona: '', secret: '' },
      { id: 'fiancee', name: '阿铭的未婚妻（背光剪影）', persona: '', secret: '' },
    ]);
    expect(b2.speakerId('老周')).toBe('old_zhou');
    expect(b2.speakerId('胡铁锚')).toBe('captain_hu');
    expect(b2.speakerId('阿铭')).toBe('big_ming');
    expect(b2.speakerId('未婚妻')).toBe('fiancee');
    expect(names.speakerId('灰雨衣')).toBe('raincoat_salesman');
    expect(names.speakerId('路人甲')).toBeUndefined();
    expect(names.speakerName('captain_hu')).toBe('老胡');
    expect(isGroupSpeaker('三人')).toBe(true);
    expect(isGroupSpeaker('三人组')).toBe(false);
  });

  it('宽松的写法也能解析：半角冒号与括号、无时间、不带空格的场次号', () => {
    const p = parseScriptMd('# T\n## 第3场 半地下蒸汽后厨\n**阿噗**(小声): 包在我身上！\n', names);
    expect(p.scenes[0]).toEqual({
      locationName: '半地下蒸汽后厨',
      time: '',
      elements: [{ type: 'dialogue', speaker: 'apu', name: '阿噗', parenthetical: '小声', text: '包在我身上！' }],
    });
  });

  it('场景标题：时间里可以带半角空格', () => {
    const a = parseScriptMd('# T\n## 第 1 场　小屋　傍晚 7 点\n', names);
    const b = parseScriptMd('# T\n## 第 1 场 小屋 傍晚 7 点\n', names);
    expect(a.scenes[0]).toMatchObject({ locationName: '小屋', time: '傍晚 7 点' });
    expect(b.scenes[0]).toMatchObject({ locationName: '小屋', time: '傍晚 7 点' });
  });

  it('往返：md → json → md 内容等价（json 通过校验、再解析结果相同、字数不变）', () => {
    const p = parseScriptMd(SAMPLE, names);
    const json = ScriptSchema.parse(toScriptJson(p, names, META));
    const md = renderScriptMd(json, names);
    expect(md.trim()).toBe(SAMPLE.trim());
    expect(toScriptJson(parseScriptMd(md, names), names, META)).toEqual(json);
  });

  it('往返：POC 的 12 份真实稿件（6 份初稿、6 份定稿）', () => {
    for (const pid of ['p1', 'p2']) {
      const outline = JSON.parse(fs.readFileSync(path.join(REPO, `experiments/poc/runs/poc1/${pid}/outline.json`), 'utf8')).outline;
      const nb = nameBook(pilot, outline.guests);
      for (const line of ['A', 'B', 'C']) {
        for (const f of ['draft.md', 'script.md']) {
          const src = fs.readFileSync(path.join(REPO, `experiments/poc/runs/poc1/${pid}/${line}/${f}`), 'utf8');
          const parsed = parseScriptMd(src, nb);
          expect(parsed.stray).toEqual([]);
          const json = ScriptSchema.parse(toScriptJson(parsed, nb, META));
          expect(json.scenes.length).toBeGreaterThanOrEqual(6);
          expect(json.scenes.every((s) => pilot.locations[s.location])).toBe(true);
          const md = renderScriptMd(json, nb);
          expect(countChars(md), `${pid}/${line}/${f}`).toBe(countChars(src));
          expect(toScriptJson(parseScriptMd(md, nb), nb, META)).toEqual(json);
        }
      }
    }
  });
});
