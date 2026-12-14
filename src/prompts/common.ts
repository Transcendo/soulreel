// 各阶段共用的系统提示与剧本格式说明。从 experiments/poc/lib/pipeline.mjs 原样移植。
import type { Bible } from '../bible/types.ts';
import type { OutlineScene } from '../contracts/index.ts';

export const showrunnerSystem = (bible: Bible) =>
  `你是原创动画单元剧《${bible.world.name}》的总编剧。下面是本剧的全部设定，必须严格遵守。\n\n${bible.full}`;
export const writerSystem = (bible: Bible) =>
  `你是原创动画单元剧《${bible.world.name}》的编剧，擅长情景喜剧。下面是本剧的全部设定，必须严格遵守。\n\n${bible.full}`;
export const criticSystem = (bible: Bible) =>
  `你是原创动画单元剧《${bible.world.name}》的剧本编审，眼光毒、说话直，只关心这一集好不好看。下面是本剧的全部设定。\n\n${bible.full}`;

export const sceneCount = (bible: Bible) => bible.playbook.format.scene_count;
export const scriptChars = (bible: Bible) => bible.playbook.format.script_chars;

export const formatSpec = (bible: Bible) => `剧本格式（Markdown）：
# 本集标题
## 第 1 场　地点名　时间
动作行独立成段，只写镜头里看得见、听得见的东西，用短句。
**角色名**（表演提示，可省略）：台词

写作规则：
- 不写内心独白和旁白解说。角色心里的算盘只能通过动作、表情和嘴硬的台词露出来。
- 台词短促、口癖鲜明。禁止寒暄，禁止把刚演过的事再解释一遍，禁止说教和总结。
- 每一场都要有事情发生变化；笑点来自角色的缺陷和信息差，而不是俏皮话堆砌。
- 全集 ${sceneCount(bible)[0]}～${sceneCount(bible)[1]} 场，总字数 ${scriptChars(bible)[0]}～${scriptChars(bible)[1]} 字。`;

/** 每场的场景标题行。 */
export const sceneHeader = (bible: Bible, scene: Pick<OutlineScene, 'location' | 'time'>, idx: number) =>
  `## 第 ${idx + 1} 场　${bible.locName(scene.location)}　${scene.time || ''}`.trimEnd();
