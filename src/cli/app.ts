// 命令分发。M0 阶段只有帮助信息，各命令在后续里程碑接入。
import { COMMANDS, helpText } from './help.ts';

export interface CliIo {
  cwd: string;
  env: NodeJS.ProcessEnv;
  out: (s: string) => void;
  err: (s: string) => void;
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    io.out(helpText());
    return 0;
  }
  const name = argv[0] === 'eval' && argv[1] ? `eval ${argv[1]}` : argv[0];
  if (!COMMANDS.some((c) => c.name === name)) {
    io.err(`未知命令：${argv.join(' ')}\n\n${helpText()}`);
    return 2;
  }
  io.err(`命令 ${name} 尚未实现。\n`);
  return 1;
}
