// 场戏引擎（staged 策略）：场务排戏 → 角色各演各的 → 场务判后果 → 书记整理。
// 关键点：给角色的上下文由 viewFor() 按知情规则拼出，不靠提示词要求保密。
import { OFFSTAGE } from './bible.mjs';

// ---------- 知情过滤（纯函数） ----------

/** 事件 e 在观看者 v 眼里是什么样；看不到则返回 null。 */
export function viewFor(v, e, names) {
  const nm = (id) => names.who(id);
  if (e.kind === 'line' || e.kind === 'attempt') {
    const said = e.dialogue ? ` 说：“${e.dialogue}”` : '';
    if (e.actor_id === v) {
      const mv = e.move ? ` 然后你去了${names.loc(e.move.to)}。` : '';
      return `你（心里想：${e.thought}）${e.action}${said}${mv}`;
    }
    const pos = e.positions[v];
    const parts = [];
    if (pos && pos !== OFFSTAGE && pos === e.location) {
      const whisper = Array.isArray(e.audience);
      const hears = !whisper || e.audience.includes(v);
      if (hears) parts.push(`${nm(e.actor_id)}${whisper ? '（压低声音，只让你听见）' : ''}：${e.action}${said}`);
      else parts.push(`${nm(e.actor_id)}：${e.cover}`);
      if (e.move) parts.push(`${nm(e.actor_id)}离开，去了${names.loc(e.move.to)}。`);
    } else if (e.move && pos && pos !== OFFSTAGE && e.move.to === pos) {
      parts.push(`${nm(e.actor_id)}从${names.loc(e.move.from)}进来了。`);
    }
    return parts.length ? parts.join(' ') : null;
  }
  if (e.kind === 'outcome' || e.kind === 'inject') {
    const pos = e.positions[v];
    return (pos && e.perceived && e.perceived[pos]) || null;
  }
  return null;
}

/** 观看者 v 不该看到的原文片段，用于事后审计提示词有没有泄露。 */
export function forbiddenFor(v, events, facts) {
  const out = [];
  const add = (kind, text, seq) => { if (text && text.length >= 8) out.push({ kind, text, seq }); };
  for (const e of events) {
    if (e.kind === 'line' || e.kind === 'attempt') {
      if (e.actor_id === v) continue;
      add('thought', e.thought, e.seq);
      add('cue', e.cue, e.seq);
      const pos = e.positions[v];
      const sameRoom = pos && pos !== OFFSTAGE && pos === e.location;
      const hears = sameRoom && (!Array.isArray(e.audience) || e.audience.includes(v));
      if (!hears) { add('dialogue', e.dialogue, e.seq); add('action', e.action, e.seq); }
    } else {
      add('truth', e.truth, e.seq);
      const pos = e.positions[v];
      for (const [loc, text] of Object.entries(e.perceived || {})) if (loc !== pos) add('perceived_elsewhere', text, e.seq);
    }
  }
  for (const f of facts) if (!f.known_by.includes(v)) add('fact', f.text, null);
  return out;
}

// ---------- 状态 ----------

export function applyChanges(state, changes) {
  if (!changes) return;
  Object.assign(state.positions, changes.positions || {});
  for (const [id, p] of Object.entries(changes.props || {})) state.props[id] = { ...(state.props[id] || {}), ...p };
  for (const f of changes.facts_new || []) if (f?.id && !state.facts.find((x) => x.id === f.id)) state.facts.push({ id: f.id, text: f.text, known_by: f.known_by || [] });
  for (const l of changes.facts_learned || []) {
    const f = state.facts.find((x) => x.id === l.fact_id);
    if (f) for (const who of l.by || []) if (!f.known_by.includes(who)) f.known_by.push(who);
  }
}

// ---------- 提示词 ----------

const CHARACTER_PROTOCOL = `你正在扮演一部动画情景喜剧里的一个角色。你不是编剧，你只是这个角色本人，只知道他知道的事。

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

function characterSystem(bible, outline, actorId) {
  const c = bible.cast[actorId];
  let who;
  if (c) who = bible.castFile(c);
  else {
    const g = outline.guests.find((x) => x.id === actorId);
    who = `### ${g.name}（id: ${g.id}，本集客串）\n人设：${g.persona}\n你的秘密：${g.secret}`;
  }
  return `${CHARACTER_PROTOCOL}\n\n${bible.worldCommon}\n\n【你是谁】\n\n${who}`;
}

function characterPrompt({ bible, outline, scene, state, episodeEvents, actorId, cue, names }) {
  const facts = state.facts.filter((f) => f.known_by.includes(actorId)).map((f) => `- ${f.text}`).join('\n') || '（无）';
  const lines = [];
  let lastScene = null;
  for (const e of episodeEvents) {
    const view = viewFor(actorId, e, names);
    if (!view) continue;
    if (e.scene_id !== lastScene) {
      const s = outline.scenes.find((x) => x.id === e.scene_id);
      lines.push(`\n〔${s?.time || ''}〕`);
      lastScene = e.scene_id;
    }
    lines.push(`- ${view}`);
  }
  const here = state.positions[actorId];
  const others = Object.entries(state.positions).filter(([id, loc]) => id !== actorId && loc === here && here !== OFFSTAGE).map(([id]) => `${names.who(id)}（${id}）`);
  const props = Object.entries(state.props)
    .filter(([, p]) => p.holder === actorId || (p.at === here && !p.holder))
    .map(([, p]) => `- ${p.name}${p.holder === actorId ? '（在你手里）' : ''}：${p.state}`)
    .join('\n') || '（无）';
  return [
    `【你知道的事实】\n${facts}`,
    `【到目前为止你亲历的事】${lines.join('\n') || '\n（刚开场）'}`,
    `【现在】时间：${scene.time || ''}。你在：${bible.locName(here)}（${here}）。和你在同一处的人：${others.join('、') || '没有别人'}。`,
    `【你看得到的东西】\n${props}`,
    `【这场戏你想要的】${scene.goals?.[actorId] || '按你的性格自然反应'}`,
    `【导演悄悄给你的提示（别人不知道）】${cue}`,
    '现在演你的下一步。只输出 JSON。',
  ].join('\n\n');
}

function smSystem(bible) {
  return `你是一部动画情景喜剧的场务（兼导演和规则裁判）。你知道全部设定、全集大纲和每个角色的心思。角色由各自独立的演员扮演，他们只知道自己该知道的事。

你的工作是让这一场戏按大纲演出来，而且好看：
- 每次决定接下来谁行动，并给他一句只有他能看到的提示。提示要具体、带压力、能逼出他的性格缺陷；但只能包含他已经知道的信息和表演方向，绝不能把他不知道的事实告诉他。
- 可以一次排 1～3 个人依次行动。
- 需要外部事件（有人敲门、东西响了）时，用 inject 插入，并按地点分别写出“在这里的人看到、听到了什么”。
- 这场戏的 must_happen 都发生、change 已经达成后，立刻收场。不要让角色原地打转或重复同一个梗。回合有限，要推着戏往前走。
- 至少演过 4 个角色回合才能收场。

${bible.full}`;
}

function describeEvent(e, names) {
  if (e.kind === 'line' || e.kind === 'attempt') {
    const aud = Array.isArray(e.audience) ? `〔只让 ${e.audience.join(',') || '无人'} 听到；旁人看到：${e.cover}〕` : '';
    const mv = e.move ? `〔移动：${e.move.from}→${e.move.to}〕` : '';
    const at = e.attempt ? `〔尝试：${e.attempt.summary}〕` : '';
    return `#${e.seq} ${names.who(e.actor_id)}@${e.location}（心里：${e.thought}）${e.action} “${e.dialogue}”${aud}${mv}${at}`;
  }
  return `#${e.seq} 【${e.kind === 'outcome' ? `后果:${e.verdict}` : '事件'}】真相：${e.truth || ''} 各处所见：${JSON.stringify(e.perceived)}`;
}

function smPrompt({ outline, scene, idx, state, sceneEvents, turns, maxTurns, names }) {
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

function rulingPrompt({ scene, state, event, names }) {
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

// ---------- 一场戏 ----------

export async function runStagedScene({ llm, bible, outline, scene, idx, state, episodeEvents, tag, maxTurns, scribe }) {
  const names = {
    who: (id) => bible.cast[id]?.name.replace(/（.*）/, '') || outline.guests.find((g) => g.id === id)?.name || id,
    loc: bible.locName,
  };
  const validIds = new Set([...Object.keys(bible.cast), ...outline.guests.map((g) => g.id)]);
  const sceneEvents = [];
  const audit = { checks: 0, leaks: [], warnings: [] };
  const push = (e) => { e.seq = episodeEvents.length + 1; e.scene_id = scene.id; sceneEvents.push(e); episodeEvents.push(e); };

  Object.assign(state.positions, scene.positions || {});
  let turns = 0;
  let smCalls = 0;
  let ended = false;

  while (!ended && turns < maxTurns && smCalls < maxTurns + 2) {
    smCalls++;
    const step = await llm.callJson({
      role: 'stage_manager', tag: `${tag}-sm${smCalls}`, system: smSystem(bible),
      prompt: smPrompt({ outline, scene, idx, state, sceneEvents, turns, maxTurns, names }),
      validate: (v) => { if (!['cue', 'inject', 'end_scene'].includes(v.do)) throw new Error('do 字段非法'); },
    });

    if (step.do === 'end_scene') {
      if (turns >= 3) ended = true;
      continue;
    }
    if (step.do === 'inject') {
      push({ kind: 'inject', location: step.location, positions: { ...state.positions }, truth: step.truth, perceived: step.perceived || {}, changes: step.changes });
      applyChanges(state, step.changes);
      continue;
    }

    for (const item of (step.queue || []).slice(0, 3)) {
      if (turns >= maxTurns) break;
      const actorId = item.actor_id;
      if (!validIds.has(actorId) || !state.positions[actorId]) { audit.warnings.push(`无效的行动者 ${actorId}`); continue; }
      turns++;

      const prompt = characterPrompt({ bible, outline, scene, state, episodeEvents, actorId, cue: item.cue, names });
      // 审计：这个角色不该看到的原文有没有出现在给他的上下文里（不含场务写的提示本身）。
      const body = prompt.replace(/【导演悄悄给你的提示（别人不知道）】[\s\S]*$/, '');
      for (const f of forbiddenFor(actorId, episodeEvents, state.facts)) {
        audit.checks++;
        if (body.includes(f.text)) audit.leaks.push({ viewer: actorId, ...f });
      }

      const t = await llm.callJson({
        role: 'character', tag: `${tag}-char-${actorId}-${turns}`, system: characterSystem(bible, outline, actorId), prompt,
        validate: (v) => { if (typeof v.action !== 'string' || typeof v.thought !== 'string') throw new Error('缺少 thought 或 action'); },
      });

      const from = state.positions[actorId];
      const whisper = Array.isArray(t.audience);
      const e = {
        kind: t.attempt ? 'attempt' : 'line', actor_id: actorId, location: from, positions: { ...state.positions },
        thought: t.thought, action: t.action, dialogue: t.dialogue || '',
        audience: whisper ? t.audience.filter((x) => validIds.has(x)) : 'present',
        cover: whisper ? (t.cover || `${names.who(actorId)}背过身去，看不清在做什么。`) : '',
        cue: item.cue, attempt: t.attempt || null,
      };
      if (t.move_to && t.move_to !== from) {
        if (!bible.connected(from, t.move_to) || (t.move_to !== OFFSTAGE && !bible.locations[t.move_to])) {
          audit.warnings.push(`非法移动 ${actorId}: ${from}→${t.move_to}`);
        } else {
          e.move = { from, to: t.move_to };
          state.positions[actorId] = t.move_to;
        }
      }
      push(e);

      if (e.attempt) {
        const r = await llm.callJson({
          role: 'stage_manager', tag: `${tag}-rule-${turns}`, system: smSystem(bible),
          prompt: rulingPrompt({ scene, state, event: e, names }),
          validate: (v) => { if (!['success', 'partial', 'backfire', 'blocked'].includes(v.verdict)) throw new Error('verdict 非法'); },
        });
        applyChanges(state, r.changes);
        push({ kind: 'outcome', actor_id: actorId, location: state.positions[actorId], positions: { ...state.positions }, verdict: r.verdict, rule_ids: r.rule_ids || [], truth: r.truth, perceived: r.perceived || {}, changes: r.changes });
        break; // 有后果的尝试会打断已排好的队列，交回场务重排
      }
    }
  }

  const record = sceneEvents.map((e) => describeEvent(e, names)).join('\n');
  const script = await scribe({ scene, idx, record });
  return { events: sceneEvents, script, audit, turns, smCalls };
}
