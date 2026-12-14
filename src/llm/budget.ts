// 预算守卫：请求数、总 token、单次超时、每场回合数。触顶抛出写明原因的错误。
import { BudgetExceededError } from './errors.ts';

export interface BudgetLimits {
  maxRequests: number;
  maxTokens: number;
  timeoutMs: number;
  maxTurnsPerScene: number;
}

export class BudgetGuard {
  readonly limits: BudgetLimits;
  private requests = 0;
  private tokens = 0;

  constructor(limits: BudgetLimits) {
    this.limits = limits;
  }

  /** 每次真正发出请求之前调用。 */
  beforeRequest(tag: string): void {
    if (this.requests >= this.limits.maxRequests) {
      throw new BudgetExceededError(
        'max_requests_per_run',
        `本次运行已发出 ${this.requests} 次请求，达到上限 ${this.limits.maxRequests}，在 ${tag} 处停止`,
      );
    }
    if (this.tokens >= this.limits.maxTokens) {
      throw new BudgetExceededError(
        'max_tokens_per_run',
        `本次运行已用 ${this.tokens} 个 token，达到上限 ${this.limits.maxTokens}，在 ${tag} 处停止`,
      );
    }
    this.requests++;
  }

  addTokens(n: number): void {
    this.tokens += n;
  }

  /** 角色扮演每走一个回合之前调用；回合数已到上限时抛错。 */
  takeTurn(sceneId: string, turnsSoFar: number): void {
    if (turnsSoFar >= this.limits.maxTurnsPerScene) {
      throw new BudgetExceededError(
        'max_turns_per_scene',
        `${sceneId} 已演 ${turnsSoFar} 个回合，达到每场上限 ${this.limits.maxTurnsPerScene}`,
      );
    }
  }

  usage(): { requests: number; tokens: number } {
    return { requests: this.requests, tokens: this.tokens };
  }
}
