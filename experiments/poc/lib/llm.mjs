// 模型调用：POC 用本机的 `claude -p` 作为后端（不需要 API Key）。
// 每次调用都在一个中性的空目录里运行，关掉工具、MCP、项目规则，只保留我们给的系统提示。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NEUTRAL_DIR = path.join(os.tmpdir(), 'soulreel-poc-neutral');
fs.mkdirSync(NEUTRAL_DIR, { recursive: true });

const env = process.env;
export const MODELS = {
  showrunner: env.POC_STRONG || 'opus',
  writer: env.POC_STRONG || 'opus',
  critic: env.POC_STRONG || 'opus',
  stage_manager: env.POC_STRONG || 'opus',
  scribe: env.POC_STRONG || 'opus',
  character: env.POC_CHAR || 'opus',
  judge: env.POC_JUDGE || 'fable',
};
const EFFORT = { character: 'low', stage_manager: 'low' };
const MAX_CONCURRENCY = Number(env.POC_CONCURRENCY || 6);
const MAX_CALLS = Number(env.POC_MAX_CALLS || 450);
const TIMEOUT_MS = Number(env.POC_TIMEOUT_MS || 420000);

function runClaude({ model, effort, system, prompt }) {
  return new Promise((resolve, reject) => {
    const args = [
      '-p', '--model', model, '--system-prompt', system,
      '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
      '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
      '--output-format', 'json',
    ];
    if (effort) args.push('--effort', effort);
    const child = spawn('claude', args, { cwd: NEUTRAL_DIR, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('timeout')); }, TIMEOUT_MS);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const env = JSON.parse(out);
        if (env.is_error || typeof env.result !== 'string') {
          return reject(new Error(`model error: ${String(env.result ?? env.subtype).slice(0, 300)}`));
        }
        resolve({
          text: env.result,
          ms: env.duration_ms ?? 0,
          cost: env.total_cost_usd ?? 0,
          tokens_in: (env.usage?.input_tokens ?? 0) + (env.usage?.cache_creation_input_tokens ?? 0) + (env.usage?.cache_read_input_tokens ?? 0),
          tokens_out: env.usage?.output_tokens ?? 0,
        });
      } catch (e) {
        reject(new Error(`bad CLI output: ${out.slice(0, 200)} ${err.slice(0, 200)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

export function extractJson(text) {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error('no JSON found');
  const close = t[start] === '{' ? '}' : ']';
  const end = t.lastIndexOf(close);
  return JSON.parse(t.slice(start, end + 1));
}

export function createLlm(runDir) {
  const traceDir = path.join(runDir, 'trace');
  fs.mkdirSync(traceDir, { recursive: true });
  const callsFile = path.join(runDir, 'calls.jsonl');
  let active = 0;
  let count = 0;
  const waiters = [];

  async function acquire() {
    if (active >= MAX_CONCURRENCY) await new Promise((r) => waiters.push(r));
    active++;
  }
  function release() {
    active--;
    const next = waiters.shift();
    if (next) next();
  }

  // tag 形如 "p1/C/s02-char-apu-3"，用于按线、按阶段汇总成本。
  async function call({ role, tag, system, prompt }) {
    if (++count > MAX_CALLS) throw new Error(`budget: exceeded ${MAX_CALLS} calls`);
    const model = MODELS[role];
    const n = String(count).padStart(4, '0');
    const traceFile = path.join(traceDir, `${n}-${tag.replace(/[^\w.-]+/g, '_')}.md`);
    await acquire();
    try {
      let lastErr;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const r = await runClaude({ model, effort: EFFORT[role], system, prompt });
          fs.writeFileSync(traceFile, `# ${tag} (${role} / ${model})\n\n## SYSTEM\n\n${system}\n\n## PROMPT\n\n${prompt}\n\n## OUTPUT\n\n${r.text}\n`);
          fs.appendFileSync(callsFile, JSON.stringify({ n: count, tag, role, model, ms: r.ms, cost: r.cost, tokens_in: r.tokens_in, tokens_out: r.tokens_out }) + '\n');
          return r.text;
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 3000 * attempt));
        }
      }
      throw lastErr;
    } finally {
      release();
    }
  }

  async function callJson({ role, tag, system, prompt, validate }) {
    let extra = '';
    let lastErr;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const text = await call({ role, tag: attempt === 1 ? tag : `${tag}-retry`, system, prompt: prompt + extra });
      try {
        const v = extractJson(text);
        if (validate) validate(v);
        return v;
      } catch (e) {
        lastErr = e;
        extra = `\n\n【上一次输出不合格：${e.message}。请只输出一个合法的 JSON，不要任何其他文字。】`;
      }
    }
    throw new Error(`${tag}: ${lastErr.message}`);
  }

  return { call, callJson, callCount: () => count };
}
