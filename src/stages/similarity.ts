// 点子去重用的文本相似度：按"相邻两字"切片的 Jaccard 系数（纯函数）。
const STRIP = /[\s\p{P}\p{S}]/gu;

function bigrams(s: string): Set<string> {
  const t = s.replace(STRIP, '');
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  if (t.length === 1) out.add(t);
  return out;
}

export function similarity(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const g of x) if (y.has(g)) inter++;
  return inter / (x.size + y.size - inter);
}

/** 达到这个相似度就认为"戏核相近"。 */
export const DUPLICATE_THRESHOLD = 0.5;
