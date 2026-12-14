// 命令行与外界的接口。测试里用内存替身，正式运行时接到进程上。
export interface CliIo {
  /** 仓库根目录：worlds/、eval/、配置文件都相对它查找。 */
  cwd: string;
  env: NodeJS.ProcessEnv;
  out: (s: string) => void;
  err: (s: string) => void;
}
