// openai-compatible 适配器：POST {base_url}/chat/completions。
// 密钥由调用方从配置指定的环境变量读出后传入；它只出现在 Authorization 头里，不进任何日志和错误信息。
import { ModelCallError, redact } from './errors.ts';
import type { BackendRequest, BackendResponse, ModelBackend } from './types.ts';

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  apiKey: string;
  fetchFn?: typeof fetch;
}

export function createOpenAiCompatibleBackend(opts: OpenAiCompatibleOptions): ModelBackend {
  const url = `${opts.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  const clean = (s: string) => redact(s, [opts.apiKey]);

  return {
    protocol: 'openai-compatible',
    async complete(req: BackendRequest): Promise<BackendResponse> {
      const t0 = Date.now();
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.apiKey}` },
          body: JSON.stringify({
            model: req.model,
            messages: [
              { role: 'system', content: req.system },
              { role: 'user', content: req.prompt },
            ],
          }),
          signal: AbortSignal.timeout(req.timeoutMs),
        });
      } catch (e) {
        const err = e as Error;
        if (err.name === 'TimeoutError' || err.name === 'AbortError') throw new ModelCallError(`超时（${req.timeoutMs} ms）`, true);
        throw new ModelCallError(`网络错误：${clean(err.message)}`, true);
      }
      const body = await res.text();
      if (!res.ok) {
        throw new ModelCallError(`HTTP ${res.status}：${clean(body.slice(0, 300))}`, res.status === 429 || res.status >= 500);
      }
      let json: { choices?: Array<{ message?: { content?: unknown } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      try {
        json = JSON.parse(body);
      } catch {
        throw new ModelCallError(`响应不是 JSON：${clean(body.slice(0, 200))}`, true);
      }
      const content = json.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new ModelCallError('响应里没有 choices[0].message.content', false);
      return {
        text: content,
        tokensIn: json.usage?.prompt_tokens ?? 0,
        tokensOut: json.usage?.completion_tokens ?? 0,
        ms: Date.now() - t0,
      };
    },
  };
}
