// 调用日志 calls.jsonl：角色、tag、"连接名/模型名"、token、耗时。不含任何密钥。
import { CallRecordSchema, type CallRecord } from '../contracts/index.ts';
import type { CallSink } from '../llm/types.ts';
import type { RunStore } from './types.ts';

export const CALLS_FILE = 'calls.jsonl';

export function callsSink(store: RunStore): CallSink {
  return (rec) => store.appendJsonl(CALLS_FILE, rec);
}

export function readCalls(store: RunStore): CallRecord[] {
  return store.readJsonl(CALLS_FILE, CallRecordSchema);
}
