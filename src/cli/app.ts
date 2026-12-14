// 命令分发：解析参数、装配依赖、调用各命令，并把错误转成退出码。
import { BibleError } from '../bible/index.ts';
import { parseCommand, UsageError, type CommandName, type ParsedArgs } from './args.ts';
import { helpText } from './help.ts';
import { cmdAccept } from './commands/accept.ts';
import { cmdOutline, cmdPolish, cmdPremise, cmdRun, cmdWrite } from './commands/episode.ts';
import { cmdEvalBlind, cmdEvalReport, cmdExperiment } from './commands/experiment.ts';
import { cmdValidate } from './commands/validate.ts';
import type { CliIo } from './io.ts';

export type { CliIo } from './io.ts';

type Handler = (args: ParsedArgs, io: CliIo) => Promise<number>;

const HANDLERS: Record<CommandName, Handler> = {
  validate: cmdValidate,
  premise: cmdPremise,
  outline: cmdOutline,
  write: cmdWrite,
  polish: cmdPolish,
  accept: cmdAccept,
  run: cmdRun,
  experiment: cmdExperiment,
  'eval blind': cmdEvalBlind,
  'eval report': cmdEvalReport,
};

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    io.out(helpText());
    return 0;
  }
  let args: ParsedArgs;
  try {
    args = parseCommand(argv);
  } catch (e) {
    io.err(`${(e as Error).message}\n\n${helpText()}`);
    return 2;
  }
  if (args.values.help) {
    io.out(helpText());
    return 0;
  }
  const handler = HANDLERS[args.command];
  try {
    return await handler(args, io);
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(`参数错误：${e.message}\n`);
      return 2;
    }
    if (e instanceof BibleError) {
      io.err(`${e.message}\n`);
      return 1;
    }
    io.err(`失败：${(e as Error).message}\n`);
    return 1;
  }
}
