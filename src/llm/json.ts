// 从模型的自由文本里取出 JSON（从 POC 的 llm.mjs 移植）。
export function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1]!.trim();
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error('输出里找不到 JSON');
  const close = t[start] === '{' ? '}' : ']';
  const end = t.lastIndexOf(close);
  if (end < start) throw new Error('JSON 没有闭合');
  return JSON.parse(t.slice(start, end + 1));
}
