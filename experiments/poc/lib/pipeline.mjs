// 各阶段：点子、大纲、三条写作线、打磨、评审。
import fs from 'node:fs';
import path from 'node:path';
import { OFFSTAGE } from './bible.mjs';
import { runStagedScene } from './staging.mjs';

export async function cached(file, fn) {
  const isJson = file.endsWith('.json');
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file, 'utf8');
    return isJson ? JSON.parse(raw) : raw;
  }
  const v = await fn();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, isJson ? JSON.stringify(v, null, 2) : v);
  return v;
}

const showrunnerSystem = (bible) => `你是原创动画单元剧《${bible.world.name}》的总编剧。下面是本剧的全部设定，必须严格遵守。\n\n${bible.full}`;
const writerSystem = (bible) => `你是原创动画单元剧《${bible.world.name}》的编剧，擅长情景喜剧。下面是本剧的全部设定，必须严格遵守。\n\n${bible.full}`;
const criticSystem = (bible) => `你是原创动画单元剧《${bible.world.name}》的剧本编审，眼光毒、说话直，只关心这一集好不好看。下面是本剧的全部设定。\n\n${bible.full}`;

const sceneCount = (bible) => bible.playbook.format.scene_count;
const scriptChars = (bible) => bible.playbook.format.script_chars;

const formatSpec = (bible) => `剧本格式（Markdown）：
# 本集标题
## 第 1 场　地点名　时间
动作行独立成段，只写镜头里看得见、听得见的东西，用短句。
**角色名**（表演提示，可省略）：台词

写作规则：
- 不写内心独白和旁白解说。角色心里的算盘只能通过动作、表情和嘴硬的台词露出来。
- 台词短促、口癖鲜明。禁止寒暄，禁止把刚演过的事再解释一遍，禁止说教和总结。
- 每一场都要有事情发生变化；笑点来自角色的缺陷和信息差，而不是俏皮话堆砌。
- 全集 ${sceneCount(bible)[0]}～${sceneCount(bible)[1]} 场，总字数 ${scriptChars(bible)[0]}～${scriptChars(bible)[1]} 字。`;

// ---------- 1 点子 ----------

export function makeSeeds(bible, n) {
  const core = Object.values(bible.cast).filter((c) => c.tier === 'core').map((c) => c.id);
  const engines = bible.playbook.engines.map((e) => e.id);
  const seeds = [];
  for (let i = 0; i < n; i++) {
    const a = engines[i % engines.length];
    const b = engines[(i * 2 + 3) % engines.length];
    seeds.push({ flaw_of: core[i % core.length], engine_ids: a === b ? [a] : [a, b] });
  }
  return seeds;
}

export async function premiseStage({ llm, bible, n, used }) {
  const seeds = makeSeeds(bible, n);
  const premises = await llm.callJson({
    role: 'showrunner', tag: 'premise/generate', system: showrunnerSystem(bible),
    prompt: `为本剧构思 ${n} 个互不相同的单集点子。每个点子对应下面一个出题种子（主要由谁的缺陷惹祸 × 用到的喜剧引擎）：
${seeds.map((s, i) => `${i + 1}. flaw_of=${s.flaw_of}，engines=${s.engine_ids.join('+')}`).join('\n')}

要求：
- 每个点子都必须是只可能发生在这个世界、这几个角色身上的事，一句话就让人想看。
- 触发事件要小而具体（一件坏掉的东西、一句随口的话、一个走进来的人），不要宏大。
- 冲突至少升级两次，结尾荒诞，并且复位。
- 最多 1 个单集客串角色；地点只能用设定里已有的。
- 不许与下面这些已经用过的点子雷同：
${used.map((u) => `  · ${u}`).join('\n') || '  （暂无）'}

只输出 JSON 数组，每项格式：
{"id":"p01","seed":{"flaw_of":"","engine_ids":[]},"logline":"一句话点子","trigger":"今天出了什么小事","wants":{"角色id":"他这集想要什么"},"escalation":"冲突怎么一步步升级","ending":"怎么荒诞收场并复位","guests":[{"id":"","name":"","persona":"","secret":""}]}`,
    validate: (v) => { if (!Array.isArray(v) || v.length < 3) throw new Error('需要一个点子数组'); },
  });
  const ranking = await llm.callJson({
    role: 'critic', tag: 'premise/rank', system: criticSystem(bible),
    prompt: `下面是 ${premises.length} 个候选点子。逐个打分（1～5）并排序。

打分维度：fresh（新鲜、有意外）、world_fit（只可能发生在这个世界和这几个人身上）、escalation（有没有清楚的两次以上升级空间）、funny（画面想象出来好不好笑）。

${JSON.stringify(premises, null, 1)}

只输出 JSON：{"ranking":[{"id":"","fresh":0,"world_fit":0,"escalation":0,"funny":0,"note":"一句话理由"}],"best_id":""}
ranking 按从好到差排列。`,
    validate: (v) => { if (!v.best_id) throw new Error('缺少 best_id'); },
  });
  return { seeds, premises, ranking };
}

// ---------- 2 大纲 ----------

function validateOutline(bible, o) {
  const [lo, hi] = sceneCount(bible);
  if (!Array.isArray(o.scenes) || o.scenes.length < lo || o.scenes.length > hi) throw new Error(`场数必须在 ${lo}～${hi} 之间`);
  o.guests = o.guests || [];
  const ids = new Set([...Object.keys(bible.cast), ...o.guests.map((g) => g.id)]);
  const locOk = (l) => l === OFFSTAGE || bible.locations[l];
  for (const s of o.scenes) {
    if (!bible.locations[s.location]) throw new Error(`${s.id} 的 location "${s.location}" 不是设定里的地点 id`);
    for (const [who, loc] of Object.entries(s.positions || {})) {
      if (!ids.has(who)) throw new Error(`${s.id} 的 positions 里出现未知角色 id "${who}"`);
      if (!locOk(loc)) throw new Error(`${s.id} 的 positions 里出现未知地点 "${loc}"`);
    }
    for (const who of Object.keys(s.goals || {})) if (!ids.has(who)) throw new Error(`${s.id} 的 goals 里出现未知角色 id "${who}"`);
  }
  if (!o.initial_state?.positions || !o.ending?.payoff) throw new Error('缺少 initial_state 或 ending');
  o.initial_state.props = o.initial_state.props || {};
  o.initial_state.facts = o.initial_state.facts || [];
}

const OUTLINE_SCHEMA = `{
 "title": "本集标题",
 "guests": [{"id":"","name":"","persona":"","secret":""}],
 "initial_state": {
   "time": "",
   "positions": {"角色id": "地点id"},
   "props": {"道具id": {"name":"","at":"地点id","holder":"角色id或null","state":""}},
   "facts": [{"id":"f_xxx","text":"一条事实","known_by":["知道这件事的角色id"]}]
 },
 "scenes": [{
   "id": "s01",
   "structure_id": "setup|escalate|collide|payoff|reset",
   "location": "这场戏的主要地点id",
   "time": "",
   "positions": {"本场开场时每个涉及角色的id": "地点id；尚未登场的客串填 offstage"},
   "purpose": "这场戏要完成什么",
   "change": "这场戏结束时什么变了",
   "goals": {"角色id": "他这场想要什么（只给他本人看）"},
   "info_gap": ["谁不知道什么 / 谁误会了什么"],
   "must_happen": ["必须发生的事"],
   "must_not": ["不许发生的事"],
   "gags": ["用到的固定梗id"]
 }],
 "ending": {"payoff": "最后的包袱", "reset": "怎么复位"}
}`;

export async function outlineStage({ llm, bible, premise, tag }) {
  const [lo, hi] = sceneCount(bible);
  const ask = `把下面的点子展开成 ${lo}～${hi} 场戏的分场大纲。

【点子】
${JSON.stringify(premise, null, 1)}

要求：
- 按节目配方的骨架走：setup → 至少两次 escalate → collide → payoff → reset。
- 每场戏必须写清楚“结束时什么变了”，没有变化的场戏不要。
- 信息差是这部剧的发动机：每场都要写明谁不知道什么、谁误会了什么，并让误会一场比一场大。
- 前面埋下的东西（道具、谎话、固定梗）后面要用上。
- 一场戏可以同时涉及两个地点（比如有人在后厨动手脚、大厅的人只看到结果），用 positions 写清每个人在哪。
- 所有 id 必须使用设定里的角色 id 和地点 id。

只输出 JSON，格式：
${OUTLINE_SCHEMA}`;
  const draft = await llm.callJson({ role: 'showrunner', tag: `${tag}/draft`, system: showrunnerSystem(bible), prompt: ask, validate: (v) => validateOutline(bible, v) });
  const critique = await llm.callJson({
    role: 'critic', tag: `${tag}/critique`, system: criticSystem(bible),
    prompt: `审这份分场大纲的结构。重点看：冲突是否逐场升级、有没有原地踏步的场、信息差有没有越滚越大、前面埋的后面是否用上、结尾是否荒诞且复位、有没有违反禁区。

${JSON.stringify(draft, null, 1)}

只输出 JSON：{"verdict":"pass 或 revise","issues":[{"scene_id":"","issue":"","suggest":""}]}`,
    validate: (v) => { if (!['pass', 'revise'].includes(v.verdict)) throw new Error('verdict 非法'); },
  });
  if (critique.verdict === 'pass' || !critique.issues?.length) return { outline: draft, critique, revised: false };
  const outline = await llm.callJson({
    role: 'showrunner', tag: `${tag}/revise`, system: showrunnerSystem(bible),
    prompt: `${ask}\n\n【你的上一版大纲】\n${JSON.stringify(draft, null, 1)}\n\n【编审意见，逐条解决】\n${JSON.stringify(critique.issues, null, 1)}\n\n输出修改后的完整大纲 JSON。`,
    validate: (v) => validateOutline(bible, v),
  });
  return { outline, critique, revised: true };
}

// ---------- 3 三条写作线 ----------

/** A 线：设定 + 点子，一次写完整集。 */
export async function writeDirect({ llm, bible, premise, tag }) {
  return llm.call({
    role: 'writer', tag: `${tag}/draft`, system: writerSystem(bible),
    prompt: `根据下面的点子，写出完整的一集剧本。\n\n【点子】\n${JSON.stringify(premise, null, 1)}\n\n${formatSpec(bible)}\n\n只输出剧本正文，不要任何说明。`,
  });
}

const perScene = (bible, outline) => {
  const [lo, hi] = scriptChars(bible);
  const n = outline.scenes.length;
  return [Math.round(lo / n / 10) * 10, Math.round(hi / n / 10) * 10];
};
const sceneHeader = (bible, scene, idx) => `## 第 ${idx + 1} 场　${bible.locations[scene.location].name}　${scene.time || ''}`.trimEnd();

/** B 线：按大纲逐场由写手写。 */
export async function writeScenes({ llm, bible, outline, dir, tag }) {
  const [lo, hi] = perScene(bible, outline);
  const scenes = [];
  for (let i = 0; i < outline.scenes.length; i++) {
    const scene = outline.scenes[i];
    const text = await cached(path.join(dir, 'scenes', `${scene.id}.md`), () => llm.call({
      role: 'writer', tag: `${tag}/${scene.id}`, system: writerSystem(bible),
      prompt: `【全集大纲】\n${JSON.stringify(outline, null, 1)}\n\n【已经写好的前几场】\n${scenes.join('\n\n') || '（这是第一场）'}\n\n现在只写第 ${i + 1} 场（${scene.id}）。以这一行开头：\n${sceneHeader(bible, scene, i)}\n\n${formatSpec(bible)}\n- 这一场 ${lo}～${hi} 字。\n\n只输出这一场的剧本正文。`,
    }));
    scenes.push(text.trim());
  }
  return `# ${outline.title}\n\n${scenes.join('\n\n')}\n`;
}

/** C 线：按大纲逐场由角色扮演演出，书记整理。 */
export async function writeStaged({ llm, bible, outline, dir, tag, maxTurns, onlyScenes }) {
  const [lo, hi] = perScene(bible, outline);
  const stateFile = path.join(dir, 'state.json');
  const saved = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null;
  const state = saved?.state || structuredClone(outline.initial_state);
  const episodeEvents = saved?.events || [];
  const audits = saved?.audits || [];
  const scenes = [];
  const total = onlyScenes ?? outline.scenes.length;
  for (let i = 0; i < total; i++) {
    const scene = outline.scenes[i];
    const file = path.join(dir, 'scenes', `${scene.id}.md`);
    if (fs.existsSync(file)) { scenes.push(fs.readFileSync(file, 'utf8').trim()); continue; }
    const scribe = ({ record }) => llm.call({
      role: 'scribe', tag: `${tag}/${scene.id}-scribe`, system: writerSystem(bible),
      prompt: `你是书记。演员们刚刚按大纲即兴演完了第 ${i + 1} 场，下面是完整的演出记录（含每个人的心里话，观众看不到心里话）。把它整理成这一场的成稿剧本。

【本场大纲】\n${JSON.stringify(scene, null, 1)}

【已经成稿的前几场】\n${scenes.join('\n\n') || '（这是第一场）'}

【本场演出记录】\n${record}

整理规则：
- 不改变发生过的事实和先后顺序，不添加记录里没有的事件。
- 可以删掉重复和拖沓的回合、合并动作、收紧台词节奏；演员的好台词尽量原样保留。
- 心里话不能直接写出来，可以转化成动作、表情或括号里的表演提示。
- 悄悄话要让观众听到，并写明旁人没听见。

以这一行开头：\n${sceneHeader(bible, scene, i)}

${formatSpec(bible)}\n- 这一场 ${lo}～${hi} 字。\n\n只输出这一场的剧本正文。`,
    });
    const r = await runStagedScene({ llm, bible, outline, scene, idx: i, state, episodeEvents, tag: `${tag}/${scene.id}`, maxTurns, scribe });
    audits.push({ scene_id: scene.id, turns: r.turns, sm_calls: r.smCalls, checks: r.audit.checks, leaks: r.audit.leaks, warnings: r.audit.warnings });
    fs.mkdirSync(path.join(dir, 'scenes'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scenes', `${scene.id}.events.json`), JSON.stringify(r.events, null, 1));
    fs.writeFileSync(file, r.script);
    fs.writeFileSync(stateFile, JSON.stringify({ state, events: episodeEvents, audits }, null, 1));
    scenes.push(r.script.trim());
  }
  return { draft: `# ${outline.title}\n\n${scenes.join('\n\n')}\n`, audits };
}

// ---------- 4 打磨（三条线用同一套） ----------

export async function polish({ llm, bible, premise, draft, tag }) {
  const critique = await llm.callJson({
    role: 'critic', tag: `${tag}/critique`, system: criticSystem(bible),
    prompt: `审这一集剧本。逐维度打分（1～5），并指出最该改的地方。

维度：premise（点子用得好不好）、character（角色像不像）、escalation（冲突升级）、funny（好不好笑）、ending（结尾与复位）、continuity（有没有穿帮，包括角色说出了他不该知道的事）。

【点子】${premise.logline}

【剧本】\n${draft}

只输出 JSON：{"scores":{"premise":0,"character":0,"escalation":0,"funny":0,"ending":0,"continuity":0},"continuity_errors":[{"scene":"第几场","issue":""}],"notes":[{"scene":"第几场","issue":"","suggest":""}]}
notes 最多 8 条，按重要程度排列，要具体到哪一场哪几句。`,
    validate: (v) => { if (!v.scores) throw new Error('缺少 scores'); },
  });
  const script = await llm.call({
    role: 'writer', tag: `${tag}/rewrite`, system: writerSystem(bible),
    prompt: `下面是一集剧本的初稿和编审意见。请改出定稿。

改法：
- 逐条解决编审意见和穿帮问题，只改被点名的地方及其前后衔接。
- 顺手做一遍加包袱和删废话：解释性的台词换成动作，前面出现过的梗在后面接回来。
- 不改变场次结构和已经发生的事实。

【初稿】\n${draft}

【编审意见】\n${JSON.stringify({ continuity_errors: critique.continuity_errors, notes: critique.notes }, null, 1)}

${formatSpec(bible)}

只输出完整的定稿剧本正文，不要任何说明。`,
  });
  return { critique, script: script.trim() + '\n' };
}

// ---------- 5 评审 ----------

export async function judgePair({ llm, bible, premise, a, b, tag }) {
  return llm.callJson({
    role: 'judge', tag,
    system: `你是资深的动画情景喜剧剧本编审。你要比较同一个点子的两版剧本，判断哪一版作为一集 11 分钟的动画单元剧更好看。只看剧本本身的质量，不要因为篇幅长短、格式细节或写在前面还是后面而偏向任何一方。\n\n下面是这部剧的设定，供你判断角色是否走样：\n\n${bible.full}`,
    prompt: `【点子】${premise.logline}

==================== 剧本甲 ====================
${a}

==================== 剧本乙 ====================
${b}

逐维度判断哪一版更好（填 "甲"、"乙" 或 "平"）：
- premise：点子用得更透、更有意外
- character：角色更像本人，缺陷真的在起作用
- escalation：冲突一步步升级得更好，没有原地踏步
- funny：读起来更好笑（笑点来自角色和信息差，而非俏皮话）
- ending：结尾的包袱和复位更好
- continuity：更少穿帮（包括角色说出他不该知道的事）

然后给出总体判断。

只输出 JSON：{"premise":"","character":"","escalation":"","funny":"","ending":"","continuity":"","overall":"甲 或 乙","margin":"slight 或 clear","reason":"两三句话说明决定性的差别"}`,
    validate: (v) => { if (!['甲', '乙'].includes(v.overall)) throw new Error('overall 必须是 甲 或 乙'); },
  });
}
