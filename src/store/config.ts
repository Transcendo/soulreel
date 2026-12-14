// 读取 soulreel.config.yaml 与 eval/rubric.yaml（只读）。
import fs from 'node:fs';
import path from 'node:path';
import { ConfigSchema, RubricSchema, mockConfig, type Config, type Rubric } from '../contracts/index.ts';
import { decode } from './codec.ts';

export class ConfigError extends Error {}

/**
 * 加载配置。
 * - 文件存在：校验后返回；--mock 时连接与角色分工被替换成假模型，预算和写法仍用文件里的。
 * - 文件不存在：--mock 时用默认预算的假模型配置；否则报错，提示复制示例配置。
 */
export function loadConfig(root: string, configPath: string, mock: boolean): Config {
  const file = path.resolve(root, configPath);
  if (!fs.existsSync(file)) {
    if (mock) return mockConfig();
    throw new ConfigError(
      `找不到配置文件 ${configPath}。请复制 soulreel.config.example.yaml 为 soulreel.config.yaml 并按需修改，或加 --mock 使用离线假模型。`,
    );
  }
  let cfg: Config;
  try {
    cfg = decode(configPath, fs.readFileSync(file, 'utf8'), 'yaml', ConfigSchema);
  } catch (e) {
    throw new ConfigError((e as Error).message);
  }
  if (!mock) return cfg;
  const m = mockConfig(cfg.budget);
  return { ...m, scene_strategy: cfg.scene_strategy };
}

export function loadRubric(root: string): Rubric {
  const file = path.join(root, 'eval/rubric.yaml');
  if (!fs.existsSync(file)) throw new ConfigError('找不到评分表 eval/rubric.yaml');
  try {
    return decode('eval/rubric.yaml', fs.readFileSync(file, 'utf8'), 'yaml', RubricSchema);
  } catch (e) {
    throw new ConfigError((e as Error).message);
  }
}
