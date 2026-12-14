// 全部测试的公共设置：禁止联网。
// 只放行发往本机回环地址的请求（openai-compatible 适配器的测试会在本机起一个假服务）。
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new Error(`测试中禁止联网：${url.protocol}//${url.hostname}`);
  }
  return realFetch(input, init);
}) as typeof fetch;
