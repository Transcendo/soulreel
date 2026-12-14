// 模块边界：contracts、prompts、stages、staging、eval 不得（直接或经由本仓库的其他模块间接）
// 导入文件系统、子进程、网络模块或模型厂商 SDK，也不得使用全局 fetch。
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './helpers/io.ts';

const PROTECTED = ['contracts', 'prompts', 'stages', 'staging', 'eval'];
const FORBIDDEN_MODULES = [
  /^(node:)?fs(\/promises)?$/,
  /^(node:)?child_process$/,
  /^(node:)?https?$/,
  /^(node:)?http2$/,
  /^(node:)?net$/,
  /^@anthropic-ai\//,
  /^openai$/,
];
const FETCH = /(^|[^.\w])fetch\s*\(|globalThis\.fetch|\bXMLHttpRequest\b|\bWebSocket\b/;

function specifiers(src: string): string[] {
  const out: string[] = [];
  const re = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of src.matchAll(re)) out.push((m[1] ?? m[2] ?? m[3])!);
  return out;
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function violations(entry: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const src = stripComments(fs.readFileSync(file, 'utf8'));
    const rel = path.relative(REPO, file);
    if (FETCH.test(src)) out.push(`${rel} 使用了 fetch 或其他网络接口`);
    for (const spec of specifiers(src)) {
      if (spec.startsWith('.')) {
        stack.push(path.resolve(path.dirname(file), spec));
      } else if (FORBIDDEN_MODULES.some((re) => re.test(spec))) {
        out.push(`${rel} 导入了被禁止的模块 ${spec}`);
      }
    }
  }
  return out;
}

function tsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? tsFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('模块边界', () => {
  for (const dir of PROTECTED) {
    it(`src/${dir} 及其依赖不碰文件系统、子进程、网络`, () => {
      const files = tsFiles(path.join(REPO, 'src', dir));
      const found = files.flatMap(violations);
      expect([...new Set(found)]).toEqual([]);
    });
  }

  it('src/cli 只做装配：自身不直接碰文件系统、子进程、网络（交给 store、bible、llm）', () => {
    const found: string[] = [];
    for (const file of tsFiles(path.join(REPO, 'src/cli'))) {
      const src = stripComments(fs.readFileSync(file, 'utf8'));
      const rel = path.relative(REPO, file);
      if (FETCH.test(src)) found.push(`${rel} 使用了 fetch 或其他网络接口`);
      for (const spec of specifiers(src)) if (FORBIDDEN_MODULES.some((re) => re.test(spec))) found.push(`${rel} 导入了 ${spec}`);
    }
    expect(found).toEqual([]);
  });

  it('扫描器本身能发现违规（防止测试失效）', () => {
    const tmp = path.join(REPO, 'tests/fixtures/boundary-probe');
    fs.mkdirSync(tmp, { recursive: true });
    try {
      fs.writeFileSync(path.join(tmp, 'a.ts'), "import { b } from './b.ts';\nexport const a = b;\n");
      fs.writeFileSync(path.join(tmp, 'b.ts'), "import fs from 'node:fs';\nexport const b = fs;\n");
      fs.writeFileSync(path.join(tmp, 'c.ts'), "export async function c() { return fetch('http://x'); }\n");
      fs.writeFileSync(path.join(tmp, 'd.ts'), "import type { X } from 'node:child_process';\nexport type D = X;\n");
      expect(violations(path.join(tmp, 'a.ts')).join('\n')).toContain('node:fs');
      expect(violations(path.join(tmp, 'c.ts')).join('\n')).toContain('fetch');
      expect(violations(path.join(tmp, 'd.ts')).join('\n')).toContain('node:child_process');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
