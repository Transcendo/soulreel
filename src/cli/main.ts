#!/usr/bin/env node
// soulreel 命令行入口。具体逻辑在 app.ts，这里只负责接上进程的输入输出与退出码。
import { runCli } from './app.ts';

const code = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
});
process.exitCode = code;
