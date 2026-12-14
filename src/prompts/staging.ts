// 场戏引擎（staged 写法）的提示词。正文从 experiments/poc/lib/staging.mjs 与 pipeline.mjs 原样移植，
// 只有两处有意的改动（测试里逐字核对其余部分）：
//   1. 场务的系统提示把完整设定放在最前，以便走 API 时命中前缀缓存〔经验 7〕；
//   2. 书记多一条规则：同一地点的连续动作合并书写，一场戏内切换地点不超过三次〔经验 8〕。
// 给角色的上下文（"你知道的事实""你亲历的事"）由 staging/knowledge.ts 按知情规则拼出，不在这里。
import type { Bible } from '../bible/types.ts';
import type { Guest, OutlineScene, StageEvent, WorldState, Outline } from '../contracts/index.ts';
import { formatSpec, sceneHeader } from './common.ts';

/** 场戏里对人和地点的称呼（与 POC 一致：角色名去掉括号部分）。 */
export interface StageNames {
  who: (id: string) => string;
  loc: (id: string) => string;
}

export const CHARACTER_PROTOCOL = `你正在扮演一部动画情景喜剧里的一个角色。你不是编剧，你只是这个角色本人，只知道他知道的事。

每次你只演“一步”：一个动作，加上最多两三句台词。然后停下，等别人反应。

规则：
1. 完全用这个角色的性格、欲望、缺陷和口癖行动。缺陷要真的起作用：该嘴硬就嘴硬，该抠门就抠门，不许突然变得通情达理。
2. 台词短促、有画面感。不寒暄，不解释，不总结，不讲道理。
3. 你只知道你亲眼看到、亲耳听到的事。没看见的事不要假装知道，可以瞎猜、可以误会——误会越合乎你的性格越好。
4. 想做“有后果的事”（动设备、抢东西、用土办法修东西等）时，只写你怎么尝试，不要写结果；并在 attempt 里用一句话说明你在尝试什么。结果由世界决定。
5. 想背着同屋的人说话或做小动作：audience 填能听到的人的 id 数组（空数组表示谁也不让知道），并在 cover 里写旁人看到的样子（不含任何台词内容）。否则 audience 填 "present"。
6. 要去相邻的地点：move_to 填地点 id。移动和到了以后做的事要分两步，这一步只写离开时的动作和台词。
7. 不要替别的角色说话或行动。

只输出 JSON：
{"thought":"心里真实的算盘（只有你自己知道）","action":"看得见的动作神态","dialogue":"台词，没有就填空字符串","audience":"present 或 [角色id]","cover":"悄悄话时旁人看到的样子，否则空字符串","move_to":null,"attempt":null}
attempt 的格式：{"summary":"你在尝试什么","target":"对象"}`;

/** 角色的系统提示：协议 + 角色能知道的世界常识（不含铁律）+ 本人档案。不含任何别人的秘密。 */
export function characterSystem(bible: Bible, guests: Guest[], actorId: string): string {
  const c = bible.cast[actorId];
  let who: string;
  if (c) who = bible.castFile(c);
  else {
    const g = guests.find((x) => x.id === actorId);
    if (!g) throw new Error(`未知的角色 ${actorId}`);
    who = `### ${g.name}（id: ${g.id}，本集客串）\n人设：${g.persona}\n你的秘密：${g.secret}`;
  }
  return `${CHARACTER_PROTOCOL}\n\n${bible.worldCommon}\n\n【你是谁】\n\n${who}`;
}

/** 角色单步被退回时追加在提示后面的说明（同一步既移动又尝试，经验 2）。 */
export const SPLIT_MOVE_ATTEMPT_NOTE =
  '【上一步不合格】你在同一步里既移动（move_to）又尝试有后果的事（attempt），这样说不清事情发生在哪个地点。请重演这一步：要么只移动（attempt 填 null），要么留在原地尝试（move_to 填 null）。只输出 JSON。';

export const SM_PROTOCOL = `你是一部动画情景喜剧的场务（兼导演和规则裁判）。你知道全部设定、全集大纲和每个角色的心思。角色由各自独立的演员扮演，他们只知道自己该知道的事。

你的工作是让这一场戏按大纲演出来，而且好看：
- 每次决定接下来谁行动，并给他一句只有他能看到的提示。提示要具体、带压力、能逼出他的性格缺陷；但只能包含他已经知道的信息和表演方向，绝不能把他不知道的事实告诉他。
- 可以一次排 1～3 个人依次行动。
- 需要外部事件（有人敲门、东西响了）时，用 inject 插入，并按地点分别写出“在这里的人看到、听到了什么”。
- 这场戏的 must_happen 都发生、change 已经达成后，立刻收场。不要让角色原地打转或重复同一个梗。回合有限，要推着戏往前走。
- 至少演过 4 个角色回合才能收场。`;

/** 场务的系统提示：完整设定在最前（不随回合变化，便于前缀缓存），工作说明在后。 */
export const smSystem = (bible: Bible) => `${bible.full}\n\n${SM_PROTOCOL}`;

/** 一条事件在场务和书记眼里的样子（含心里话等全部信息，只给全知的场务和书记）。 */
export function describeEvent(e: StageEvent, names: StageNames): string {
  if (e.kind === 'line' || e.kind === 'attempt') {
    const aud = Array.isArray(e.audience) ? `〔只让 ${e.audience.join(',') || '无人'} 听到；旁人看到：${e.cover}〕` : '';
    const mv = e.move ? `〔移动：${e.move.from}→${e.move.to}〕` : '';
    const at = e.attempt ? `〔尝试：${e.attempt.summary}〕` : '';
    return `#${e.seq} ${names.who(e.actor_id ?? '')}@${e.location}（心里：${e.thought}）${e.action} “${e.dialogue}”${aud}${mv}${at}`;
  }
  return `#${e.seq} 【${e.kind === 'outcome' ? `后果:${e.verdict}` : '事件'}】真相：${e.truth || ''} 各处所见：${JSON.stringify(e.perceived)}`;
}

export function smPrompt(input: {
  outline: Outline;
  scene: OutlineScene;
  idx: number;
  state: WorldState;
  sceneEvents: StageEvent[];
  turns: number;
  maxTurns: number;
  names: StageNames;
}): string {
  const { outline, scene, idx, state, sceneEvents, turns, maxTurns, names } = input;
  const map = outline.scenes.map((s, i) => `${i + 1}. ${s.id}：${s.purpose} → ${s.change}`).join('\n');
  return [
    `【全集大纲】${outline.title}\n${map}\n结尾：${outline.ending.payoff}；${outline.ending.reset}`,
    `【现在演第 ${idx + 1} 场】\n${JSON.stringify(scene, null, 1)}`,
    `【当前世界状态】\n${JSON.stringify(state, null, 1)}`,
    `【本场已经演出的内容】\n${sceneEvents.map((e) => describeEvent(e, names)).join('\n') || '（尚未开始）'}`,
    `已用角色回合 ${turns}/${maxTurns}。`,
    `决定下一步。只输出 JSON，三选一：
{"do":"cue","queue":[{"actor_id":"角色id","cue":"给他的私密提示"}]}
{"do":"inject","location":"事件发生的地点id","truth":"客观上发生了什么","perceived":{"地点id":"在这里的人看到听到了什么"},"changes":{"positions":{},"props":{},"facts_new":[],"facts_learned":[]}}
{"do":"end_scene","reason":"为什么可以收场"}`,
  ].join('\n\n');
}

export function rulingPrompt(input: { scene: OutlineScene; state: WorldState; event: StageEvent; names: StageNames }): string {
  const { scene, state, event, names } = input;
  return [
    `【本场大纲】\n${JSON.stringify(scene, null, 1)}`,
    `【当前世界状态】\n${JSON.stringify(state, null, 1)}`,
    `【角色刚才的尝试】\n${describeEvent(event, names)}`,
    `按世界铁律判定这次尝试的后果。要求：
- verdict 从 success / partial / backfire / blocked 里选；触发了哪条铁律就写进 rule_ids。
- truth 写客观上发生了什么（只有你知道）。
- perceived 按地点分别写：在这个地点的人看到、听到了什么。只写他们感知得到的现象，绝不能夹带他们看不到的原因。没有受影响的地点不要写。
- changes 写世界状态的变化（人的位置、道具状态、新产生的事实及知情人）。
只输出 JSON：
{"verdict":"","rule_ids":[],"truth":"","perceived":{"地点id":""},"changes":{"positions":{},"props":{},"facts_new":[{"id":"","text":"","known_by":[]}],"facts_learned":[{"fact_id":"","by":[]}]}}`,
  ].join('\n\n');
}

/** 书记的新增规则〔经验 8〕。 */
export const SCRIBE_CUT_RULE = '- 同一地点的连续动作合并书写，一场戏内切换地点不超过三次。';

export function scribePrompt(input: {
  bible: Bible;
  scene: OutlineScene;
  idx: number;
  written: string[];
  record: string;
  budget: [number, number];
}): string {
  const { bible, scene, idx, written, record, budget } = input;
  const [lo, hi] = budget;
  return `你是书记。演员们刚刚按大纲即兴演完了第 ${idx + 1} 场，下面是完整的演出记录（含每个人的心里话，观众看不到心里话）。把它整理成这一场的成稿剧本。

【本场大纲】\n${JSON.stringify(scene, null, 1)}

【已经成稿的前几场】\n${written.join('\n\n') || '（这是第一场）'}

【本场演出记录】\n${record}

整理规则：
- 不改变发生过的事实和先后顺序，不添加记录里没有的事件。
- 可以删掉重复和拖沓的回合、合并动作、收紧台词节奏；演员的好台词尽量原样保留。
- 心里话不能直接写出来，可以转化成动作、表情或括号里的表演提示。
- 悄悄话要让观众听到，并写明旁人没听见。
${SCRIBE_CUT_RULE}

以这一行开头：\n${sceneHeader(bible, scene, idx)}

${formatSpec(bible)}\n- 这一场 ${lo}～${hi} 字。\n\n只输出这一场的剧本正文。`;
}
