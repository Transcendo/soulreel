// 加载 POC 的参考实现（experiments/poc/lib/*.mjs，只读），用来核对提示词是否原样移植。
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO } from './io.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export async function poc(name: 'bible' | 'pipeline' | 'staging'): Promise<Any> {
  return import(pathToFileURL(path.join(REPO, 'experiments/poc/lib', `${name}.mjs`)).href);
}

export interface Captured {
  role: string;
  tag: string;
  system: string;
  prompt: string;
}

/** POC 风格的 llm 替身：记录每次调用，按顺序返回给定的输出。 */
export function pocLlm(outputs: unknown[]): { llm: Any; seen: Captured[] } {
  const seen: Captured[] = [];
  let i = 0;
  const next = () => outputs[Math.min(i++, outputs.length - 1)];
  return {
    seen,
    llm: {
      async call(req: Captured) {
        seen.push({ role: req.role, tag: req.tag, system: req.system, prompt: req.prompt });
        return next();
      },
      async callJson(req: Captured & { validate?: (v: unknown) => void }) {
        seen.push({ role: req.role, tag: req.tag, system: req.system, prompt: req.prompt });
        const v = structuredClone(next());
        req.validate?.(v);
        return v;
      },
    },
  };
}
