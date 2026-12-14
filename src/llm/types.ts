// 模型层的接口。stages、staging、eval 只依赖这个文件里的类型，不接触任何适配器。
import type { z } from 'zod';
import type { CallRecord, Role } from '../contracts/index.ts';
import type { MockHint } from './hints.ts';

export type { MockHint } from './hints.ts';

export interface LlmRequest {
  role: Role;
  /** 调用标签，形如 "outline/draft"、"staged/s02/char-apu-3"，用于日志、成本汇总和假模型夹具。 */
  tag: string;
  system: string;
  prompt: string;
  /** role 为 character 时指明是哪个角色。 */
  actorId?: string;
  /** 给假模型的结构化提示。真实适配器忽略它，不会发送出去。 */
  hint?: MockHint;
}

export interface GenerateRequest<T> extends LlmRequest {
  schema: z.ZodType<T>;
  /** 校验通过后的额外结构检查；抛错同样视为不合格，会触发一次修复重试。 */
  check?: (value: T) => void;
}

export interface LlmUsage {
  requests: number;
  tokens: number;
}

export interface LlmClient {
  /** 自由文本输出。 */
  text(req: LlmRequest): Promise<string>;
  /** 结构化输出：提取 JSON、zod 校验，不合格时带着原因修复重试一次。 */
  generate<T>(req: GenerateRequest<T>): Promise<T>;
  /** 角色 → "连接名/模型名"。 */
  models(): Record<Role, string>;
  usage(): LlmUsage;
}

// ---- 适配器 ----

export interface BackendRequest {
  role: Role;
  tag: string;
  model: string;
  effort?: string;
  system: string;
  prompt: string;
  timeoutMs: number;
  hint?: MockHint;
}

export interface BackendResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
  ms?: number;
  costUsd?: number;
}

export interface ModelBackend {
  readonly protocol: 'mock' | 'claude-cli' | 'openai-compatible';
  complete(req: BackendRequest): Promise<BackendResponse>;
}

export interface Route {
  connection: string;
  model: string;
  effort?: string;
  backend: ModelBackend;
}

export type CallSink = (record: CallRecord) => void;
