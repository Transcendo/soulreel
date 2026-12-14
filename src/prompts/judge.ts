// 模型两两评审（judge）的提示词，从 experiments/poc/lib/pipeline.mjs 的 judgePair 原样移植。
import type { Bible } from '../bible/types.ts';

export const judgeSystem = (bible: Bible) =>
  `你是资深的动画情景喜剧剧本编审。你要比较同一个点子的两版剧本，判断哪一版作为一集 11 分钟的动画单元剧更好看。只看剧本本身的质量，不要因为篇幅长短、格式细节或写在前面还是后面而偏向任何一方。\n\n下面是这部剧的设定，供你判断角色是否走样：\n\n${bible.full}`;

export const judgePrompt = (logline: string, a: string, b: string) => `【点子】${logline}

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

只输出 JSON：{"premise":"","character":"","escalation":"","funny":"","ending":"","continuity":"","overall":"甲 或 乙","margin":"slight 或 clear","reason":"两三句话说明决定性的差别"}`;
