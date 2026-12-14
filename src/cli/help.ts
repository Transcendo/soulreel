// 命令行帮助文本。命令表与 docs/build-plan.md 第 5 节一致。

export interface CommandSpec {
  name: string;
  summary: string;
  usage: string;
}

export const COMMANDS: CommandSpec[] = [
  { name: 'validate', summary: '校验设定文件及其内部引用', usage: 'soulreel validate [--world <id>]' },
  {
    name: 'premise',
    summary: '出点子、去重、评分；选定一个（人工确认点）',
    usage: 'soulreel premise [--episode <epXX>] [--run <id>] [--n 8] [--pick <id> | --auto]',
  },
  {
    name: 'outline',
    summary: '把选中的点子展开成大纲并审一轮（人工确认点）',
    usage: 'soulreel outline [--episode <epXX>] [--run <id>] [--approve]',
  },
  {
    name: 'write',
    summary: '写出初稿；staged 与 mixed 为实验性写法，默认关闭',
    usage: 'soulreel write [--episode <epXX>] [--run <id>] [--strategy writer|direct|staged|mixed]',
  },
  {
    name: 'polish',
    summary: '连续性检查、批评、改写，产出 script.md 与 script.json',
    usage: 'soulreel polish [--episode <epXX>] [--run <id>] [--max-rounds <n>]',
  },
  {
    name: 'accept',
    summary: '签收：复制定稿到集目录，追加已播记录（只能由人执行）',
    usage: 'soulreel accept --episode <epXX> --run <id>',
  },
  {
    name: 'run',
    summary: '依次执行 premise → outline → write → polish；遇到确认点停下并提示下一条命令',
    usage: 'soulreel run [--episode <epXX>] [--run <id>] [--strategy <s>] [--auto]',
  },
  {
    name: 'experiment',
    summary: '同一批点子跑 A/B/C 三条线并做模型两两评审，生成盲评包',
    usage: 'soulreel experiment [--premises <n|file>] [--lines A,B,C] [--run <id>] [--auto]',
  },
  { name: 'eval blind', summary: '读取人填好的盲评排序，对照答案出结果', usage: 'soulreel eval blind --run <id> [--file <ranking.yaml>]' },
  { name: 'eval report', summary: '汇总一次实验的胜场、成本、泄露审计', usage: 'soulreel eval report --run <id>' },
];

export function helpText(): string {
  const width = Math.max(...COMMANDS.map((c) => c.name.length));
  const lines = [
    'soulreel：单元剧剧本生产线',
    '',
    '用法：soulreel <命令> [参数]',
    '',
    '命令：',
    ...COMMANDS.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`),
    '',
    '通用参数：',
    '  --world <id>     世界 id，默认 lighthouse-bistro',
    '  --config <path>  配置文件，默认 soulreel.config.yaml',
    '  --mock           所有角色强制使用离线假模型，不读配置里的连接',
    '  -h, --help       显示帮助',
    '',
    '写法（--strategy）：writer（默认，按大纲逐场写）、direct（不要大纲，一次写完）、',
    '  staged（实验性：角色扮演）、mixed（实验性：按大纲逐场标记选择写法）。',
    '',
    '各命令用法：',
    ...COMMANDS.map((c) => `  ${c.usage}`),
  ];
  return lines.join('\n') + '\n';
}
