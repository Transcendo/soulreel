// 一场戏的演出循环（staged 写法）：场务排戏 → 角色各演各的 → 场务判后果 → 书记整理。
// 移植自 experiments/poc/lib/staging.mjs 的 runStagedScene，另外按 POC 的工程经验补了三处：
//   - 同一步既移动又尝试：带原因重出一次，仍如此就只保留移动〔经验 2〕；
//   - 某一步在修复重试后仍不合格：再请求一次，仍失败就抛出写明卡点的错误〔经验 11〕；
//   - 泄露审计把场务写给该地点的"所见"算作合法可见〔经验 3〕。
import type { Bible } from '../bible/types.ts';
import {
  AttemptRulingSchema,
  CharacterTurnSchema,
  OFFSTAGE,
  StageManagerStepSchema,
  type CharacterTurn,
  type Outline,
  type OutlineScene,
  type SceneAudit,
  type StageEvent,
  type WorldState,
} from '../contracts/index.ts';
import { OutputInvalidError } from '../llm/errors.ts';
import type { GenerateRequest, LlmClient } from '../llm/types.ts';
import { writerSystem } from '../prompts/common.ts';
import { SPLIT_MOVE_ATTEMPT_NOTE, characterSystem, describeEvent, rulingPrompt, scribePrompt, smPrompt, smSystem } from '../prompts/staging.ts';
import { sceneHeader } from '../prompts/common.ts';
import { applyChanges, auditContext, characterContext, stageNames } from './knowledge.ts';

/** 场戏某一步在修复重试、再请求一次之后仍不合格。已完成的场戏已保存，重跑从这一场接上。 */
export class StagingStepError extends Error {
  readonly sceneId: string;
  readonly tag: string;
  constructor(sceneId: string, tag: string, reason: string) {
    super(`场戏 ${sceneId} 卡在 ${tag}：模型输出在修复重试和再请求一次之后仍不合格（${reason}）。已完成的场戏都已保存，重跑同一条命令会从 ${sceneId} 接着演。`);
    this.sceneId = sceneId;
    this.tag = tag;
  }
}

/** 结构化请求：LlmClient 已带一次修复重试；仍不合格就再请求一次〔经验 11〕。 */
async function ask<T>(llm: LlmClient, req: GenerateRequest<T>, sceneId: string): Promise<T> {
  try {
    return await llm.generate(req);
  } catch (e) {
    if (!(e instanceof OutputInvalidError)) throw e;
    try {
      return await llm.generate({ ...req, tag: `${req.tag}#again` });
    } catch (e2) {
      if (e2 instanceof OutputInvalidError) throw new StagingStepError(sceneId, req.tag, e2.message);
      throw e2;
    }
  }
}

export interface StagedSceneInput {
  llm: LlmClient;
  bible: Bible;
  outline: Outline;
  scene: OutlineScene;
  idx: number;
  /** 场前的世界状态（不会被改动）。 */
  state: WorldState;
  /** 本集之前各场的全部事件（不会被改动）。 */
  episodeEvents: StageEvent[];
  /** 已经成稿的前几场，给书记参考。 */
  written: string[];
  budget: [number, number];
  maxTurns: number;
  /** 调用标签前缀，如 "write"、"p1/C"。 */
  tag: string;
}

export interface StagedSceneResult {
  events: StageEvent[];
  state: WorldState;
  script: string;
  audit: SceneAudit;
}

const hasMove = (t: CharacterTurn, from: string) => !!t.move_to && t.move_to !== from;

export async function runStagedScene(input: StagedSceneInput): Promise<StagedSceneResult> {
  const { llm, bible, outline, scene, idx, maxTurns } = input;
  const tag = `${input.tag}/${scene.id}`;
  const names = stageNames(bible, outline.guests);
  const validIds = new Set([...bible.castIds, ...outline.guests.map((g) => g.id)]);
  const allEvents = [...input.episodeEvents];
  const sceneEvents: StageEvent[] = [];
  const audit: SceneAudit = { scene_id: scene.id, turns: 0, sm_calls: 0, checks: 0, leaks: [], warnings: [] };
  const push = (e: Omit<StageEvent, 'seq' | 'scene_id'>) => {
    const full = { ...e, seq: allEvents.length + 1, scene_id: scene.id } as StageEvent;
    sceneEvents.push(full);
    allEvents.push(full);
    return full;
  };

  let state: WorldState = structuredClone(input.state);
  Object.assign(state.positions, scene.positions ?? {});
  const castHere = () => Object.keys(scene.positions).filter((id) => validIds.has(id) && state.positions[id] && state.positions[id] !== OFFSTAGE);

  let turns = 0;
  let smCalls = 0;
  let ended = false;

  while (!ended && turns < maxTurns && smCalls < maxTurns + 2) {
    smCalls++;
    const step = await ask(
      llm,
      {
        role: 'stage_manager',
        tag: `${tag}/sm-${smCalls}`,
        system: smSystem(bible),
        prompt: smPrompt({ outline, scene, idx, state, sceneEvents, turns, maxTurns, names }),
        schema: StageManagerStepSchema,
        hint: { kind: 'sm-step', turns, maxTurns, actors: castHere() },
      },
      scene.id,
    );

    if (step.do === 'end_scene') {
      if (turns >= 3) ended = true;
      continue;
    }
    if (step.do === 'inject') {
      push({ kind: 'inject', location: step.location, positions: { ...state.positions }, truth: step.truth, perceived: step.perceived, changes: step.changes });
      state = applyChanges(state, step.changes);
      continue;
    }

    for (const item of step.queue.slice(0, 3)) {
      if (turns >= maxTurns) break;
      const actorId = item.actor_id;
      if (!validIds.has(actorId) || !state.positions[actorId]) {
        audit.warnings.push(`无效的行动者 ${actorId}`);
        continue;
      }
      turns++;

      const prompt = characterContext({ bible, outline, scene, state, episodeEvents: allEvents, actorId, cue: item.cue, names });
      const a = auditContext(actorId, prompt, allEvents, state.facts);
      audit.checks += a.checks;
      audit.leaks.push(...a.leaks);

      const from = state.positions[actorId]!;
      const req: GenerateRequest<CharacterTurn> = {
        role: 'character',
        actorId,
        tag: `${tag}/char-${actorId}-${turns}`,
        system: characterSystem(bible, outline.guests, actorId),
        prompt,
        schema: CharacterTurnSchema,
        hint: { kind: 'character', actorId, name: names.who(actorId), turn: turns, sceneId: scene.id },
      };
      let t = await ask(llm, req, scene.id);
      if (hasMove(t, from) && t.attempt) {
        t = await ask(llm, { ...req, tag: `${req.tag}#split`, prompt: `${prompt}\n\n${SPLIT_MOVE_ATTEMPT_NOTE}` }, scene.id);
        if (hasMove(t, from) && t.attempt) {
          audit.warnings.push(`${actorId} 同一步既移动又尝试，重出后仍是如此：保留移动，丢弃尝试「${t.attempt.summary}」`);
          t = { ...t, attempt: null };
        }
      }

      const whisper = Array.isArray(t.audience);
      const e: Omit<StageEvent, 'seq' | 'scene_id'> = {
        kind: t.attempt ? 'attempt' : 'line',
        actor_id: actorId,
        location: from,
        positions: { ...state.positions },
        thought: t.thought,
        action: t.action,
        dialogue: t.dialogue || '',
        audience: Array.isArray(t.audience) ? t.audience.filter((x) => validIds.has(x)) : 'present',
        cover: whisper ? t.cover || `${names.who(actorId)}背过身去，看不清在做什么。` : '',
        cue: item.cue,
        attempt: t.attempt ?? null,
      };
      if (hasMove(t, from)) {
        const to = t.move_to!;
        if (!bible.connected(from, to) || (to !== OFFSTAGE && !bible.locations[to])) {
          audit.warnings.push(`非法移动 ${actorId}: ${from}→${to}（只能去相邻的地点），已拒绝`);
        } else {
          e.move = { from, to };
          state = applyChanges(state, { positions: { [actorId]: to } });
        }
      }
      const pushed = push(e);

      if (pushed.attempt) {
        const r = await ask(
          llm,
          {
            role: 'stage_manager',
            tag: `${tag}/rule-${turns}`,
            system: smSystem(bible),
            prompt: rulingPrompt({ scene, state, event: pushed, names }),
            schema: AttemptRulingSchema,
            hint: { kind: 'ruling', location: from },
          },
          scene.id,
        );
        state = applyChanges(state, r.changes);
        push({
          kind: 'outcome',
          actor_id: actorId,
          location: state.positions[actorId] ?? from,
          positions: { ...state.positions },
          verdict: r.verdict,
          rule_ids: r.rule_ids,
          truth: r.truth,
          perceived: r.perceived,
          changes: r.changes,
        });
        break; // 有后果的尝试会打断已排好的队列，交回场务重排
      }
    }
  }

  audit.turns = turns;
  audit.sm_calls = smCalls;
  const header = sceneHeader(bible, scene, idx);
  const record = sceneEvents.map((e) => describeEvent(e, names)).join('\n');
  const script = await llm.text({
    role: 'scribe',
    tag: `${tag}/scribe`,
    system: writerSystem(bible),
    prompt: scribePrompt({ bible, scene, idx, written: input.written, record, budget: input.budget }),
    hint: {
      kind: 'scribe',
      header,
      beats: sceneEvents
        .filter((e) => e.kind === 'line' || e.kind === 'attempt')
        .map((e) => ({ name: names.who(e.actor_id ?? ''), action: e.action ?? '', dialogue: e.dialogue ?? '' })),
    },
  });
  return { events: sceneEvents, state, script, audit };
}
