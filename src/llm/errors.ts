// 模型层的错误类型。错误信息里绝不出现密钥。

export class BudgetExceededError extends Error {
  readonly limit: string;
  constructor(limit: string, message: string) {
    super(`预算触顶（${limit}）：${message}`);
    this.limit = limit;
  }
}

export class ModelCallError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
  }
}

/** 结构化输出在修复重试后仍不合格。 */
export class OutputInvalidError extends Error {
  readonly tag: string;
  constructor(tag: string, reason: string) {
    super(`${tag}：模型输出在修复重试后仍不合格：${reason}`);
    this.tag = tag;
  }
}

/** 把已知的密钥从任意文本里抹掉。 */
export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join('[已隐去]');
  return out;
}
