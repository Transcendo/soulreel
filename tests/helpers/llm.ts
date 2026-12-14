// 测试用的模型层小工具：用假模型装一个 LlmClient。
import { ROLES, type Role } from '../../src/contracts/index.ts';
import { BudgetGuard, createLlmClient, createMockBackend, type MockFixtures } from '../../src/llm/index.ts';
import type { CallSink, LlmClient, ModelBackend, Route } from '../../src/llm/types.ts';

export function routesFor(backend: ModelBackend, connection = 'mock', model = 'mock'): Record<Role, Route> {
  return Object.fromEntries(ROLES.map((r) => [r, { connection, model, backend }])) as Record<Role, Route>;
}

export function budget(over: Partial<ConstructorParameters<typeof BudgetGuard>[0]> = {}): BudgetGuard {
  return new BudgetGuard({ maxRequests: 10_000, maxTokens: 100_000_000, timeoutMs: 60_000, maxTurnsPerScene: 14, ...over });
}

export function mockClient(fixtures: MockFixtures = {}, sink?: CallSink, b = budget()): LlmClient & { backend: ReturnType<typeof createMockBackend> } {
  const backend = createMockBackend(fixtures);
  const client = createLlmClient({ routes: routesFor(backend), budget: b, sink, maxAttempts: 1 });
  return Object.assign(client, { backend });
}
