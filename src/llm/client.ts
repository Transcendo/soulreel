// LlmClient 的实现：按角色路由到各自的连接，套上预算、重试、调用日志和输出校验。
// 每个角色只走配置给它的那一个连接，失败就报错，不会自动换到别的连接。
import { ROLES, formatZodError, type Role } from '../contracts/index.ts';
import type { BudgetGuard } from './budget.ts';
import { ModelCallError, OutputInvalidError, redact } from './errors.ts';
import { extractJson } from './json.ts';
import type { CallSink, GenerateRequest, LlmClient, LlmRequest, Route } from './types.ts';
import { ZodError } from 'zod';

export interface ClientOptions {
  routes: Record<Role, Route>;
  budget: BudgetGuard;
  sink?: CallSink;
  /** 已知的密钥值：出现在任何错误信息里都会被抹掉。 */
  secrets?: string[];
  /** 单次请求失败（超时、网络、5xx）时的最多尝试次数，默认 3。 */
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function describeError(e: unknown): string {
  if (e instanceof ZodError) return formatZodError(e).join('；').slice(0, 600);
  return (e as Error)?.message?.slice(0, 600) ?? String(e);
}

export function createLlmClient(opts: ClientOptions): LlmClient {
  const { routes, budget } = opts;
  const secrets = (opts.secrets ?? []).filter(Boolean);
  const maxAttempts = opts.maxAttempts ?? 3;
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? (() => new Date());
  let n = 0;

  const label = (role: Role) => `${routes[role].connection}/${routes[role].model}`;

  async function text(req: LlmRequest): Promise<string> {
    const route = routes[req.role];
    if (!route) throw new Error(`角色 ${req.role} 没有配置模型连接`);
    let last: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      budget.beforeRequest(req.tag);
      const t0 = Date.now();
      const tag = attempt === 1 ? req.tag : `${req.tag}#attempt${attempt}`;
      try {
        const r = await route.backend.complete({
          role: req.role,
          tag,
          model: route.model,
          effort: route.effort,
          system: req.system,
          prompt: req.prompt,
          timeoutMs: budget.limits.timeoutMs,
          hint: req.hint,
        });
        budget.addTokens(r.tokensIn + r.tokensOut);
        opts.sink?.({
          n: ++n,
          at: now().toISOString(),
          role: req.role,
          tag,
          model: label(req.role),
          ok: true,
          tokens_in: r.tokensIn,
          tokens_out: r.tokensOut,
          ms: r.ms ?? Date.now() - t0,
          ...(r.costUsd !== undefined ? { cost_usd: r.costUsd } : {}),
        });
        return r.text;
      } catch (e) {
        const msg = redact(describeError(e), secrets);
        opts.sink?.({
          n: ++n,
          at: now().toISOString(),
          role: req.role,
          tag,
          model: label(req.role),
          ok: false,
          tokens_in: 0,
          tokens_out: 0,
          ms: Date.now() - t0,
          error: msg,
        });
        last = new ModelCallError(`${req.tag}（${label(req.role)}）：${msg}`, e instanceof ModelCallError ? e.retryable : false);
        if (!(e instanceof ModelCallError) || !e.retryable || attempt === maxAttempts) break;
        await sleep(3000 * attempt);
      }
    }
    throw last;
  }

  async function generate<T>(req: GenerateRequest<T>): Promise<T> {
    let extra = '';
    let lastReason = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const out = await text({ ...req, tag: attempt === 1 ? req.tag : `${req.tag}#repair`, prompt: req.prompt + extra });
      try {
        const value = req.schema.parse(extractJson(out));
        req.check?.(value);
        return value;
      } catch (e) {
        lastReason = describeError(e);
        extra = `\n\n【上一次输出不合格：${lastReason}。请只输出一个合法的 JSON，不要任何其他文字。】`;
      }
    }
    throw new OutputInvalidError(req.tag, lastReason);
  }

  return {
    text,
    generate,
    models: () => Object.fromEntries(ROLES.map((r) => [r, label(r)])) as Record<Role, string>,
    usage: () => budget.usage(),
  };
}
