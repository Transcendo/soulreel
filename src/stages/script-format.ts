// 成稿格式：script.md 的固定写法、script.md ↔ script.json 的解析与生成、字数统计（纯函数）。
//
//   # 本集标题
//   ## 第 1 场　地点名　时间
//   动作行独立成段。
//   **角色名**（表演提示，可省略）：台词
import { aliasesOf } from '../bible/build.ts';
import type { Bible } from '../bible/types.ts';
import { OFFSTAGE, SCHEMA_VERSION, type Guest, type Outline, type Script, type ScriptElement, type Strategy } from '../contracts/index.ts';

/** 字数：不计任何空白。 */
export const countChars = (s: string) => s.replace(/\s/g, '').length;

/** 成稿字数上限：playbook 上限 ×（1 + 容差）。 */
export const charLimit = (bible: Bible, tolerance: number) => Math.floor(bible.playbook.format.script_chars[1] * (1 + tolerance));

export interface LengthCheck {
  chars: number;
  limit: number;
  ok: boolean;
}
export function checkLength(text: string, bible: Bible, tolerance: number): LengthCheck {
  const chars = countChars(text);
  const limit = charLimit(bible, tolerance);
  return { chars, limit, ok: chars <= limit };
}

// ---- 称呼与地点名 ----

export interface NameBook {
  speakerId(name: string): string | undefined;
  speakerName(id: string): string;
  locationId(name: string): string | undefined;
  locationName(id: string): string;
}

const shortest = (xs: string[]) => [...xs].sort((a, b) => a.length - b.length)[0]!;

export function nameBook(bible: Bible, guests: Guest[] = []): NameBook {
  const byName = new Map<string, string>();
  const display = new Map<string, string>();
  for (const id of bible.castIds) {
    const c = bible.cast[id]!;
    for (const a of c.aliases) byName.set(a, id);
    display.set(id, shortest(c.aliases));
  }
  for (const g of guests) {
    const aliases = aliasesOf(g.name);
    for (const a of aliases) if (!byName.has(a)) byName.set(a, g.id);
    display.set(g.id, shortest(aliases));
  }
  const locByName = new Map(Object.values(bible.locations).map((l) => [l.name, l.id]));
  // 稿子里常用简称（"灰雨衣推销员"写成"灰雨衣"）：精确对不上时，取唯一一个互相包含的称呼。
  const fuzzy = (name: string): string | undefined => {
    if (name.length < 2) return undefined;
    // "阿铭的未婚妻"里虽然含有"阿铭"，说的却不是阿铭本人，排除这种"X的…"。
    const hits = new Set(
      [...byName].filter(([a]) => a.length >= 2 && ((a.includes(name) && !a.includes(`${name}的`)) || name.includes(a))).map(([, id]) => id),
    );
    return hits.size === 1 ? [...hits][0] : undefined;
  };
  return {
    speakerId: (name) => byName.get(name.trim()) ?? fuzzy(name.trim()),
    speakerName: (id) => display.get(id) ?? id,
    locationId: (name) => locByName.get(name.trim()) ?? (bible.locations[name.trim()] ? name.trim() : undefined),
    locationName: (id) => bible.locations[id]?.name ?? id,
  };
}

/** 群体台词（"三人""众人"齐声说）不算未知角色。 */
export const isGroupSpeaker = (name: string) => /^(众人|大家|全体|所有人|齐声|[两二三四五六七八九十]人|[两二三四五六七八九十]个人)$/.test(name.trim());

// ---- 解析 ----

export interface ParsedScene {
  locationName: string;
  time: string;
  elements: ScriptElement[];
}

export interface ParsedScript {
  title: string;
  scenes: ParsedScene[];
  /** 标题与第一场之间、无法归入任何场的文字。 */
  stray: string[];
}

const HEADER = /^##\s*第\s*([0-9一二三四五六七八九十百]+)\s*场(?:[\s　]+(.*))?$/;
const DIALOGUE = /^\*\*([^*\n]+?)\*\*\s*(?:[（(]([^）)\n]*)[）)])?\s*[：:]\s*([\s\S]*)$/;

/** 场景标题里"地点　时间"的切分：有全角空格就按全角空格分，否则只切出第一个词作地点（时间里可以有半角空格）。 */
function splitHeader(rest: string): { locationName: string; time: string } {
  if (rest.includes('\u3000')) {
    const parts = rest.split(/\u3000+/).map((x) => x.trim()).filter(Boolean);
    return { locationName: parts[0] ?? '', time: parts.slice(1).join('\u3000') };
  }
  const m = rest.match(/^(\S+)\s*(.*)$/);
  return { locationName: m?.[1] ?? '', time: m?.[2]?.trim() ?? '' };
}

export function parseScriptMd(md: string, names: NameBook): ParsedScript {
  const out: ParsedScript = { title: '', scenes: [], stray: [] };
  let cur: ParsedScene | undefined;
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#\s+/.test(line) && !line.startsWith('##')) {
      if (!out.title) out.title = line.replace(/^#\s+/, '').trim();
      else (cur ? cur.elements.push({ type: 'action', text: line }) : out.stray.push(line));
      continue;
    }
    const h = line.match(HEADER);
    if (h) {
      cur = { ...splitHeader((h[2] ?? '').trim()), elements: [] };
      out.scenes.push(cur);
      continue;
    }
    if (!cur) {
      out.stray.push(line);
      continue;
    }
    const d = line.match(DIALOGUE);
    if (d) {
      const name = d[1]!.trim();
      const el: ScriptElement = { type: 'dialogue', speaker: names.speakerId(name) ?? name, name, text: d[3]!.trim() };
      if (d[2] !== undefined && d[2].trim()) el.parenthetical = d[2].trim();
      cur.elements.push(el);
    } else {
      cur.elements.push({ type: 'action', text: line });
    }
  }
  return out;
}

export interface ScriptMeta {
  worldId: string;
  episodeId: string;
  runId: string;
  strategy: Strategy;
  models: Record<string, string>;
}

/** 解析结果 → script.json。有大纲时场次 id 与在场人物参照大纲。 */
export function toScriptJson(parsed: ParsedScript, names: NameBook, meta: ScriptMeta, outline?: Outline): Script {
  return {
    schema_version: SCHEMA_VERSION,
    world_id: meta.worldId,
    episode_id: meta.episodeId,
    title: parsed.title,
    scenes: parsed.scenes.map((s, i) => {
      const o = outline?.scenes.length === parsed.scenes.length ? outline.scenes[i] : undefined;
      const present: string[] = [];
      const add = (id: string) => !present.includes(id) && present.push(id);
      if (o) for (const [id, loc] of Object.entries(o.positions)) if (loc !== OFFSTAGE) add(id);
      for (const e of s.elements) if (e.type === 'dialogue') add(e.speaker);
      return {
        id: o?.id ?? `s${String(i + 1).padStart(2, '0')}`,
        location: names.locationId(s.locationName) ?? s.locationName,
        time: s.time,
        present,
        elements: s.elements,
      };
    }),
    meta: { run_id: meta.runId, scene_strategy: meta.strategy, models: meta.models },
  };
}

// ---- 生成 ----

export function renderElement(e: ScriptElement, names: NameBook): string {
  if (e.type === 'action') return e.text;
  const paren = e.parenthetical ? `（${e.parenthetical}）` : '';
  return `**${e.name ?? names.speakerName(e.speaker)}**${paren}：${e.text}`;
}

export function renderScriptMd(script: Pick<Script, 'title' | 'scenes'>, names: NameBook): string {
  const scenes = script.scenes.map((s, i) => {
    const header = `## 第 ${i + 1} 场　${names.locationName(s.location)}　${s.time}`.trimEnd();
    return [header, ...s.elements.map((e) => renderElement(e, names))].join('\n\n');
  });
  return `# ${script.title}\n\n${scenes.join('\n\n')}\n`;
}
