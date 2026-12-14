// 命令行参数里由人指定的文件（点子列表、盲评排序、假模型夹具）。只有 store 和 bible 碰文件系统，cli 经由这里读取。
import fs from 'node:fs';
import path from 'node:path';

export const pathExists = (p: string) => fs.existsSync(p);

/** 读人指定的文本文件（相对路径按当前目录解析）；不存在时返回 undefined。 */
export function readUserText(cwd: string, file: string): string | undefined {
  const p = path.resolve(cwd, file);
  return fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p, 'utf8') : undefined;
}
