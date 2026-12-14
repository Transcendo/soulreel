// 离线假模型：完全确定性、不联网。
// 1. 夹具优先：按 tag 精确指定输出（供测试构造悄悄话、跨地点后果、超长稿等场景）。
// 2. 否则按请求附带的 hint 生成一份能通过校验的输出。
import type { BackendRequest, BackendResponse, MockHint, ModelBackend } from './types.ts';

/** 夹具：tag → 输出。值为字符串时原样返回，其余 JSON 序列化；{ responses: [...] } 表示按调用顺序依次返回（用完后重复最后一个）。 */
export type MockFixtures = Record<string, unknown>;

const chars = (s: string) => s.replace(/\s/g, '').length;

const FILLER = [
  '屋里的灯晃了一下，谁也没出声',
  '他把手里的东西往身后一藏，脸上纹丝不动',
  '门外的风把招牌吹得咣当一响',
  '对面的人眯起眼，好像看穿了什么，又好像什么都没看穿',
  '一阵怪响从墙里传出来，又戛然而止',
  '他清了清嗓子，摆出见过大世面的架势',
];
const TRIGGERS = ['一件老物件突然坏了', '一封寄错的信被拆开了', '一位陌生客人推门进来', '一句随口的玩笑被当了真', '一笔小账怎么也对不上', '一只野猫叼走了要紧的东西', '屋顶开始漏雨', '一张旧照片从墙缝里掉出来'];

function sceneText(header: string, speakers: string[], lo: number, salt: number): string {
  const parts = [header, `${FILLER[salt % FILLER.length]}。`];
  const who = speakers.length ? speakers : ['路人'];
  let k = 0;
  while (chars(parts.join('\n\n')) < lo) {
    const name = who[k % who.length]!;
    parts.push(k % 3 === 2 ? `${FILLER[(salt + k) % FILLER.length]}。` : `**${name}**：这是${name}的第${k + 1}句台词，${FILLER[(salt + k) % FILLER.length]}。`);
    k++;
  }
  return parts.join('\n\n');
}

function compress(draft: string, limit: number): string {
  const paras = draft.trim().split(/\n\s*\n/);
  const target = Math.floor(limit * 0.9);
  // 从最长的正文段落开始删（不删标题），直到不超过上限的九成。
  const order = paras
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !p.startsWith('#'))
    .sort((a, b) => chars(b.p) - chars(a.p) || b.i - a.i);
  const removed = new Set<number>();
  for (const { i } of order) {
    if (chars(paras.filter((_, j) => !removed.has(j)).join('\n\n')) <= target) break;
    removed.add(i);
  }
  return paras.filter((_, j) => !removed.has(j)).join('\n\n') + '\n';
}

function generate(hint: MockHint): unknown {
  switch (hint.kind) {
    case 'premises':
      return hint.seeds.map((s, i) => {
        const name = hint.names[s.flaw_of] ?? s.flaw_of;
        const trig = TRIGGERS[i % TRIGGERS.length]!;
        return {
          id: `p${String(i + 1).padStart(2, '0')}`,
          seed: s,
          logline: `${trig}，${name}出于自己的缺陷想省事糊弄过去（${s.engine_ids.join('+')}，第 ${i + 1} 号）`,
          trigger: trig,
          wants: { [s.flaw_of]: `${name}想把今天混过去` },
          escalation: '第一次掩盖捅出更大的篓子 → 第二次掩盖让所有人卷进来 → 全面失控',
          ending: '结果与努力正好相反，一切复位',
          guests: i === 0 ? [{ id: 'mock_guest', name: '送货员', persona: '一本正经的送货员', secret: '他送错了地址' }] : [{ id: '', name: '', persona: '', secret: '' }],
        };
      });
    case 'premise-rank':
      return {
        ranking: hint.ids.map((id, i) => ({
          id,
          fresh: 2 + ((i * 2) % 4),
          world_fit: 3 + (i % 2),
          escalation: 2 + (i % 3),
          funny: 3,
          note: `假模型对 ${id} 的评语`,
        })),
        // 故意写成第一个，用来验证代码不采用模型自己填的首选
        best_id: hint.ids[0],
      };
    case 'outline': {
      const n = hint.sceneCount;
      const loc = (i: number) => hint.locationIds[i % hint.locationIds.length]!;
      const guestIds = hint.guests.map((g) => g.id);
      const scenes = Array.from({ length: n }, (_, i) => {
        const id = `s${String(i + 1).padStart(2, '0')}`;
        const positions: Record<string, string> = Object.fromEntries(hint.castIds.map((c) => [c, loc(i)]));
        for (const g of guestIds) positions[g] = i === 0 ? 'offstage' : loc(i);
        return {
          id,
          structure_id: hint.structureIds[Math.min(Math.floor((i * hint.structureIds.length) / n), hint.structureIds.length - 1)],
          location: loc(i),
          time: `傍晚，第 ${i + 1} 场`,
          positions,
          purpose: `第 ${i + 1} 场：把篓子往大里推一步`,
          change: `第 ${i + 1} 场结束时误会又大了一圈`,
          goals: Object.fromEntries(hint.castIds.map((c) => [c, `${c} 在 ${id} 想要的东西`])),
          info_gap: [`${hint.flawOf} 以为别人都不知道`],
          must_happen: [],
          must_not: [],
          gags: hint.gagIds.slice(0, 1),
          strategy: i % 2 === 1 ? 'staged' : 'writer',
        };
      });
      return {
        title: hint.revision ? `${hint.title}（修订版）` : hint.title,
        guests: hint.guests,
        initial_state: {
          time: '傍晚',
          positions: Object.fromEntries([...hint.castIds.map((c) => [c, loc(0)]), ...guestIds.map((g) => [g, 'offstage'])]),
          props: { mock_prop: { name: '旧物件', at: loc(0), holder: null, state: '刚刚坏掉' } },
          facts: [{ id: 'f_secret', text: `${hint.flawOf} 瞒着大家的那个小篓子`, known_by: [hint.flawOf] }],
        },
        scenes,
        ending: { payoff: '结果与努力正好相反', reset: '第二天一切照旧' },
      };
    }
    case 'outline-critique':
      return {
        verdict: 'revise',
        issues: [{ scene_id: hint.sceneIds[0] ?? 's01', issue: '假模型意见：第一场的变化不够大', suggest: '加一个误会' }],
      };
    case 'scene':
      return sceneText(hint.header, hint.speakers, hint.chars[0], hint.header.length);
    case 'direct': {
      const scenes = Array.from({ length: hint.sceneCount }, (_, i) =>
        sceneText(`## 第 ${i + 1} 场　${hint.locationNames[i % hint.locationNames.length]}　傍晚`, hint.speakers, hint.chars[0], i),
      );
      return `# ${hint.title}\n\n${scenes.join('\n\n')}\n`;
    }
    case 'critique':
      return {
        scores: Object.fromEntries(hint.dims.map((d) => [d, 3])),
        continuity_errors: [],
        notes: [{ scene: '第 1 场', issue: '假模型意见：节奏可以更紧', suggest: '删掉一句解释' }],
      };
    case 'rewrite':
      return hint.draft.trim() + '\n';
    case 'compress':
      return compress(hint.draft, hint.limit);
    case 'sm-step': {
      if (hint.actors.length === 0 || hint.turns >= Math.min(4, hint.maxTurns)) return { do: 'end_scene', reason: '假模型：回合够了' };
      const pick = (k: number) => hint.actors[(hint.turns + k) % hint.actors.length]!;
      const queue = hint.actors.length > 1 ? [pick(0), pick(1)] : [pick(0)];
      return { do: 'cue', queue: queue.map((a, k) => ({ actor_id: a, cue: `假场务给 ${a} 的第 ${hint.turns + k + 1} 条提示` })) };
    }
    case 'character':
      return {
        thought: `${hint.name}在${hint.sceneId}第${hint.turn}步的心里话`,
        action: `${hint.name}在${hint.sceneId}做第${hint.turn}个动作`,
        dialogue: `${hint.name}在${hint.sceneId}的第${hint.turn}句台词`,
        audience: 'present',
        cover: '',
        move_to: null,
        attempt: null,
      };
    case 'ruling':
      return {
        verdict: 'partial',
        rule_ids: [],
        truth: '假模型：这次尝试只成功了一半',
        perceived: { [hint.location]: '这里的人看到一阵白烟冒起来又散了' },
        changes: {},
      };
    case 'scribe': {
      const body = hint.beats.flatMap((b) => [`${b.name}${b.action ? `：${b.action}` : ''}。`, ...(b.dialogue ? [`**${b.name}**：${b.dialogue}`] : [])]);
      return [hint.header, ...body].join('\n\n');
    }
    case 'judge': {
      const w = hint.bChars < hint.aChars ? '乙' : '甲';
      return { premise: w, character: w, escalation: w, funny: w, ending: w, continuity: '平', overall: w, margin: 'slight', reason: '假模型：篇幅更紧凑的一版胜出' };
    }
  }
}

export function createMockBackend(fixtures: MockFixtures = {}): ModelBackend & { calls: BackendRequest[] } {
  const cursor = new Map<string, number>();
  const calls: BackendRequest[] = [];

  function fromFixture(tag: string): string | undefined {
    const base = tag.split('#')[0]!;
    const key = tag in fixtures ? tag : base in fixtures ? base : undefined;
    if (key === undefined) return undefined;
    let v = fixtures[key];
    if (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray((v as { responses?: unknown }).responses)) {
      const list = (v as { responses: unknown[] }).responses;
      const i = cursor.get(key) ?? 0;
      cursor.set(key, i + 1);
      v = list[Math.min(i, list.length - 1)];
    }
    return typeof v === 'string' ? v : JSON.stringify(v);
  }

  return {
    protocol: 'mock',
    calls,
    async complete(req: BackendRequest): Promise<BackendResponse> {
      calls.push(req);
      let text = fromFixture(req.tag);
      if (text === undefined) {
        if (!req.hint) throw new Error(`假模型无法回应 ${req.tag}：既没有夹具，也没有结构化提示`);
        const v = generate(req.hint);
        text = typeof v === 'string' ? v : JSON.stringify(v);
      }
      return {
        text,
        tokensIn: Math.ceil(chars(req.system + req.prompt) / 2),
        tokensOut: Math.ceil(chars(text) / 2),
        ms: 0,
      };
    },
  };
}
