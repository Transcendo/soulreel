// 各阶段给假模型的结构化提示。真实模型看不到这些，它们只让离线假模型能对任意合法请求产出合法输出。
import type { Guest } from '../contracts/index.ts';

export type MockHint =
  | { kind: 'premises'; seeds: Array<{ flaw_of: string; engine_ids: string[] }>; names: Record<string, string> }
  | { kind: 'premise-rank'; ids: string[] }
  | {
      kind: 'outline';
      title: string;
      flawOf: string;
      guests: Guest[];
      castIds: string[];
      locationIds: string[];
      sceneCount: number;
      structureIds: string[];
      gagIds: string[];
      revision: boolean;
    }
  | { kind: 'outline-critique'; sceneIds: string[] }
  | { kind: 'scene'; header: string; speakers: string[]; chars: [number, number] }
  | { kind: 'direct'; title: string; locationNames: string[]; speakers: string[]; sceneCount: number; chars: [number, number] }
  | { kind: 'critique'; dims: string[] }
  | { kind: 'rewrite'; draft: string }
  | { kind: 'compress'; draft: string; limit: number }
  | { kind: 'sm-step'; turns: number; maxTurns: number; actors: string[] }
  | { kind: 'character'; actorId: string; name: string; turn: number; sceneId: string }
  | { kind: 'ruling'; location: string }
  | { kind: 'scribe'; header: string; beats: Array<{ name: string; action: string; dialogue: string }> }
  | { kind: 'judge'; aChars: number; bChars: number };
