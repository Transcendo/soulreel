// 知情过滤与状态更新：全部是纯函数，不调用模型、不碰文件。
// 给角色的上下文只由这里按知情规则拼出（AGENTS.md 第 3 节），不把完整记录交给模型再叮嘱它保密。
// 移植自 experiments/poc/lib/staging.mjs 的 viewFor / forbiddenFor / applyChanges / characterPrompt。
import type { Bible } from '../bible/types.ts';
import { OFFSTAGE, type Guest, type Outline, type OutlineScene, type PropState, type StageEvent, type StateChanges, type WorldState } from '../contracts/index.ts';
import type { StageNames } from '../prompts/staging.ts';

export type { StageNames } from '../prompts/staging.ts';

/** 与 POC 相同的称呼：角色名去掉括号部分；客串用名字；都不是就用 id。 */
export function stageNames(bible: Bible, guests: Guest[]): StageNames {
  return {
    who: (id) => bible.cast[id]?.name.replace(/（.*）/, '') || guests.find((g) => g.id === id)?.name || id,
    loc: bible.locName,
  };
}

const isPerformance = (e: StageEvent) => e.kind === 'line' || e.kind === 'attempt';
const isWhisper = (e: StageEvent): e is StageEvent & { audience: string[] } => Array.isArray(e.audience);

/** 事件发生时 v 在不在事件所在的地点（offstage 不算在任何地点）。 */
function presentAt(v: string, e: StageEvent): boolean {
  const pos = e.positions[v];
  return !!pos && pos !== OFFSTAGE && pos === e.location;
}

/** 事件 e 在观看者 v 眼里是什么样；看不到则返回 null。 */
export function viewFor(v: string, e: StageEvent, names: StageNames): string | null {
  const nm = (id: string | undefined) => names.who(id ?? '');
  if (isPerformance(e)) {
    const said = e.dialogue ? ` 说：“${e.dialogue}”` : '';
    if (e.actor_id === v) {
      const mv = e.move ? ` 然后你去了${names.loc(e.move.to)}。` : '';
      return `你（心里想：${e.thought}）${e.action}${said}${mv}`;
    }
    const pos = e.positions[v];
    const parts: string[] = [];
    if (presentAt(v, e)) {
      const whisper = isWhisper(e);
      const hears = !whisper || e.audience.includes(v);
      if (hears) parts.push(`${nm(e.actor_id)}${whisper ? '（压低声音，只让你听见）' : ''}：${e.action}${said}`);
      else parts.push(`${nm(e.actor_id)}：${e.cover}`);
      if (e.move) parts.push(`${nm(e.actor_id)}离开，去了${names.loc(e.move.to)}。`);
    } else if (e.move && pos && pos !== OFFSTAGE && e.move.to === pos) {
      parts.push(`${nm(e.actor_id)}从${names.loc(e.move.from)}进来了。`);
    }
    return parts.length ? parts.join(' ') : null;
  }
  // outcome / inject：只拿到自己所在地点的那段描述；truth 不给任何角色；不在任何地点的人什么也拿不到。
  const pos = e.positions[v];
  if (!pos || pos === OFFSTAGE) return null;
  return e.perceived?.[pos] || null;
}

export interface ForbiddenText {
  kind: 'thought' | 'cue' | 'dialogue' | 'action' | 'truth' | 'perceived_elsewhere' | 'fact';
  text: string;
  seq: number | null;
}

/** 观看者 v 不该看到的原文片段，用于审计给他的上下文有没有泄露。太短的片段（< 8 字）不查，避免误报。 */
export function forbiddenFor(v: string, events: StageEvent[], facts: WorldState['facts']): ForbiddenText[] {
  const out: ForbiddenText[] = [];
  const add = (kind: ForbiddenText['kind'], text: string | undefined, seq: number | null) => {
    if (text && text.length >= 8) out.push({ kind, text, seq });
  };
  for (const e of events) {
    if (isPerformance(e)) {
      if (e.actor_id === v) continue;
      add('thought', e.thought, e.seq);
      add('cue', e.cue, e.seq);
      const hears = presentAt(v, e) && (!isWhisper(e) || e.audience.includes(v));
      if (!hears) {
        add('dialogue', e.dialogue, e.seq);
        add('action', e.action, e.seq);
      }
    } else {
      add('truth', e.truth, e.seq);
      const pos = e.positions[v];
      for (const [loc, text] of Object.entries(e.perceived ?? {})) if (loc !== pos || pos === OFFSTAGE) add('perceived_elsewhere', text, e.seq);
    }
  }
  for (const f of facts) if (!f.known_by.includes(v)) add('fact', f.text, null);
  return out;
}

/** 场务写给 v 当时所在地点的"所见"：对 v 合法可见，审计时不算泄露〔经验 3〕。 */
export function legitPerceived(v: string, events: StageEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (isPerformance(e)) continue;
    const pos = e.positions[v];
    const text = pos && pos !== OFFSTAGE ? e.perceived?.[pos] : undefined;
    if (text) out.push(text);
  }
  return out;
}

/** 按状态变化得到新的世界状态（不改动传入的 state）。 */
export function applyChanges(state: WorldState, changes?: StateChanges | null): WorldState {
  const next: WorldState = structuredClone(state);
  if (!changes) return next;
  Object.assign(next.positions, changes.positions ?? {});
  for (const [id, p] of Object.entries(changes.props ?? {})) next.props[id] = { ...(next.props[id] ?? {}), ...p } as PropState;
  for (const f of changes.facts_new ?? []) {
    if (f?.id && !next.facts.find((x) => x.id === f.id)) next.facts.push({ id: f.id, text: f.text, known_by: [...(f.known_by ?? [])] });
  }
  for (const l of changes.facts_learned ?? []) {
    const f = next.facts.find((x) => x.id === l.fact_id);
    if (f) for (const who of l.by ?? []) if (!f.known_by.includes(who)) f.known_by.push(who);
  }
  return next;
}

export const CUE_SECTION = '【导演悄悄给你的提示（别人不知道）】';

export interface CharacterContextInput {
  bible: Bible;
  outline: Outline;
  scene: OutlineScene;
  state: WorldState;
  /** 全集到目前为止的全部事件（含其他地点、其他人的心里话）；过滤在这里完成。 */
  episodeEvents: StageEvent[];
  actorId: string;
  cue: string;
  names: StageNames;
}

/** 拼出给角色 actorId 的这一步上下文：只含他知道的事实、他亲历的事件、他所在地点看得到的东西、他自己的目标和提示。 */
export function characterContext(input: CharacterContextInput): string {
  const { bible, outline, scene, state, episodeEvents, actorId, cue, names } = input;
  const facts = state.facts.filter((f) => f.known_by.includes(actorId)).map((f) => `- ${f.text}`).join('\n') || '（无）';
  const lines: string[] = [];
  let lastScene: string | null = null;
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
  const here = state.positions[actorId] ?? OFFSTAGE;
  const others = Object.entries(state.positions)
    .filter(([id, loc]) => id !== actorId && loc === here && here !== OFFSTAGE)
    .map(([id]) => `${names.who(id)}（${id}）`);
  const props =
    Object.entries(state.props)
      .filter(([, p]) => p.holder === actorId || (p.at === here && !p.holder))
      .map(([, p]) => `- ${p.name}${p.holder === actorId ? '（在你手里）' : ''}：${p.state}`)
      .join('\n') || '（无）';
  return [
    `【你知道的事实】\n${facts}`,
    `【到目前为止你亲历的事】${lines.join('\n') || '\n（刚开场）'}`,
    `【现在】时间：${scene.time || ''}。你在：${bible.locName(here)}（${here}）。和你在同一处的人：${others.join('、') || '没有别人'}。`,
    `【你看得到的东西】\n${props}`,
    `【这场戏你想要的】${scene.goals?.[actorId] || '按你的性格自然反应'}`,
    `${CUE_SECTION}${cue}`,
    '现在演你的下一步。只输出 JSON。',
  ].join('\n\n');
}

export interface ContextAudit {
  checks: number;
  leaks: Array<ForbiddenText & { viewer: string }>;
}

/**
 * 运行时泄露审计：给 viewer 的上下文里有没有出现他不该看到的原文。
 * 不查本回合场务给他本人的提示；场务写给他当时所在地点的"所见"先整段剔除，不算泄露〔经验 3〕。
 */
export function auditContext(viewer: string, context: string, events: StageEvent[], facts: WorldState['facts']): ContextAudit {
  let body = context.split(CUE_SECTION)[0]!;
  for (const t of legitPerceived(viewer, events)) body = body.split(t).join('');
  const leaks: ContextAudit['leaks'] = [];
  const forbidden = forbiddenFor(viewer, events, facts);
  for (const f of forbidden) if (body.includes(f.text)) leaks.push({ viewer, ...f });
  return { checks: forbidden.length, leaks };
}
