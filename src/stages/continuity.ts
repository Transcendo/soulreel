// 代码能查的硬穿帮（纯函数）：
//   - 说话的人必须是本集的角色或客串（"三人""众人"这类群体台词除外）；
//   - 每场的地点必须是设定里的地点；
//   - 有大纲时，说话的人必须出现在该场大纲的 positions 里。
import type { Bible } from '../bible/types.ts';
import type { Guest, Outline } from '../contracts/index.ts';
import { isGroupSpeaker, type NameBook, type ParsedScript } from './script-format.ts';

export interface ContinuityError {
  scene_id: string;
  issue: string;
}

export function continuityCheck(parsed: ParsedScript, names: NameBook, bible: Bible, guests: Guest[], outline?: Outline): ContinuityError[] {
  const errors: ContinuityError[] = [];
  const known = new Set([...bible.castIds, ...guests.map((g) => g.id)]);
  const aligned = outline && outline.scenes.length === parsed.scenes.length;
  if (outline && !aligned) {
    errors.push({ scene_id: '', issue: `成稿有 ${parsed.scenes.length} 场，大纲有 ${outline.scenes.length} 场，场次对不上` });
  }
  if (parsed.scenes.length === 0) errors.push({ scene_id: '', issue: '成稿里找不到任何场次（## 第 N 场）' });
  parsed.scenes.forEach((s, i) => {
    const o = aligned ? outline.scenes[i] : undefined;
    const sceneId = o?.id ?? `s${String(i + 1).padStart(2, '0')}`;
    const label = `第 ${i + 1} 场`;
    if (!names.locationId(s.locationName)) errors.push({ scene_id: sceneId, issue: `${label}的地点"${s.locationName}"不在设定里` });
    const reported = new Set<string>();
    for (const e of s.elements) {
      if (e.type !== 'dialogue' || reported.has(e.speaker)) continue;
      const shown = e.name ?? e.speaker;
      if (isGroupSpeaker(shown)) continue;
      if (!known.has(e.speaker)) {
        reported.add(e.speaker);
        errors.push({ scene_id: sceneId, issue: `${label}：说话的人"${shown}"不是本集的角色或客串` });
      } else if (o && !(e.speaker in o.positions)) {
        reported.add(e.speaker);
        errors.push({ scene_id: sceneId, issue: `${label}：${shown}说了话，但大纲里这一场没有安排他出场` });
      }
    }
  });
  return errors;
}
