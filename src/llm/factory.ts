// 按配置把每个角色接到它自己的连接上。连接之间互不回退。
import { ROLES, type Config, type Role } from '../contracts/index.ts';
import { createClaudeCliBackend, type SpawnFn } from './claude-cli.ts';
import { createMockBackend, type MockFixtures } from './mock.ts';
import { createOpenAiCompatibleBackend } from './openai-compatible.ts';
import type { ModelBackend, Route } from './types.ts';

export interface RouteOptions {
  env: NodeJS.ProcessEnv;
  /** --mock：所有角色强制走假模型，不读配置里的连接。 */
  mock: boolean;
  mockFixtures?: MockFixtures;
  /** claude-cli 的中性工作目录。 */
  neutralDir?: string;
  spawn?: SpawnFn;
  fetchFn?: typeof fetch;
}

export interface Routes {
  routes: Record<Role, Route>;
  /** 本次用到的密钥值，交给客户端在错误信息里抹掉。 */
  secrets: string[];
}

export function createRoutes(config: Config, opts: RouteOptions): Routes {
  if (opts.mock) {
    const backend: ModelBackend = createMockBackend(opts.mockFixtures);
    const routes = Object.fromEntries(ROLES.map((r): [Role, Route] => [r, { connection: 'mock', model: 'mock', backend }])) as Record<Role, Route>;
    return { routes, secrets: [] };
  }
  const backends = new Map<string, ModelBackend>();
  const secrets: string[] = [];
  const backendFor = (name: string): ModelBackend => {
    const existing = backends.get(name);
    if (existing) return existing;
    const conn = config.connections[name];
    if (!conn) throw new Error(`连接 "${name}" 没有在配置的 connections 里声明`);
    let b: ModelBackend;
    switch (conn.protocol) {
      case 'mock':
        b = createMockBackend(opts.mockFixtures);
        break;
      case 'claude-cli':
        if (!opts.neutralDir) throw new Error('claude-cli 连接需要一个中性工作目录');
        b = createClaudeCliBackend({ command: conn.command, cwd: opts.neutralDir, spawn: opts.spawn });
        break;
      case 'openai-compatible': {
        const key = opts.env[conn.api_key_env];
        if (!key) throw new Error(`连接 "${name}" 需要环境变量 ${conn.api_key_env}，但它没有设置`);
        secrets.push(key);
        b = createOpenAiCompatibleBackend({ baseUrl: conn.base_url, apiKey: key, fetchFn: opts.fetchFn });
        break;
      }
    }
    backends.set(name, b);
    return b;
  };
  const routes = Object.fromEntries(
    ROLES.map((r) => {
      const route = config.roles[r];
      return [r, { connection: route.connection, model: route.model, effort: route.effort, backend: backendFor(route.connection) }];
    }),
  ) as Record<Role, Route>;
  return { routes, secrets };
}
